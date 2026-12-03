import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type {
  DocumentChange,
  DocumentHandle,
  DocumentOpenFailure,
  DocumentSource,
  EditorCommand,
  EditorExecOptions,
  EditorFontError,
  EditorScope,
  EditorSnapshot,
  ExecResult,
  FontConfiguration,
  ZoomMode,
} from '@ronn/docx-engine/contracts/editor';
import {
  LOADING_SNAPSHOT,
  createDocxEditor,
  type DocxEditorInstance,
  type FontConfigurationFragment,
  type FontResolver,
} from '@ronn/docx-engine/editor';

/** Editing mode of the host. Omit it to let the document's tracking settings choose. @public */
export type NgDocxEditorMode = 'edit' | 'view' | 'suggesting';

/** Colour theme of the editor chrome. @public */
export type NgDocxEditorColorMode = 'light' | 'dark' | 'system';

const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';

/**
 * A DOCX editor.
 *
 * The component owns one engine instance and paints the document into its host element. Inputs
 * are signal inputs. State is read from the {@link NgDocxEditorComponent.state} signal. The seven
 * methods below are the same seven members as the `DocxEditorRef` of the React and Vue adapters;
 * everything else is reachable through {@link NgDocxEditorComponent.getEditor}.
 *
 * Every method is safe to call before the editor exists. A mutation does nothing, and a read
 * returns the honest empty answer (`null`, a `notFound` refusal, a loading snapshot).
 *
 * The engine is created in the browser only, after the first render, and runs outside the Angular
 * zone. Every notification back to the application re-enters the zone, so the component works the
 * same in zone-based and zoneless applications.
 *
 * @public
 */
@Component({
  selector: 'ng-docx-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The engine paints its own DOM inside the host element. Emulated encapsulation would not style it.
  encapsulation: ViewEncapsulation.None,
  // The classes are load-bearing, not styling: `docx-editor` scopes every --doc-* token of the
  // engine stylesheet, and the engine finds its scroller by `docx-editor__scroll-container`.
  template: `
    <div
      #scroller
      class="docx-editor docx-editor-one-surface docx-editor-one-surface__viewport docx-editor__scroll-container"
      [class.dark]="dark()"
      tabindex="0"
    >
      <div #host class="docx-paginated-surface"></div>
    </div>
  `,
})
export class NgDocxEditorComponent {
  /**
   * The document to show: DOCX bytes, `'blank'`, or an existing document handle.
   * A new value replaces the editor and its edit history.
   */
  readonly document = input.required<DocumentSource>();

  /** Font sources. A new value replaces them in place and keeps edits and history. */
  readonly fonts = input<FontConfiguration | FontConfigurationFragment | FontResolver>();

  /** Author of later comments and tracked changes. Applies without a remount. */
  readonly author = input<string>();

  /** Live host mode. Applies without a remount. */
  readonly mode = input<NgDocxEditorMode>();

  /** Zoom factor. Applies without a remount. */
  readonly zoom = input<number>();

  /** How the zoom tracks the viewport. Applies without a remount. */
  readonly zoomMode = input<ZoomMode | 'auto'>();

  /** BCP-47 locale for regional date input and engine-generated labels. Applies without a remount. */
  readonly locale = input<string>();

  /** Colour theme of the editor chrome. Changes a class on the host, never the engine. */
  readonly colorMode = input<NgDocxEditorColorMode>();

  /** Emits once for each engine instance, after the document has opened. */
  readonly ready = output<DocxEditorInstance>();

  /** Emits for every committed edit. */
  readonly documentChange = output<DocumentChange>();

  /** Emits when a font could not be loaded. */
  readonly fontError = output<EditorFontError>();

  /** Emits when the document could not be opened. */
  readonly loadError = output<DocumentOpenFailure>();

  private readonly stateSignal = signal<EditorSnapshot>(LOADING_SNAPSHOT);

  /**
   * The engine read model, as a signal. It holds a loading snapshot until the editor exists.
   * Narrow it with `computed(() => editor.state().page, { equal })` to avoid work on unrelated changes.
   *
   * Named `state`, not `snapshot`, because `snapshot(options)` is one of the seven ref methods.
   */
  readonly state = this.stateSignal.asReadonly();

  private readonly hostElement = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly instanceSignal = signal<DocxEditorInstance | null>(null);
  private readonly systemDark = signal(false);

  /** Whether the editor chrome is dark right now: `'dark'`, or `'system'` while the OS prefers dark. */
  protected readonly dark = computed(
    () => this.colorMode() === 'dark' || (this.colorMode() === 'system' && this.systemDark())
  );

  /** The document the live instance was created for, to tell a remount from an in-place change. */
  private createdFor: DocumentSource | null = null;

  /**
   * What the live instance holds for each in-place input: the value it was created with, or the
   * last value an effect applied. An effect skips a value equal to this, so a fresh instance does
   * not receive its own creation values a second time (a second `setFonts` would load every font
   * again).
   */
  private applied: {
    fonts: unknown;
    author: string | undefined;
    mode: NgDocxEditorMode | undefined;
    zoom: number | undefined;
    zoomMode: ZoomMode | 'auto' | undefined;
    locale: string | undefined;
  } = {
    fonts: undefined,
    author: undefined,
    mode: undefined,
    zoom: undefined,
    zoomMode: undefined,
    locale: undefined,
  };
  private destroyed = false;
  private teardownInstance: (() => void) | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.destroyInstance();
    });

    // Create in the browser only, after the first render, outside the zone. `afterNextRender` does
    // not run on the server, which is the server guard (ticket "Engine bridge, lifecycle, and
    // change detection"). `write` is the phase that may touch the DOM.
    afterNextRender({
      write: () => {
        if (!this.destroyed) this.createInstance(this.document());
      },
    });

    // Only `document` remounts. The first run is skipped because `afterNextRender` created the
    // instance for the current value; a later change replaces the instance.
    effect(() => {
      const document = this.document();
      if (this.destroyed || this.instanceSignal() === null) return;
      // `untracked`: creating an instance reads the other inputs, and they must not re-run this effect.
      if (document !== this.createdFor) untracked(() => this.createInstance(document));
    });

    this.followSystemColorScheme();
    this.applyInPlaceInputs();
  }

  /** Open DOCX bytes, `'blank'`, or a document handle. Does nothing before the editor exists. */
  load(document: DocumentSource): void {
    this.instanceSignal()?.load(document);
  }

  /** Serialize the current document. Resolves to `null` before the editor exists. */
  save(): Promise<ArrayBuffer | null> {
    return this.instanceSignal()?.save() ?? Promise.resolve(null);
  }

  /** Identity and revision of the loaded document. `null` before the editor exists. */
  getDocumentHandle(): DocumentHandle | null {
    return this.instanceSignal()?.getDocumentHandle() ?? null;
  }

  /** The full engine instance, for advanced callers. `null` before the editor exists. */
  getEditor(): DocxEditorInstance | null {
    return this.instanceSignal();
  }

  /** Move focus to the document surface. Does nothing before the editor exists. */
  focus(): void {
    this.instanceSignal()?.focus();
  }

  /** Run a typed command. Refused with `notFound` before the editor exists. */
  exec(command: EditorCommand, options?: EditorExecOptions): ExecResult {
    return (
      this.instanceSignal()?.exec(command, options) ?? {
        ok: false,
        code: 'notFound',
        reason: 'no editor is mounted',
      }
    );
  }

  /** Read the current state. A loading, non-editable snapshot before the editor exists. */
  snapshot(options?: { scope?: EditorScope }): EditorSnapshot {
    return this.instanceSignal()?.snapshot(options) ?? LOADING_SNAPSHOT;
  }

  /**
   * Replace the engine instance: destroy the old one and create a new one for `document`.
   * The old instance is detached before it is destroyed, so the surface is released first.
   */
  private createInstance(document: DocumentSource): void {
    this.destroyInstance();
    this.createdFor = document;

    this.zone.runOutsideAngular(() => {
      // No `container`: construction touches no DOM until `attach` (ticket 07, decision 1).
      const fonts = this.fonts();
      const author = this.author();
      const mode = this.mode();
      const zoom = this.zoom();
      const zoomMode = this.zoomMode();
      const locale = this.locale();
      this.applied = { fonts, author, mode, zoom, zoomMode, locale };
      const instance = createDocxEditor({
        document,
        ...(fonts !== undefined ? { fonts } : {}),
        ...(author !== undefined ? { author } : {}),
        ...(mode !== undefined ? { mode } : {}),
        ...(zoom !== undefined ? { zoom } : {}),
        ...(zoomMode !== undefined ? { zoomMode } : {}),
        ...(locale !== undefined ? { locale } : {}),
        onFontError: (error) => this.zone.run(() => this.fontError.emit(error)),
      });

      // One subscription per instance, coalesced into one microtask, then back into the zone.
      let pending = false;
      let disposed = false;
      let readyEmitted = false;
      let lastFailure: DocumentOpenFailure | null = null;

      const publish = (): void => {
        pending = false;
        if (disposed) return;
        const snapshot = instance.snapshot();
        this.zone.run(() => {
          this.stateSignal.set(snapshot);
          const failure = snapshot.openFailure ?? null;
          if (failure !== null && failure !== lastFailure) this.loadError.emit(failure);
          lastFailure = failure;
          if (!readyEmitted && !snapshot.isOpening && failure === null) {
            readyEmitted = true;
            this.ready.emit(instance);
          }
        });
      };
      // `change` fires mid-commit, before the layout publish, and `snapshot()` is version-cached,
      // so a synchronous read here would cache a stale answer. A microtask runs after the commit.
      const notify = (): void => {
        if (pending) return;
        pending = true;
        queueMicrotask(publish);
      };

      const unsubscribe = [
        instance.on('change', (change) => {
          this.zone.run(() => this.documentChange.emit(change));
          notify();
        }),
        instance.on('selectionChange', notify),
        instance.on('error', notify),
      ];

      try {
        instance.attach(this.hostElement().nativeElement);
      } catch (error) {
        // A crashed open is already a refusal on the snapshot; rethrowing would unmount the editor.
        if (instance.snapshot().openFailure?.code !== 'open.failed') throw error;
        console.error('[ngx-docx] The document failed to open.', error);
      }

      this.teardownInstance = () => {
        disposed = true;
        for (const off of unsubscribe) off();
        // `detach` before `destroy`: the surface is released before the facade dies, and `detach`
        // is a no-op after `destroy`, so a remount that interleaves the two stays safe.
        instance.detach();
        instance.destroy();
      };
      this.instanceSignal.set(instance);
      this.stateSignal.set(instance.snapshot());
      notify();
    });
  }

  private destroyInstance(): void {
    this.teardownInstance?.();
    this.teardownInstance = null;
    this.instanceSignal.set(null);
    this.stateSignal.set(LOADING_SNAPSHOT);
  }

  /** Track the OS colour scheme while `colorMode` is `'system'`. Browser only. */
  private followSystemColorScheme(): void {
    afterNextRender({
      write: () => {
        const media = globalThis.matchMedia?.(DARK_SCHEME_QUERY);
        if (!media) return;
        this.systemDark.set(media.matches);
        const listener = (event: MediaQueryListEvent): void => this.systemDark.set(event.matches);
        media.addEventListener('change', listener);
        this.destroyRef.onDestroy(() => media.removeEventListener('change', listener));
      },
    });
  }

  /**
   * Apply `fonts`, `author`, `mode`, `zoom`, `zoomMode`, and `locale` to the live instance, one
   * effect each. Each effect also re-runs when the instance is replaced, and then skips every
   * value the new instance was created with (see {@link NgDocxEditorComponent.applied}).
   * `zoom` and `zoomMode` apply only while defined: removing the input leaves the last value.
   */
  private applyInPlaceInputs(): void {
    effect(() => {
      const instance = this.instanceSignal();
      const fonts = this.fonts();
      if (!instance || fonts === this.applied.fonts) return;
      this.applied.fonts = fonts;
      // Rejects only after destroy. Font failures are reported through `fontError`.
      this.zone.runOutsideAngular(() => instance.setFonts(fonts).catch(() => {}));
    });

    effect(() => {
      const instance = this.instanceSignal();
      const author = this.author();
      if (!instance || author === this.applied.author) return;
      this.applied.author = author;
      this.zone.runOutsideAngular(() => instance.setAuthor(author));
    });

    effect(() => {
      const instance = this.instanceSignal();
      const mode = this.mode();
      if (!instance || mode === this.applied.mode) return;
      this.applied.mode = mode;
      this.zone.runOutsideAngular(() => instance.setMode(mode));
    });

    effect(() => {
      const instance = this.instanceSignal();
      const zoom = this.zoom();
      if (!instance || zoom === undefined || zoom === this.applied.zoom) return;
      this.applied.zoom = zoom;
      this.zone.runOutsideAngular(() => instance.setZoom(zoom));
    });

    effect(() => {
      const instance = this.instanceSignal();
      const zoomMode = this.zoomMode();
      if (!instance || zoomMode === undefined || zoomMode === this.applied.zoomMode) return;
      this.applied.zoomMode = zoomMode;
      this.zone.runOutsideAngular(() => instance.setZoomMode(zoomMode));
    });

    effect(() => {
      const instance = this.instanceSignal();
      const locale = this.locale();
      if (!instance || locale === this.applied.locale) return;
      this.applied.locale = locale;
      this.zone.runOutsideAngular(() => instance.setLocale(locale));
    });
  }
}
