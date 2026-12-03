# @ronn/ngx-docx

An Angular component that shows a DOCX document, lets the user edit it, and saves it back to DOCX.
It wraps `@ronn/docx-engine`, a framework-neutral document engine that does the OOXML parsing,
layout, and painting.

Phase 1 has no toolbar. The component exposes the editor state as signals and gives you seven
methods, so your application builds its own controls.

Supported Angular versions: **21 and 22**. Both were built and run in a real browser, with and
without `zone.js`. Angular 20 and older are not supported: Angular no longer fixes them.

## Install

Until the first publish, install from tarballs built in the library repository:

```bash
# In the library repository:
pnpm install
pnpm --dir packages/engine run build     # engine bundle, styles, declarations, wasm
pnpm exec ng build ngx-docx              # the adapter package into dist/ngx-docx
mkdir -p artifacts
npm pack ./dist/ngx-docx --pack-destination artifacts
npm pack ./packages/engine --pack-destination artifacts

# In your application (Angular 22 needs Node 24.16 or later):
pnpm add ../artifacts/ronn-ngx-docx-*.tgz ../artifacts/ronn-docx-engine-*.tgz
```

`@angular/core` and `@ronn/docx-engine` are peer dependencies. Install the engine in the
application: it must be one copy, because the engine holds module-level caches keyed by object
identity.

## Set up `angular.json`

The application builder does not emit the engine's WebAssembly file or the font files by itself.
Add these entries (paths are relative to the workspace root):

```json
{
  "assets": [
    { "glob": "harfbuzz.wasm", "input": "node_modules/@ronn/docx-engine/dist", "output": "" },
    { "glob": "**/*", "input": "node_modules/@docx-editor.dev/fonts/assets", "output": "/assets" }
  ],
  "styles": ["node_modules/@ronn/docx-engine/dist/editor.css"]
}
```

- The first asset copies `harfbuzz.wasm` to the served root. The engine needs it to shape text.
- The second asset copies the packaged fonts. Add it only if you pass `@docx-editor.dev/fonts`.
- The stylesheet carries the engine styles and the `--doc-*` tokens the component relies on.

If you serve `harfbuzz.wasm` from another path, call `setHarfBuzzWasmUrl(url)` from
`@ronn/docx-engine/layout` before the first editor is created.

## Quick start

```ts
import { ChangeDetectionStrategy, Component, viewChild, signal } from '@angular/core';
import { NgDocxEditorComponent } from '@ronn/ngx-docx';
import { packagedFonts } from '@docx-editor.dev/fonts';

@Component({
  selector: 'app-document',
  imports: [NgDocxEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ':host { display: block; height: 100vh; }',
  template: `
    @if (bytes(); as document) {
      <ng-docx-editor #editor [document]="document" [fonts]="fonts" />
    } @else {
      <p>Loading…</p>
    }
  `,
})
export class DocumentPage {
  private readonly editor = viewChild(NgDocxEditorComponent);
  readonly bytes = signal<ArrayBuffer | null>(null);
  readonly fonts = packagedFonts();

  constructor() {
    fetch('/sample.docx')
      .then((response) => response.arrayBuffer())
      .then((data) => this.bytes.set(data));
  }
}
```

Give the host a height. The component fills it and scrolls the pages inside.

## API

### Inputs (signal inputs)

| Input | Type | Default | Notes |
| --- | --- | --- | --- |
| `document` | `ArrayBuffer \| Uint8Array \| DocumentHandle \| 'blank'` | required | A new value **replaces** the editor and its undo history |
| `fonts` | `FontConfiguration \| FontConfigurationFragment \| FontResolver` | none | Replaces fonts in place; keeps edits and history |
| `author` | `string` | none | Author of later comments and tracked changes |
| `mode` | `'edit' \| 'view' \| 'suggesting'` | document decides | Applies in place |
| `zoom` | `number` | 1 | Applies in place |
| `zoomMode` | `ZoomMode \| 'auto'` | engine decides | Applies in place |
| `locale` | `string` (BCP 47) | `en-US` | Regional date input and engine labels |
| `colorMode` | `'light' \| 'dark' \| 'system'` | `'light'` | Adds the `dark` class; never touches the engine |

### Outputs

| Output | Payload | When |
| --- | --- | --- |
| `ready` | `DocxEditorInstance` | Once per editor, after the document opens |
| `documentChange` | `DocumentChange` | Every committed edit (local or remote) |
| `fontError` | `EditorFontError` | A font failed to load |
| `loadError` | `DocumentOpenFailure` | The document failed to open; one per distinct failure |

### State

`state` is a read-only signal of `EditorSnapshot`. It holds a loading snapshot until the editor
exists. Narrow it so unrelated changes do not re-render your view:

```ts
readonly pages = computed(() => this.editor()?.state().page ?? { current: 0, total: 0 }, {
  equal: (a, b) => a.current === b.current && a.total === b.total,
});
```

### Methods

Reach them through `viewChild(NgDocxEditorComponent)`. Every method is safe before the editor
exists: a mutation does nothing and a read returns the empty answer.

| Method | Returns | Notes |
| --- | --- | --- |
| `load(document)` | `void` | Opens a document on the existing editor (keeps the instance) |
| `save()` | `Promise<ArrayBuffer \| null>` | Serializes the document; `null` before mount |
| `getDocumentHandle()` | `DocumentHandle \| null` | Identity and revision of the loaded document |
| `getEditor()` | `DocxEditorInstance \| null` | The full engine instance for advanced use |
| `focus()` | `void` | Moves focus to the document surface |
| `exec(command, options?)` | `ExecResult` | Runs a typed command (see below) |
| `snapshot(options?)` | `EditorSnapshot` | Reads state synchronously |

## Common tasks

**Open a file the user picks**

```ts
async onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) this.bytes.set(await file.arrayBuffer());
}
```

Setting `bytes` gives the component a new document, so it replaces the editor. To swap the
document on the **same** editor and keep the instance, call `load()` instead:

```ts
this.editor()?.load(await file.arrayBuffer());
```

**Save and download**

```ts
async save() {
  const data = await this.editor()?.save();
  if (!data) return;
  const url = URL.createObjectURL(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'edited.docx' });
  link.click();
  URL.revokeObjectURL(url);
}
```

**Edit through commands**

```ts
const editor = this.editor()!;
editor.exec({ type: 'insertText', text: 'Hello' });        // types at the selection
editor.exec({ type: 'applyFormatting', marks: { bold: true } });
editor.exec({ type: 'undo' });
editor.exec({ type: 'selectAll' });
editor.exec({ type: 'setSelection', range: { anchor: { paragraphId, offset: 0 }, head: { paragraphId, offset: 5 } } });
```

`exec` returns `{ ok: true, changed }` or `{ ok: false, code, reason }`. Check `ok` before you
assume the edit landed. The full command list is `EditorCommands` in
`@ronn/docx-engine/contracts/editor`.

**Zoom**

`zoom` and `zoomMode` are engine methods, not commands. Call them on the instance, or bind the
input:

```ts
this.editor()?.getEditor()?.setZoom(1.25);
this.editor()?.getEditor()?.setZoomMode('auto'); // or a ZoomMode object, e.g. { type: 'fit', fit: 'pageWidth' }
```

```html
<ng-docx-editor [document]="doc" [zoom]="zoom()" [zoomMode]="zoomMode()" />
```

## Behavior notes

- **`ready` means the document is open, not that the layout is final.** On a long document the
  page count keeps growing for a few seconds after `ready`. Wait until `state().page.total` stops
  changing before you show a final page count.
- **A new `document` value replaces the editor** and loses undo history. Other inputs apply in
  place. Use `load()` when you want to keep the instance.
- **Undo history survives `mode`, `zoom`, `locale`, `author`, and `fonts` changes.**
- **The engine runs outside the Angular zone**, and every notification re-enters it. The component
  behaves the same in zone-based and zoneless applications; you configure neither.
- **One editor copy.** The engine has module-level state (text shaper, layout caches). Two copies
  in one application do not crash; they silently miss every cache. Keep `@ronn/docx-engine` a
  single install.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `wasmUnavailable`, `expected magic word … found 3c 21 64 6f` | `harfbuzz.wasm` was not served; the dev server answered with `index.html` | Add the `assets` entry, or call `setHarfBuzzWasmUrl` |
| `unexpected byte length 651` in console | Same cause, for font files | Add the fonts `assets` entry to `/assets` |
| Vite/esbuild build emits no wasm | The builder does not rewrite `new URL(..., import.meta.url)` for dependencies | Serve the file from `node_modules/@ronn/docx-engine/dist` and call `setHarfBuzzWasmUrl` |
| Build fails on the initial size budget | The engine adds about 5.8 MB | Raise `budgets`, for example 6 MB warning and 8 MB error |
| `ng new` fails with Angular 22 on Node 22 | The v22 CLI needs Node `^22.22.3`, `^24.15`, or newer | Use Node 24.16 or later |
| Text renders with wrong line breaks | No fonts passed, so the engine used browser fonts | Pass `packagedFonts()` from `@docx-editor.dev/fonts` |

## Known limits (phase 1)

- No toolbar, menus, dialogs, or object panes. Build controls from the methods and `exec`.
- No server-side rendering: the engine is created in `afterNextRender`, so the server renders an
  empty host. Hydration is untested. If you build with SSR, add
  `"externalDependencies": ["@napi-rs/canvas"]` (an optional peer of the engine's `emf-converter`).
- Review features (comments, tracked changes), collaboration, and PDF export come from Pro
  packages that this project does not distribute.
- The engine depends on `@docx-editor.dev/i18n` from npm. A later release removes that link.

## Working in the library repository

```bash
pnpm exec ng build ngx-docx        # the library package
pnpm exec ng build demo            # the demo application
pnpm exec ng test ngx-docx --watch=false           # unit tier, zone-based and zoneless
pnpm exec ng run ngx-docx:test-behavior --watch=false  # behavior tier, real engine
pnpm run lint && pnpm run typecheck && pnpm run format:check
pnpm run api:check                 # public API snapshot
pnpm run notices:check             # third-party notices are current
```
