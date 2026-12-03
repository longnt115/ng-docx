// Unit tier, second file: the gaps of ng-docx-editor.spec.ts (ticket "Unit tier tests", "Not shown").
// Covers `colorMode: 'system'` (a mocked `matchMedia`), the seven methods after an engine exists
// (through `viewChild`), `zoomMode`, `fonts`, clearing inputs, `fontError`, and stronger
// replacements for weak tests of the first file.
//
// The fake's `destroy()` does NOT clear the event handlers, so a component that forgets to
// unsubscribe is caught here; the first file's fake hides that by clearing them itself.
// Every suite runs once per change-detection mode with an explicit provider, and never calls
// `fixture.detectChanges()`.

import {
  ApplicationRef,
  ErrorHandler,
  ChangeDetectionStrategy,
  Component,
  NgZone,
  provideZoneChangeDetection,
  provideZonelessChangeDetection,
  signal,
  viewChild,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditorCommand, ExecResult } from '@ronn/docx-engine/contracts/editor';
import type { FontResolver } from '@ronn/docx-engine/editor';
import { NgDocxEditorComponent } from './ng-docx-editor';

type Handler = (...args: unknown[]) => void;

const engine = vi.hoisted(() => {
  const loadingSnapshot = Object.freeze({
    isLoading: true,
    isOpening: false,
    page: Object.freeze({ current: 0, total: 0 }),
    openFailure: null,
  });

  const state = {
    instances: [] as FakeEditor[],
    log: [] as string[],
    attachThrows: false,
  };

  class FakeEditor {
    readonly id = state.instances.length;
    readonly handlers = new Map<string, Set<Handler>>();
    readonly calls: Array<[string, unknown]> = [];
    snapshotValue: Record<string, unknown> = {
      isLoading: false,
      isOpening: true,
      page: { current: 1, total: 1 },
      openFailure: null,
    };

    constructor(readonly config: Record<string, unknown>) {
      state.instances.push(this);
      state.log.push(`create#${this.id}`);
    }

    on(event: string, handler: Handler): () => void {
      const set = this.handlers.get(event) ?? new Set<Handler>();
      set.add(handler);
      this.handlers.set(event, set);
      return () => set.delete(handler);
    }
    emit(event: string, ...args: unknown[]): void {
      for (const handler of [...(this.handlers.get(event) ?? [])]) handler(...args);
    }
    handlerCount(): number {
      let count = 0;
      for (const set of this.handlers.values()) count += set.size;
      return count;
    }

    attach(): void {
      state.log.push(`attach#${this.id}`);
      if (state.attachThrows) throw new Error('attach failed');
    }
    detach(): void {
      state.log.push(`detach#${this.id}`);
    }
    // Unlike the first file's fake, `destroy` leaves the handlers in place.
    destroy(): void {
      state.log.push(`destroy#${this.id}`);
    }

    snapshot(_options?: unknown): Record<string, unknown> {
      return this.snapshotValue;
    }
    load(_document: unknown): void {}
    save(): Promise<ArrayBuffer | null> {
      return Promise.resolve(null);
    }
    getDocumentHandle(): unknown {
      return null;
    }
    focus(): void {}
    exec(_command: unknown, _options?: unknown): unknown {
      return { ok: true };
    }

    setFonts(value: unknown): Promise<void> {
      this.calls.push(['setFonts', value]);
      return Promise.resolve();
    }
    setAuthor(value: unknown): void {
      this.calls.push(['setAuthor', value]);
    }
    setMode(value: unknown): void {
      this.calls.push(['setMode', value]);
    }
    setZoom(value: unknown): unknown {
      this.calls.push(['setZoom', value]);
      return { ok: true, changed: false };
    }
    setZoomMode(value: unknown): unknown {
      this.calls.push(['setZoomMode', value]);
      return { ok: true, changed: false };
    }
    setLocale(value: unknown): void {
      this.calls.push(['setLocale', value]);
    }
  }

  return { FakeEditor, state, loadingSnapshot };
});

vi.mock('@ronn/docx-engine/editor', () => ({
  LOADING_SNAPSHOT: engine.loadingSnapshot,
  createDocxEditor: (config: Record<string, unknown>) => new engine.FakeEditor(config),
}));

type FakeEditorInstance = InstanceType<typeof engine.FakeEditor>;
type DocumentValue = ArrayBuffer | 'blank';
type ZoomModeValue = 'auto' | { readonly type: 'fixed' };

@Component({
  selector: 'test-host',
  imports: [NgDocxEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-docx-editor
      [document]="document()"
      [fonts]="fonts()"
      [author]="author()"
      [mode]="mode()"
      [zoom]="zoom()"
      [zoomMode]="zoomMode()"
      [locale]="locale()"
      [colorMode]="colorMode()"
      (documentChange)="changes.push($event)"
      (fontError)="onFontError($event)"
      (loadError)="loadErrors.push($event)"
    />
  `,
})
class TestHost {
  readonly editor = viewChild.required(NgDocxEditorComponent);

  readonly document = signal<DocumentValue>('blank');
  readonly fonts = signal<FontResolver | undefined>(undefined);
  readonly author = signal<string | undefined>(undefined);
  readonly mode = signal<'edit' | 'view' | 'suggesting' | undefined>(undefined);
  readonly zoom = signal<number | undefined>(undefined);
  readonly zoomMode = signal<ZoomModeValue | undefined>(undefined);
  readonly locale = signal<string | undefined>(undefined);
  readonly colorMode = signal<'light' | 'dark' | 'system' | undefined>(undefined);

  readonly changes: unknown[] = [];
  readonly fontErrors: unknown[] = [];
  readonly loadErrors: unknown[] = [];
  /** `NgZone.isInAngularZone()` inside each `fontError` handler. */
  readonly fontErrorInZone: boolean[] = [];

  onFontError(error: unknown): void {
    this.fontErrors.push(error);
    this.fontErrorInZone.push(NgZone.isInAngularZone());
  }
}

/** A `MediaQueryList` that a test drives: it holds the `change` listeners and fires them. */
class FakeMediaQueryList {
  readonly listeners = new Map<string, Set<(event: { matches: boolean }) => void>>();

  constructor(public matches: boolean) {}

  addEventListener(type: string, listener: (event: { matches: boolean }) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: (event: { matches: boolean }) => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
  fire(matches: boolean): void {
    this.matches = matches;
    for (const listener of [...(this.listeners.get('change') ?? [])]) listener({ matches });
  }
}

function stubSystemScheme(prefersDark: boolean): {
  media: FakeMediaQueryList;
  matchMedia: ReturnType<typeof vi.fn>;
} {
  const media = new FakeMediaQueryList(prefersDark);
  const matchMedia = vi.fn(() => media);
  vi.stubGlobal('matchMedia', matchMedia);
  return { media, matchMedia };
}

const MODES = ['zoneless', 'zone-based'] as const;
type Mode = (typeof MODES)[number];

const providerFor = (mode: Mode) =>
  mode === 'zoneless' ? provideZonelessChangeDetection() : provideZoneChangeDetection();

/** The shared arrange step: a TestBed in one explicit mode, and the helpers that use it. */
function useEditorTestBed(mode: Mode) {
  const cleanups: Array<() => void> = [];
  let fixture: ComponentFixture<TestHost>;
  /** Errors Angular handed to the application ErrorHandler, in order. */
  const reported: unknown[] = [];

  beforeEach(() => {
    engine.state.instances.length = 0;
    engine.state.log.length = 0;
    engine.state.attachThrows = false;
    reported.length = 0;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        providerFor(mode),
        // The ErrorHandler is the only channel for an error thrown inside `afterNextRender` or
        // inside the attach guard, so the tests that prove those paths need it.
        {
          provide: ErrorHandler,
          useValue: { handleError: (error: unknown) => reported.push(error) },
        },
      ],
    });
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await fixture.whenStable();
  }

  async function mount(configure?: (host: TestHost) => void): Promise<TestHost> {
    fixture = TestBed.createComponent(TestHost);
    configure?.(fixture.componentInstance);
    fixture.autoDetectChanges(true);
    await settle();
    return fixture.componentInstance;
  }

  return {
    mount,
    settle,
    cleanups,
    reported,
    destroy: () => fixture.destroy(),
    last: (): FakeEditorInstance => engine.state.instances.at(-1)!,
    log: (): string[] => [...engine.state.log],
    scroller: (): HTMLElement =>
      fixture.nativeElement.querySelector('.docx-editor__scroll-container') as HTMLElement,
    /** Create the host, never render it, and return the editor component inside. */
    createWithoutRendering: (): NgDocxEditorComponent => {
      fixture = TestBed.createComponent(TestHost);
      return fixture.debugElement.children[0]!.componentInstance as NgDocxEditorComponent;
    },
  };
}

describe.each(MODES)('NgDocxEditorComponent gaps (%s)', (mode: Mode) => {
  const bed = useEditorTestBed(mode);
  const { mount, settle, last } = bed;

  const hasDark = (): boolean => bed.scroller().classList.contains('dark');

  describe('colorMode system', () => {
    it('should_query_the_dark_scheme_media_when_the_color_mode_is_system', async () => {
      const { matchMedia } = stubSystemScheme(false);

      await mount((host) => host.colorMode.set('system'));

      expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    });

    it('should_add_dark_when_the_color_mode_is_system_and_the_os_prefers_dark', async () => {
      stubSystemScheme(true);

      await mount((host) => host.colorMode.set('system'));

      expect(hasDark()).toBe(true);
    });

    it('should_not_add_dark_when_the_color_mode_is_system_and_the_os_prefers_light', async () => {
      stubSystemScheme(false);

      await mount((host) => host.colorMode.set('system'));

      expect(hasDark()).toBe(false);
    });

    it('should_add_dark_when_the_os_scheme_changes_to_dark_while_the_color_mode_is_system', async () => {
      const { media } = stubSystemScheme(false);
      await mount((host) => host.colorMode.set('system'));

      media.fire(true);
      await settle();

      expect(hasDark()).toBe(true);
    });

    it('should_remove_dark_when_the_os_scheme_changes_to_light_while_the_color_mode_is_system', async () => {
      const { media } = stubSystemScheme(true);
      await mount((host) => host.colorMode.set('system'));

      media.fire(false);
      await settle();

      expect(hasDark()).toBe(false);
    });

    it('should_start_following_the_os_when_the_color_mode_switches_from_light_to_system', async () => {
      stubSystemScheme(true);
      const host = await mount((initial) => initial.colorMode.set('light'));

      host.colorMode.set('system');
      await settle();

      expect(hasDark()).toBe(true);
    });

    it('should_listen_for_change_events_on_the_media_query_list', async () => {
      const { media } = stubSystemScheme(false);

      await mount((host) => host.colorMode.set('system'));

      expect(media.listenerCount('change')).toBe(1);
    });

    it('should_remove_the_change_listener_when_the_component_is_destroyed', async () => {
      const { media } = stubSystemScheme(false);
      await mount((host) => host.colorMode.set('system'));

      bed.destroy();

      expect(media.listenerCount('change')).toBe(0);
    });

    it.each([
      ['light', 'light' as const],
      ['undefined', undefined],
    ])(
      'should_ignore_an_os_preference_for_dark_when_the_color_mode_is_%s',
      async (_name, colorMode) => {
        stubSystemScheme(true);

        await mount((host) => host.colorMode.set(colorMode));

        expect(hasDark()).toBe(false);
      }
    );

    it.each([
      ['light', 'light' as const],
      ['undefined', undefined],
    ])('should_ignore_an_os_change_to_dark_when_the_color_mode_is_%s', async (_name, colorMode) => {
      const { media } = stubSystemScheme(false);
      await mount((host) => host.colorMode.set(colorMode));

      media.fire(true);
      await settle();

      expect(hasDark()).toBe(false);
    });

    it('should_keep_dark_when_the_color_mode_is_dark_and_the_os_prefers_light', async () => {
      stubSystemScheme(false);

      await mount((host) => host.colorMode.set('dark'));

      expect(hasDark()).toBe(true);
    });

    it('should_create_the_engine_when_matchMedia_does_not_exist', async () => {
      vi.stubGlobal('matchMedia', undefined);

      await mount((host) => host.colorMode.set('system'));

      expect(engine.state.instances).toHaveLength(1);
    });

    it('should_add_no_dark_when_matchMedia_does_not_exist', async () => {
      vi.stubGlobal('matchMedia', undefined);

      await mount((host) => host.colorMode.set('system'));

      expect(hasDark()).toBe(false);
    });

    it('should_report_no_error_when_matchMedia_does_not_exist', async () => {
      vi.stubGlobal('matchMedia', undefined);

      await mount((host) => host.colorMode.set('system'));

      expect(bed.reported).toEqual([]);
    });
  });

  describe('public methods after the engine exists', () => {
    const command = { type: 'undo' } as unknown as EditorCommand;
    const execOptions = { origin: 'test' } as never;

    it('should_return_the_engine_instance_from_getEditor', async () => {
      const host = await mount();

      expect(host.editor().getEditor()).toBe(last());
    });

    it('should_return_the_new_engine_from_getEditor_when_the_document_changes', async () => {
      const host = await mount();

      host.document.set(new ArrayBuffer(2));
      await settle();

      expect(host.editor().getEditor()).toBe(last());
    });

    it('should_forward_the_document_to_the_engine_load', async () => {
      const host = await mount();
      const load = vi.spyOn(last(), 'load');
      const next = new ArrayBuffer(5);

      host.editor().load(next);

      expect(load).toHaveBeenCalledExactlyOnceWith(next);
    });

    it('should_resolve_save_to_what_the_engine_resolves', async () => {
      const host = await mount();
      const bytes = new ArrayBuffer(3);
      vi.spyOn(last(), 'save').mockResolvedValue(bytes);

      await expect(host.editor().save()).resolves.toBe(bytes);
    });

    it('should_reject_save_with_the_error_the_engine_rejects_with', async () => {
      const host = await mount();
      const failure = new Error('serialize failed');
      vi.spyOn(last(), 'save').mockRejectedValue(failure);

      await expect(host.editor().save()).rejects.toBe(failure);
    });

    it('should_return_the_engine_document_handle', async () => {
      const host = await mount();
      const handle = { id: 'doc-1', revision: 4 };
      vi.spyOn(last(), 'getDocumentHandle').mockReturnValue(handle);

      expect(host.editor().getDocumentHandle()).toBe(handle);
    });

    it('should_call_the_engine_focus_once', async () => {
      const host = await mount();
      const focus = vi.spyOn(last(), 'focus');

      host.editor().focus();

      expect(focus).toHaveBeenCalledTimes(1);
    });

    it('should_forward_the_command_and_options_to_the_engine_exec', async () => {
      const host = await mount();
      const exec = vi.spyOn(last(), 'exec');

      host.editor().exec(command, execOptions);

      expect(exec).toHaveBeenCalledExactlyOnceWith(command, execOptions);
    });

    it('should_return_the_result_of_the_engine_exec', async () => {
      const host = await mount();
      const result = { ok: false, code: 'refused', reason: 'read only' } as unknown as ExecResult;
      vi.spyOn(last(), 'exec').mockReturnValue(result);

      expect(host.editor().exec(command)).toBe(result);
    });

    it('should_forward_the_options_to_the_engine_snapshot', async () => {
      const host = await mount();
      const snapshot = vi.spyOn(last(), 'snapshot');

      host.editor().snapshot({ scope: 'selection' } as never);

      expect(snapshot).toHaveBeenCalledWith({ scope: 'selection' });
    });

    it('should_return_the_snapshot_the_engine_returns', async () => {
      const host = await mount();
      const engineSnapshot = { isLoading: false, isOpening: false, tag: 'fresh' };
      last().snapshotValue = engineSnapshot;

      expect(host.editor().snapshot()).toBe(engineSnapshot);
    });

    it('should_return_null_from_getEditor_after_the_component_is_destroyed', async () => {
      const host = await mount();
      const component = host.editor();

      bed.destroy();

      expect(component.getEditor()).toBeNull();
    });

    it('should_resolve_save_to_null_after_the_component_is_destroyed', async () => {
      const host = await mount();
      const component = host.editor();
      const instance = last();
      const save = vi.spyOn(instance, 'save');

      bed.destroy();

      await expect(component.save()).resolves.toBeNull();
      expect(save).not.toHaveBeenCalled();
    });

    it('should_refuse_exec_with_notFound_after_the_component_is_destroyed', async () => {
      const host = await mount();
      const component = host.editor();

      bed.destroy();

      expect(component.exec(command)).toEqual({
        ok: false,
        code: 'notFound',
        reason: 'no editor is mounted',
      });
    });
  });

  describe('methods before the engine exists', () => {
    it('should_not_throw_from_load_before_the_engine_exists', () => {
      const component = bed.createWithoutRendering();

      expect(() => component.load('blank')).not.toThrow();
    });

    it('should_not_throw_from_focus_before_the_engine_exists', () => {
      const component = bed.createWithoutRendering();

      expect(() => component.focus()).not.toThrow();
    });

    it('should_return_the_exact_notFound_refusal_from_exec_before_the_engine_exists', () => {
      const component = bed.createWithoutRendering();

      expect(component.exec({ type: 'undo' } as unknown as EditorCommand)).toEqual({
        ok: false,
        code: 'notFound',
        reason: 'no editor is mounted',
      });
    });

    it('should_create_no_engine_when_methods_are_called_before_the_first_render', () => {
      const component = bed.createWithoutRendering();

      component.load('blank');

      expect(engine.state.instances).toHaveLength(0);
    });
  });

  describe('zoom and zoomMode', () => {
    it('should_pass_zoomMode_to_the_engine_at_creation_and_not_apply_it_again', async () => {
      await mount((host) => host.zoomMode.set('auto'));

      expect([last().config['zoomMode'], last().calls]).toEqual(['auto', []]);
    });

    it('should_apply_a_zoomMode_change_in_place_without_replacing_the_engine', async () => {
      const host = await mount();

      host.zoomMode.set('auto');
      await settle();

      expect([engine.state.instances.length, last().calls]).toEqual([1, [['setZoomMode', 'auto']]]);
    });

    it('should_apply_the_new_zoomMode_when_it_changes_from_one_value_to_another', async () => {
      const fixed = { type: 'fixed' } as const;
      const host = await mount((initial) => initial.zoomMode.set('auto'));

      host.zoomMode.set(fixed);
      await settle();

      expect(last().calls).toEqual([['setZoomMode', fixed]]);
    });

    it('should_apply_nothing_when_zoomMode_becomes_undefined_after_a_defined_value', async () => {
      const host = await mount();
      host.zoomMode.set('auto');
      await settle();

      host.zoomMode.set(undefined);
      await settle();

      expect(last().calls).toEqual([['setZoomMode', 'auto']]);
    });

    it('should_apply_nothing_when_zoom_becomes_undefined_after_a_defined_value', async () => {
      const host = await mount();
      host.zoom.set(1.5);
      await settle();

      host.zoom.set(undefined);
      await settle();

      expect(last().calls).toEqual([['setZoom', 1.5]]);
    });

    it('should_omit_zoomMode_from_the_engine_config_when_it_is_not_set', async () => {
      await mount();

      expect('zoomMode' in last().config).toBe(false);
    });

    it('should_hand_a_replaced_engine_the_current_zoomMode_without_applying_it_again', async () => {
      const host = await mount();
      host.zoomMode.set('auto');
      await settle();

      host.document.set(new ArrayBuffer(4));
      await settle();

      expect([last().config['zoomMode'], last().calls]).toEqual(['auto', []]);
    });
  });

  describe('author, mode, and locale set back to undefined', () => {
    it.each([
      [
        'author',
        (host: TestHost) => host.author.set('Ada'),
        (host: TestHost) => host.author.set(undefined),
        'setAuthor',
      ],
      [
        'mode',
        (host: TestHost) => host.mode.set('view'),
        (host: TestHost) => host.mode.set(undefined),
        'setMode',
      ],
      [
        'locale',
        (host: TestHost) => host.locale.set('fr-FR'),
        (host: TestHost) => host.locale.set(undefined),
        'setLocale',
      ],
    ])(
      'should_pass_undefined_to_the_engine_when_%s_is_cleared_after_being_set',
      async (_name, set, clear, setter) => {
        const host = await mount();
        set(host);
        await settle();

        clear(host);
        await settle();

        expect(last().calls).toEqual([
          [setter, expect.anything()],
          [setter, undefined],
        ]);
      }
    );

    it.each([
      [
        'author',
        (host: TestHost) => host.author.set('Ada'),
        (host: TestHost) => host.author.set(undefined),
      ],
      [
        'mode',
        (host: TestHost) => host.mode.set('view'),
        (host: TestHost) => host.mode.set(undefined),
      ],
      [
        'locale',
        (host: TestHost) => host.locale.set('fr-FR'),
        (host: TestHost) => host.locale.set(undefined),
      ],
    ])('should_not_replace_the_engine_when_%s_is_cleared', async (_name, set, clear) => {
      const host = await mount();
      set(host);
      await settle();

      clear(host);
      await settle();

      expect(engine.state.instances).toHaveLength(1);
    });

    it('should_hand_a_replaced_engine_no_author_when_author_was_cleared', async () => {
      const host = await mount((initial) => initial.author.set('Ada'));
      host.author.set(undefined);
      await settle();

      host.document.set(new ArrayBuffer(4));
      await settle();

      expect('author' in last().config).toBe(false);
    });

    it('should_not_call_setAuthor_for_a_replaced_engine_when_author_was_cleared', async () => {
      const host = await mount((initial) => initial.author.set('Ada'));
      host.author.set(undefined);
      await settle();

      host.document.set(new ArrayBuffer(4));
      await settle();

      expect(last().calls).toEqual([]);
    });
  });

  describe('fonts', () => {
    const resolverA: FontResolver = () => Promise.resolve(undefined);
    const resolverB: FontResolver = () => Promise.resolve(undefined);

    it('should_call_setFonts_once_when_the_same_fonts_value_is_set_again', async () => {
      const host = await mount();
      host.fonts.set(resolverA);
      await settle();

      host.fonts.set(resolverA);
      await settle();

      expect(last().calls).toEqual([['setFonts', resolverA]]);
    });

    it('should_call_setFonts_for_each_new_fonts_value_in_order', async () => {
      const host = await mount();

      host.fonts.set(resolverA);
      await settle();
      host.fonts.set(resolverB);
      await settle();

      expect(last().calls).toEqual([
        ['setFonts', resolverA],
        ['setFonts', resolverB],
      ]);
    });

    it('should_call_setFonts_with_undefined_when_fonts_are_cleared', async () => {
      const host = await mount((initial) => initial.fonts.set(resolverA));

      host.fonts.set(undefined);
      await settle();

      expect(last().calls).toEqual([['setFonts', undefined]]);
    });

    it('should_not_call_setFonts_on_a_replaced_engine_that_was_created_with_the_current_fonts', async () => {
      const host = await mount();
      host.fonts.set(resolverA);
      await settle();

      host.document.set(new ArrayBuffer(4));
      await settle();

      expect([last().config['fonts'], last().calls]).toEqual([resolverA, []]);
    });

    it('should_not_call_setFonts_when_the_fonts_were_set_at_creation', async () => {
      await mount((host) => host.fonts.set(resolverA));

      expect(last().calls).toEqual([]);
    });

    // An unhandled rejection is reported by a channel that the test runner hides (zone.js `console`
    // output, or the Node `unhandledRejection` event, depending on the promise class). So the test
    // watches the cause instead: a promise is handled when something is attached with `then`
    // (`catch` calls `then`). A rejected promise nobody attaches to is the unhandled one.
    it('should_attach_a_rejection_handler_to_the_promise_that_setFonts_returns', async () => {
      const host = await mount();
      const rejection = Promise.reject(new Error('the engine is destroyed'));
      const catchFn = vi.fn();
      rejection.catch(catchFn);
      const catchSpy = vi.spyOn(rejection, 'catch').mockImplementation(catchFn);
      vi.spyOn(last(), 'setFonts').mockReturnValue(rejection);

      host.fonts.set(resolverA);
      await settle();

      expect(catchSpy).toHaveBeenCalled();
      expect(catchFn).toHaveBeenCalled();
    });
  });

  describe('fontError output', () => {
    const fontFailure = { family: 'Missing Sans', reason: 'not found' };

    it('should_emit_fontError_with_the_error_the_engine_reports', async () => {
      const host = await mount();
      const onFontError = last().config['onFontError'] as (error: unknown) => void;

      onFontError(fontFailure);

      expect(host.fontErrors).toEqual([fontFailure]);
    });
  });

  describe('stronger replacements for weak tests of the first file', () => {
    it('should_pass_only_the_inputs_that_are_set_to_the_engine_config', async () => {
      await mount();

      expect(Object.keys(last().config).sort()).toEqual(['document', 'onFontError']);
    });

    it('should_create_nothing_when_the_component_is_destroyed_before_the_first_render_and_a_tick_runs', async () => {
      bed.createWithoutRendering();
      bed.destroy();

      TestBed.inject(ApplicationRef).tick();
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(bed.log()).toEqual([]);
    });

    it('should_unsubscribe_from_every_engine_event_when_the_component_is_destroyed', async () => {
      await mount();
      const instance = last();

      bed.destroy();

      expect(instance.handlerCount()).toBe(0);
    });

    it('should_unsubscribe_from_the_old_engine_when_the_document_changes', async () => {
      const host = await mount();
      const old = last();

      host.document.set(new ArrayBuffer(4));
      await settle();

      expect(old.handlerCount()).toBe(0);
    });

    it('should_not_emit_documentChange_for_an_event_of_a_replaced_engine', async () => {
      const host = await mount();
      const old = last();
      host.document.set(new ArrayBuffer(4));
      await settle();

      old.emit('change', { stale: true });
      await settle();

      expect(host.changes).toEqual([]);
    });

    it('should_not_overwrite_the_state_with_the_snapshot_of_a_replaced_engine', async () => {
      const host = await mount();
      const old = last();
      old.snapshotValue = { ...old.snapshotValue, page: { current: 1, total: 99 } };
      host.document.set(new ArrayBuffer(4));
      await settle();

      old.emit('change', {});
      await settle();

      expect(host.editor().state()).not.toBe(old.snapshotValue);
    });

    it('should_not_read_the_snapshot_for_a_publish_queued_before_the_component_is_destroyed', async () => {
      await mount();
      const instance = last();
      const snapshot = vi.spyOn(instance, 'snapshot');
      instance.emit('selectionChange');

      bed.destroy();
      await Promise.resolve();

      expect(snapshot).not.toHaveBeenCalled();
    });

    it('should_keep_the_loading_snapshot_when_a_publish_queued_before_destroy_would_run_after_it', async () => {
      const host = await mount();
      const component = host.editor();
      last().emit('selectionChange');

      bed.destroy();
      await Promise.resolve();

      expect(component.state()).toBe(engine.loadingSnapshot);
    });

    it('should_report_an_attach_error_that_is_not_an_open_failure_to_the_error_handler', async () => {
      engine.state.attachThrows = true;

      await mount();

      expect(bed.reported).toEqual([new Error('attach failed')]);
    });

    it('should_not_report_an_attach_error_that_is_an_open_failure', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      engine.state.attachThrows = true;
      const original = engine.FakeEditor.prototype.attach;
      vi.spyOn(engine.FakeEditor.prototype, 'attach').mockImplementation(function (
        this: FakeEditorInstance
      ) {
        this.snapshotValue = {
          ...this.snapshotValue,
          openFailure: { code: 'open.failed', reason: 'damaged' },
        };
        original.call(this);
      });

      await mount();

      expect(bed.reported).toEqual([]);
    });

    it('should_keep_the_engine_reachable_when_the_attach_error_is_an_open_failure', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      engine.state.attachThrows = true;
      const original = engine.FakeEditor.prototype.attach;
      vi.spyOn(engine.FakeEditor.prototype, 'attach').mockImplementation(function (
        this: FakeEditorInstance
      ) {
        this.snapshotValue = {
          ...this.snapshotValue,
          openFailure: { code: 'open.failed', reason: 'damaged' },
        };
        original.call(this);
      });

      const host = await mount();

      expect(host.editor().getEditor()).toBe(last());
    });

    it('should_emit_documentChange_for_a_new_engine_event_after_a_burst_was_already_published', async () => {
      const host = await mount();
      last().emit('change', { n: 1 });
      await settle();

      last().emit('change', { n: 2 });
      await settle();

      expect(host.changes).toEqual([{ n: 1 }, { n: 2 }]);
    });

    it('should_publish_a_later_burst_after_an_earlier_burst_was_published', async () => {
      const host = await mount();
      last().emit('selectionChange');
      await settle();
      last().snapshotValue = { ...last().snapshotValue, page: { current: 1, total: 8 } };

      last().emit('selectionChange');
      await settle();

      expect(host.editor().state().page.total).toBe(8);
    });
  });
});

describe('NgDocxEditorComponent gaps (zone-based only)', () => {
  // `NgZone.isInAngularZone()` is only meaningful with a real zone, so this suite is a separate
  // describe and not a condition inside a test of the matrix above.
  const bed = useEditorTestBed('zone-based');
  const { mount, last } = bed;

  it('should_emit_fontError_inside_the_Angular_zone_when_the_engine_reports_it_from_outside', async () => {
    const host = await mount();
    const onFontError = last().config['onFontError'] as (error: unknown) => void;

    TestBed.inject(NgZone).runOutsideAngular(() => onFontError({ family: 'Missing Sans' }));

    expect(host.fontErrorInZone).toEqual([true]);
  });
});
