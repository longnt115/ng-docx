import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { NgDocxEditorComponent } from '@ronn/ngx-docx';
import type { DocumentOpenFailure } from '@ronn/docx-engine/contracts/editor';
import { packagedFonts } from '@docx-editor.dev/fonts';

// The demo is the first consumer of the library. It is also what the Playwright smoke probe drives:
// `window.__demo` exposes the component so a probe can read state and call methods without a toolbar
// (phase 1 has none).
@Component({
  selector: 'app-root',
  imports: [NgDocxEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (bytes(); as document) {
      <ng-docx-editor
        [document]="document"
        [fonts]="fonts"
        [zoom]="zoom()"
        [mode]="mode()"
        (ready)="onReady()"
        (documentChange)="changes.set(changes() + 1)"
        (fontError)="fontErrors.set(fontErrors() + 1)"
        (loadError)="onLoadError($event)"
      />
    } @else if (sampleFetchError(); as message) {
      <p role="alert">Could not load sample.docx: {{ message }}</p>
    } @else {
      <p>Loading sample.docx...</p>
    }
  `,
})
export class App {
  protected readonly editor = viewChild(NgDocxEditorComponent);
  protected readonly bytes = signal<ArrayBuffer | null>(null);
  protected readonly sampleFetchError = signal<string | null>(null);
  protected readonly zoom = signal<number | undefined>(undefined);
  protected readonly mode = signal<'edit' | 'view' | 'suggesting' | undefined>(undefined);
  protected readonly fonts = packagedFonts();
  protected readonly changes = signal(0);
  protected readonly fontErrors = signal(0);
  protected readonly readyCount = signal(0);
  protected readonly loadFailures = signal<DocumentOpenFailure[]>([]);

  constructor() {
    fetch('sample.docx')
      .then((response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
        return response.arrayBuffer();
      })
      .then((bytes) => this.bytes.set(bytes))
      .catch((error: unknown) =>
        this.sampleFetchError.set(error instanceof Error ? error.message : String(error))
      );
    (globalThis as { __demo?: unknown }).__demo = this;
  }

  protected onReady(): void {
    this.readyCount.update((n) => n + 1);
  }

  protected onLoadError(failure: DocumentOpenFailure): void {
    this.loadFailures.update((all) => [...all, failure]);
  }

  /** Probe hook: the component, once it exists. */
  component(): NgDocxEditorComponent | undefined {
    return this.editor();
  }

  /** Probe hook: counters the component's outputs fed. */
  counters(): { ready: number; changes: number; fontErrors: number; loadFailures: number } {
    return {
      ready: this.readyCount(),
      changes: this.changes(),
      fontErrors: this.fontErrors(),
      loadFailures: this.loadFailures().length,
    };
  }

  /** Probe hook: replace the document, for the remount check. */
  replaceDocument(bytes: ArrayBuffer): void {
    this.bytes.set(bytes);
  }

  /** Probe hook: set the zoom input, for the in-place check. */
  setZoom(zoom: number | undefined): void {
    this.zoom.set(zoom);
  }

  /** Probe hook: set the mode input, for the in-place check. */
  setMode(mode: 'edit' | 'view' | 'suggesting' | undefined): void {
    this.mode.set(mode);
  }
}
