// Turns a generated Angular application into a consumer of the packed @ronn/ngx-docx.
//
// CI uses it for the matrix: pack the adapter on the v21 toolchain, then build an app on each
// supported Angular major against those tarballs. It edits only the app it is pointed at.
//
// Usage: node tools/ci/configure-consumer.mjs <app-dir> [--zone]
//   --zone  also build a zone-based configuration (polyfills: zone.js, provideZoneChangeDetection)
//
// The three angular.json edits are the ones the adapter README documents. Keep them in step.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [appDirArg, ...flags] = process.argv.slice(2);
if (!appDirArg) {
  console.error('usage: node tools/ci/configure-consumer.mjs <app-dir> [--zone]');
  process.exit(2);
}
const appDir = resolve(appDirArg);
const zone = flags.includes('--zone');
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const ng = JSON.parse(readFileSync(join(appDir, 'angular.json'), 'utf8'));
const projectName = Object.keys(ng.projects)[0];
const build = ng.projects[projectName].architect.build;

build.options.assets = [
  ...(build.options.assets ?? []),
  { glob: 'harfbuzz.wasm', input: 'node_modules/@ronn/docx-engine/dist', output: '' },
  { glob: '**/*', input: 'node_modules/@docx-editor.dev/fonts/assets', output: '/assets' },
];
build.options.styles = [
  'node_modules/@ronn/docx-engine/dist/editor.css',
  ...(build.options.styles ?? []),
];
// The engine bundle is about 5.8 MB. A default budget would fail the build for the wrong reason.
build.options.budgets = [{ type: 'initial', maximumWarning: '6MB', maximumError: '8MB' }];
for (const configuration of Object.values(build.configurations ?? {})) {
  if (configuration.budgets) configuration.budgets = build.options.budgets;
}

if (zone) {
  const configDir = join(appDir, 'src', 'app');
  writeFileSync(
    join(configDir, 'app.config.zone.ts'),
    [
      '// Zone-based configuration, used only by the `zone` build configuration.',
      "import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';",
      '',
      'export const appConfig: ApplicationConfig = {',
      '  providers: [provideZoneChangeDetection({ eventCoalescing: true })],',
      '};',
      '',
    ].join('\n')
  );
  build.configurations = build.configurations ?? {};
  build.configurations.zone = {
    polyfills: ['zone.js'],
    outputPath: `dist/${projectName}-zone`,
    fileReplacements: [{ replace: 'src/app/app.config.ts', with: 'src/app/app.config.zone.ts' }],
  };
}

mkdirSync(join(appDir, 'public'), { recursive: true });
const sample = join(repoRoot, 'projects', 'demo', 'public', 'sample.docx');
if (existsSync(sample)) copyFileSync(sample, join(appDir, 'public', 'sample.docx'));

writeFileSync(
  join(appDir, 'src', 'app', 'app.ts'),
  `import {
  ChangeDetectionStrategy,
  Component,
  signal,
  viewChild,
} from '@angular/core';
import { NgDocxEditorComponent } from '@ronn/ngx-docx';
import type {
  DocumentChange,
  DocumentOpenFailure,
} from '@ronn/docx-engine/contracts/editor';

// The CI consumer: it must compile, build, and RUN against the packed adapter on this Angular major.
// window.__demo carries the same probe hooks as projects/demo, so tools/probe-demo.mjs drives both.
@Component({
  selector: 'app-root',
  imports: [NgDocxEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: \`
    @if (bytes(); as document) {
      <ng-docx-editor
        [document]="document"
        [zoom]="zoom()"
        [mode]="mode()"
        (ready)="readyCount.set(readyCount() + 1)"
        (documentChange)="changes.set(changes() + 1)"
        (fontError)="fontErrors.set(fontErrors() + 1)"
        (loadError)="onLoadError($event)"
      />
    } @else {
      <p>loading</p>
    }
    <output>{{ readyCount() }}</output>
  \`,
})
export class App {
  protected readonly editor = viewChild(NgDocxEditorComponent);
  protected readonly bytes = signal<ArrayBuffer | null>(null);
  protected readonly zoom = signal<number | undefined>(undefined);
  protected readonly mode = signal<'edit' | 'view' | 'suggesting' | undefined>(undefined);
  protected readonly readyCount = signal(0);
  protected readonly changes = signal(0);
  protected readonly fontErrors = signal(0);
  protected readonly loadFailures = signal<DocumentOpenFailure[]>([]);

  constructor() {
    fetch('sample.docx')
      .then((response) => response.arrayBuffer())
      .then((bytes) => this.bytes.set(bytes));
    (globalThis as { __demo?: unknown }).__demo = this;
  }

  protected onLoadError(failure: DocumentOpenFailure): void {
    this.loadFailures.update((all) => [...all, failure]);
  }

  component(): NgDocxEditorComponent | undefined {
    return this.editor();
  }

  counters(): { ready: number; changes: number; fontErrors: number; loadFailures: number } {
    return {
      ready: this.readyCount(),
      changes: this.changes(),
      fontErrors: this.fontErrors(),
      loadFailures: this.loadFailures().length,
    };
  }

  replaceDocument(bytes: ArrayBuffer): void {
    this.bytes.set(bytes);
  }

  setZoom(zoom: number | undefined): void {
    this.zoom.set(zoom);
  }

  setMode(mode: 'edit' | 'view' | 'suggesting' | undefined): void {
    this.mode.set(mode);
  }
}
`
);
for (const file of ['app.html', 'app.css']) {
  const path = join(appDir, 'src', 'app', file);
  if (existsSync(path)) writeFileSync(path, '');
}

writeFileSync(join(appDir, 'angular.json'), JSON.stringify(ng, null, 2) + '\n');
console.log(`configured ${projectName} at ${appDir}${zone ? ' (zone configuration added)' : ''}`);
