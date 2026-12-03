// Unit tier: the logic of the adapter, not the engine.
//
// The engine module is replaced by a fake that records what the component does to it (the calls and
// their order) and lets a test fire events. The real engine is covered by its own suite, and the
// component against the real engine by the behavior tier (ticket "Behavior tier and golden fixtures").
//
// Every suite runs twice, once per change-detection mode. The mode is set explicitly with a
// provider: TestBed picks a default that differs between Angular majors.

import {
  ChangeDetectionStrategy,
  Component,
  NgZone,
  provideZoneChangeDetection,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
    /** One line per call, in order: `create#0`, `attach#0`, `detach#0`, `destroy#0`, ... */
    log: [] as string[],
    /** `NgZone.isInAngularZone()` at the moment each instance was created. */
    zoneAtCreate: [] as boolean[],
    attachThrows: false,
  };

  class FakeEditor {
    readonly id = state.instances.length;
    readonly handlers = new Map<string, Set<Handler>>();
    readonly calls: Array<[string, unknown]> = [];
    host: unknown = null;
    snapshotCalls = 0;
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

    attach(element: unknown): void {
      state.log.push(`attach#${this.id}`);
      this.host = element;
      if (state.attachThrows) throw new Error('attach failed');
    }
    detach(): void {
      state.log.push(`detach#${this.id}`);
    }
    destroy(): void {
      state.log.push(`destroy#${this.id}`);
      this.handlers.clear();
    }
    snapshot(): Record<string, unknown> {
      this.snapshotCalls++;
      return this.snapshotValue;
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
  createDocxEditor: (config: Record<string, unknown>) => {
    engine.state.zoneAtCreate.push(NgZone.isInAngularZone());
    return new engine.FakeEditor(config);
  },
}));

type DocumentValue = ArrayBuffer | 'blank';

@Component({
  selector: 'test-host',
  imports: [NgDocxEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-docx-editor
      #editor
      [document]="document()"
      [fonts]="fonts()"
      [author]="author()"
      [mode]="mode()"
      [zoom]="zoom()"
      [locale]="locale()"
      [colorMode]="colorMode()"
      (ready)="ready.push($event)"
      (documentChange)="onChange($event)"
      (loadError)="failures.push($event)"
    />
    <output>{{ editor.state().page.total }}</output>
  `,
})
class TestHost {
  readonly document = signal<DocumentValue>('blank');
  readonly fonts = signal<FontResolver | undefined>(undefined);
  readonly author = signal<string | undefined>(undefined);
  readonly mode = signal<'edit' | 'view' | 'suggesting' | undefined>(undefined);
  readonly zoom = signal<number | undefined>(undefined);
  readonly locale = signal<string | undefined>(undefined);
  readonly colorMode = signal<'light' | 'dark' | 'system' | undefined>(undefined);

  readonly ready: unknown[] = [];
  readonly failures: unknown[] = [];
  readonly changes: unknown[] = [];
  /** `NgZone.isInAngularZone()` inside each `documentChange` handler. */
  readonly changeInZone: boolean[] = [];

  onChange(change: unknown): void {
    this.changes.push(change);
    this.changeInZone.push(NgZone.isInAngularZone());
  }
}

const MODES = ['zoneless', 'zone-based'] as const;
type Mode = (typeof MODES)[number];

describe.each(MODES)('NgDocxEditorComponent (%s)', (mode: Mode) => {
  let fixture: ComponentFixture<TestHost>;

  const last = () => engine.state.instances.at(-1)!;
  const log = () => [...engine.state.log];

  /** Let rendering, the `afterNextRender` creation, and the coalescing microtask all finish. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await fixture.whenStable();
  }

  /** Create the host and wait until the engine exists. */
  async function mount(configure?: (host: TestHost) => void): Promise<TestHost> {
    fixture = TestBed.createComponent(TestHost);
    configure?.(fixture.componentInstance);
    // Zone-based fixtures do not render on their own; zoneless ones already do. Neither test calls
    // `detectChanges()`: a missed change notification must fail a test, not be hidden by one.
    fixture.autoDetectChanges(true);
    await settle();
    return fixture.componentInstance;
  }

  const editorElement = (): HTMLElement =>
    fixture.nativeElement.querySelector('.docx-editor__scroll-container') as HTMLElement;
  const outputText = (): string => fixture.nativeElement.querySelector('output').textContent.trim();

  beforeEach(() => {
    engine.state.instances.length = 0;
    engine.state.log.length = 0;
    engine.state.zoneAtCreate.length = 0;
    engine.state.attachThrows = false;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        mode === 'zoneless' ? provideZonelessChangeDetection() : provideZoneChangeDetection(),
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('creation', () => {
    it('should create the engine once, outside the zone, and attach it to the host element', async () => {
      await mount();

      expect(log()).toEqual(['create#0', 'attach#0']);
      expect(engine.state.zoneAtCreate).toEqual([false]);
      expect(last().host).toBe(editorElement().querySelector('.docx-paginated-surface'));
      expect(last().config['document']).toBe('blank');
    });

    it('should create nothing when the component is destroyed before the first render', async () => {
      fixture = TestBed.createComponent(TestHost);
      fixture.destroy();
      await Promise.resolve();

      expect(log()).toEqual([]);
    });

    it('should pass the inputs set at creation to the engine instead of applying them again', async () => {
      const fonts: FontResolver = () => Promise.resolve(undefined);
      await mount((host) => {
        host.fonts.set(fonts);
        host.author.set('Ada');
        host.mode.set('view');
        host.zoom.set(1.25);
        host.locale.set('fr-FR');
      });

      expect(last().config).toMatchObject({
        fonts,
        author: 'Ada',
        mode: 'view',
        zoom: 1.25,
        locale: 'fr-FR',
      });
      expect(last().calls).toEqual([]);
    });
  });

  describe('remount versus apply in place', () => {
    it('should replace the engine, detaching before destroying, when the document changes', async () => {
      const host = await mount();
      const next = new ArrayBuffer(8);

      host.document.set(next);
      await settle();

      expect(log()).toEqual([
        'create#0',
        'attach#0',
        'detach#0',
        'destroy#0',
        'create#1',
        'attach#1',
      ]);
      expect(last().config['document']).toBe(next);
    });

    it.each([
      ['author', (host: TestHost) => host.author.set('Grace'), 'setAuthor', 'Grace'],
      ['mode', (host: TestHost) => host.mode.set('suggesting'), 'setMode', 'suggesting'],
      ['zoom', (host: TestHost) => host.zoom.set(1.5), 'setZoom', 1.5],
      ['locale', (host: TestHost) => host.locale.set('de-DE'), 'setLocale', 'de-DE'],
    ])(
      'should apply %s in place without replacing the engine',
      async (_name, change, setter, value) => {
        const host = await mount();

        change(host);
        await settle();

        expect(engine.state.instances).toHaveLength(1);
        expect(log()).toEqual(['create#0', 'attach#0']);
        expect(last().calls).toEqual([[setter, value]]);
      }
    );

    it('should apply new fonts in place', async () => {
      const host = await mount();
      const fonts: FontResolver = () => Promise.resolve(undefined);

      host.fonts.set(fonts);
      await settle();

      expect(engine.state.instances).toHaveLength(1);
      expect(last().calls).toEqual([['setFonts', fonts]]);
    });

    it('should hand a replaced engine the current values instead of applying them one by one', async () => {
      const host = await mount();
      host.zoom.set(2);
      host.author.set('Linus');
      await settle();

      host.document.set(new ArrayBuffer(4));
      await settle();

      expect(engine.state.instances).toHaveLength(2);
      expect(last().config).toMatchObject({ zoom: 2, author: 'Linus' });
      expect(last().calls).toEqual([]);
    });
  });

  describe('state and notifications', () => {
    it('should read the engine state once for a burst of events', async () => {
      await mount();
      const before = last().snapshotCalls;

      for (let i = 0; i < 3; i++) last().emit('change', { n: i });
      last().emit('selectionChange');
      last().emit('error');
      await Promise.resolve();

      expect(last().snapshotCalls - before).toBe(1);
    });

    it('should show a changed engine state in the template without a manual change detection', async () => {
      await mount();
      expect(outputText()).toBe('1');

      last().snapshotValue = { ...last().snapshotValue, page: { current: 1, total: 7 } };
      last().emit('change', {});
      await settle();

      expect(outputText()).toBe('7');
    });

    it('should emit documentChange for every edit, inside the zone', async () => {
      const host = await mount();

      last().emit('change', { n: 1 });
      last().emit('change', { n: 2 });
      await settle();

      expect(host.changes).toEqual([{ n: 1 }, { n: 2 }]);
      // `NgZone.isInAngularZone()` is only meaningful with a real zone.
      if (mode === 'zone-based') expect(host.changeInZone).toEqual([true, true]);
    });

    it('should hold the loading snapshot until an engine exists', async () => {
      fixture = TestBed.createComponent(TestHost);
      const component = fixture.debugElement.children[0]!
        .componentInstance as NgDocxEditorComponent;

      expect(component.state()).toBe(engine.loadingSnapshot);
      expect(component.snapshot()).toBe(engine.loadingSnapshot);
      expect(component.getEditor()).toBeNull();
      expect(component.getDocumentHandle()).toBeNull();
      expect(component.exec({ type: 'undo' } as never)).toMatchObject({
        ok: false,
        code: 'notFound',
      });
      await expect(component.save()).resolves.toBeNull();
    });
  });

  describe('ready and loadError', () => {
    const opened = {
      isLoading: false,
      isOpening: false,
      page: { current: 1, total: 1 },
      openFailure: null,
    };

    it('should emit ready once per engine, after the open finished', async () => {
      const host = await mount();
      expect(host.ready).toEqual([]);

      last().snapshotValue = opened;
      last().emit('change', {});
      await settle();
      last().emit('selectionChange');
      await settle();

      expect(host.ready).toEqual([last()]);
    });

    it('should emit ready again for a replaced engine', async () => {
      const host = await mount();
      last().snapshotValue = opened;
      last().emit('change', {});
      await settle();

      host.document.set(new ArrayBuffer(2));
      await settle();
      last().snapshotValue = opened;
      last().emit('change', {});
      await settle();

      expect(host.ready).toHaveLength(2);
      expect(host.ready[0]).not.toBe(host.ready[1]);
    });

    it('should emit loadError once for a failure, and not emit ready', async () => {
      const host = await mount();
      const failure = { code: 'open.failed', reason: 'damaged' };

      last().snapshotValue = { ...opened, openFailure: failure };
      last().emit('change', {});
      await settle();
      last().emit('selectionChange');
      await settle();

      expect(host.failures).toEqual([failure]);
      expect(host.ready).toEqual([]);
    });

    it('should emit loadError again when the failure is a new one', async () => {
      const host = await mount();
      const first = { code: 'open.failed', reason: 'damaged' };
      const second = { code: 'open.failed', reason: 'not-docx' };

      last().snapshotValue = { ...opened, openFailure: first };
      last().emit('change', {});
      await settle();
      last().snapshotValue = { ...opened, openFailure: second };
      last().emit('change', {});
      await settle();

      expect(host.failures).toEqual([first, second]);
    });

    it('should survive an attach that throws for a failed open, and keep the engine', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      engine.state.attachThrows = true;
      const failedAttach = { ...opened, openFailure: { code: 'open.failed', reason: 'damaged' } };
      // The fake reports the failure on the snapshot before `attach` throws, as the engine does.
      const original = engine.FakeEditor.prototype.attach;
      vi.spyOn(engine.FakeEditor.prototype, 'attach').mockImplementation(function (
        this: InstanceType<typeof engine.FakeEditor>,
        el: unknown
      ) {
        this.snapshotValue = failedAttach;
        original.call(this, el);
      });

      const host = await mount();

      expect(engine.state.instances).toHaveLength(1);
      expect(consoleError).toHaveBeenCalled();
      expect(host.failures).toEqual([failedAttach.openFailure]);
    });
  });

  describe('teardown', () => {
    it('should detach before destroying when the component is destroyed', async () => {
      await mount();

      fixture.destroy();

      expect(log()).toEqual(['create#0', 'attach#0', 'detach#0', 'destroy#0']);
    });

    it('should ignore events that arrive after the component is destroyed', async () => {
      await mount();
      const instance = last();
      instance.emit('change', {});
      fixture.destroy();
      const before = instance.snapshotCalls;

      await Promise.resolve();

      expect(instance.snapshotCalls).toBe(before);
    });
  });

  describe('colorMode', () => {
    it('should add the dark class for the dark mode only', async () => {
      const host = await mount();
      expect(editorElement().classList.contains('dark')).toBe(false);

      host.colorMode.set('dark');
      await settle();
      expect(editorElement().classList.contains('dark')).toBe(true);

      host.colorMode.set('light');
      await settle();
      expect(editorElement().classList.contains('dark')).toBe(false);
    });

    it('should never touch the engine for a color mode change', async () => {
      const host = await mount();

      host.colorMode.set('dark');
      await settle();

      expect(last().calls).toEqual([]);
      expect(engine.state.instances).toHaveLength(1);
    });
  });
});

// A control for the template test above. In a zoneless application a plain field that changes
// without a signal write or a change notification does not update the view. If this control ever
// stopped holding, "should show a changed engine state in the template without a manual change
// detection" would no longer prove that the bridge writes a signal.
describe('negative control (zoneless)', () => {
  it('should not refresh a view whose plain field changed without a notification', async () => {
    @Component({
      selector: 'plain-field',
      changeDetection: ChangeDetectionStrategy.OnPush,
      template: `{{ value }}`,
    })
    class PlainField {
      value = 'before';
    }

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const control = TestBed.createComponent(PlainField);
    await control.whenStable();
    expect(control.nativeElement.textContent).toBe('before');

    control.componentInstance.value = 'after';
    await control.whenStable();

    expect(control.nativeElement.textContent).toBe('before');
  });
});
