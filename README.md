# NgDocx

**A DOCX editor component for Angular.**

[![CI](https://github.com/longnt115/ng-docx/actions/workflows/ci.yml/badge.svg)](https://github.com/longnt115/ng-docx/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Angular 21 | 22](https://img.shields.io/badge/Angular-21%20%7C%2022-DD0031?logo=angular&logoColor=white)](https://angular.dev)

Open, edit, and save Word documents in the browser. `NgDocx` renders a paginated, editable document surface, keeps a canonical OOXML tree in sync through typed commands, and serializes it back to `.docx`.

> **Phase 1 ships no toolbar.** The component exposes editor state as signals and seven methods, so your application builds its own controls.

## Contents

- [Packages](#packages)
- [Features](#features)
- [Requirements](#requirements)
- [Install](#install)
- [Configure `angular.json`](#configure-angularjson)
- [Quick start](#quick-start)
- [API at a glance](#api-at-a-glance)
- [Repository layout](#repository-layout)
- [Development](#development)
- [Testing](#testing)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License and attribution](#license-and-attribution)
- [Status and known limits](#status-and-known-limits)

## Packages

| Package | Directory | Description |
| --- | --- | --- |
| `@ronn/ngx-docx` | `projects/ngx-docx` | Angular 21/22 adapter: one component with signal inputs/outputs, a zone bridge, and a typed command surface. |
| `@ronn/docx-engine` | `packages/engine` | Framework-neutral engine: OOXML parse/serialize, the canonical document tree, DOM-free layout and pagination, and painting. |

The engine does the document work; the adapter only configures it for Angular. The engine is a **vendored copy** of `@docx-editor.dev/core` 2.41.1 from [eigenpal/docx-editor](https://github.com/eigenpal/docx-editor), renamed to `@ronn/docx-engine`. See [packages/engine/CHANGES.md](packages/engine/CHANGES.md) for the change ledger.

## Features

- **Real Word layout** — DOCX bytes are parsed into a canonical OOXML tree, measured with real fonts through HarfBuzz WASM, paginated, and painted. The painted pages are the editable surface.
- **Lossless preservation** — content the engine does not model is carried through rather than dropped, so an unfamiliar document does not lock editing.
- **Signal-first Angular API** — `input()` / `output()` / `signal()` throughout; works in zone-based and zoneless applications.
- **Typed commands** — `exec()` returns `{ ok: true, changed }` or `{ ok: false, code, reason }` instead of throwing.
- **Atomic edits** — mutations are applied as one transaction; a refused batch leaves the document unchanged.
- **Optional capabilities** — PDF export through `pdf-lib` and collaboration contracts through `yjs` are optional peers; neither is required by the editor.
- **Accessible defaults** — the adapter sets up the engine container, scroll surface, dark-mode class, and zone re-entry.

## Requirements

| Requirement | Version |
| --- | --- |
| Node.js | `^20.16.0 \|\| >=22.3.0` for the engine. Angular 22 tooling needs `^22.22.3`, `^24.15`, or newer; Node 24.16+ is recommended. |
| Angular | 21 or 22. Angular 20 and older are not supported. |
| Package manager | pnpm 11 (the workspace pins `pnpm@11.1.1`). |
| Browser | A modern browser with WebAssembly support. |

## Install

Until the first npm publish, install from tarballs built in this repository:

```bash
pnpm install

# Build the engine first: the adapter and its tests consume dist/
pnpm --dir packages/engine run build
pnpm exec ng build ngx-docx

mkdir -p artifacts
npm pack ./dist/ngx-docx --pack-destination artifacts
npm pack ./packages/engine --pack-destination artifacts

# In your application
pnpm add ../artifacts/ronn-ngx-docx-*.tgz ../artifacts/ronn-docx-engine-*.tgz
```

`@angular/core` and `@ronn/docx-engine` are peer dependencies. Install exactly **one** copy of the engine: it keeps module-level caches keyed by object identity, so two copies do not crash but silently miss every cache.

Once published, the install is:

```bash
pnpm add @ronn/ngx-docx @ronn/docx-engine
```

## Configure `angular.json`

The Angular builder does not emit the engine's WebAssembly file or font files by itself. Add these entries (paths are relative to the workspace root):

```json
{
  "assets": [
    { "glob": "harfbuzz.wasm", "input": "node_modules/@ronn/docx-engine/dist", "output": "" },
    { "glob": "**/*", "input": "node_modules/@docx-editor.dev/fonts/assets", "output": "/assets" }
  ],
  "styles": ["node_modules/@ronn/docx-engine/dist/editor.css"]
}
```

- `harfbuzz.wasm` is required to shape text. If you serve it from another path, call `setHarfBuzzWasmUrl(url)` from `@ronn/docx-engine/layout` before the first editor is created.
- The fonts asset is needed for layout to match Word. Without fonts, the engine falls back to browser fonts and line breaks differ.
- The stylesheet carries the engine styles and the `--doc-*` tokens the component relies on.

## Quick start

```ts
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { NgDocxEditorComponent } from '@ronn/ngx-docx';
import { packagedFonts } from '@docx-editor.dev/fonts';

@Component({
  selector: 'app-document',
  imports: [NgDocxEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ':host { display: block; height: 100vh; }',
  template: `
    @if (bytes(); as document) {
      <ng-docx-editor [document]="document" [fonts]="fonts" />
    } @else {
      <p>Loading…</p>
    }
  `,
})
export class DocumentPage {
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

## API at a glance

**Inputs (signal inputs)**

| Input | Type | Notes |
| --- | --- | --- |
| `document` | `ArrayBuffer \| Uint8Array \| DocumentHandle \| 'blank'` | Required. A new value **replaces** the editor and its undo history. |
| `fonts` | `FontConfiguration \| FontConfigurationFragment \| FontResolver` | Applies in place; keeps edits and history. |
| `author` | `string` | Author of later comments and tracked changes. |
| `mode` | `'edit' \| 'view' \| 'suggesting'` | Applies in place. |
| `zoom` | `number` | Applies in place. |
| `zoomMode` | `ZoomMode \| 'auto'` | Applies in place. |
| `locale` | `string` (BCP 47) | Applies in place. |
| `colorMode` | `'light' \| 'dark' \| 'system'` | Adds the `dark` class; never touches the engine. |

**Outputs:** `ready` (`DocxEditorInstance`), `documentChange` (`DocumentChange`), `fontError` (`EditorFontError`), `loadError` (`DocumentOpenFailure`).

**State:** `state` — a read-only signal of `EditorSnapshot`.

**Methods:** `load()`, `save()`, `getDocumentHandle()`, `getEditor()`, `focus()`, `exec()`, `snapshot()`. Every method is safe before the editor exists: a mutation does nothing, a read returns the empty answer.

The full API, common tasks, and behaviour notes are in [projects/ngx-docx/README.md](projects/ngx-docx/README.md).

## Repository layout

```
packages/engine/        @ronn/docx-engine — vendored, framework-agnostic
  src/store/            canonical OOXML tree, trust boundary, TreeDocOp
  src/layout/           DOM-free measure, wrap, paginate
  src/output/           paint pages and selection into the DOM
  src/editor/           facade, commands, chrome, clipboard
  src/binding/          tree session, search, anchors
  src/automation/       Office.js-shaped object model
  src/export/           headless layout for exporters
  src/collaboration/    provider-neutral collaboration contracts
  src/contracts/        type-only public API
projects/ngx-docx/      @ronn/ngx-docx — Angular adapter
projects/demo/          consumer app and probe surface
docs/api/               api-extractor public API snapshot
docs/onboarding/        architecture, conventions, testing, troubleshooting
scripts/ tools/         build, test, CI, and sync tooling
```

## Development

```bash
pnpm install

# Build order matters: the engine first, then the adapter
pnpm --dir packages/engine run build
pnpm exec ng build ngx-docx

# Run the demo at http://localhost:4200
pnpm exec ng serve demo

# Quality gates
pnpm run lint            # oxlint (engine) + ESLint (Angular projects)
pnpm run typecheck       # tsc over the library
pnpm run format:check    # Prettier
pnpm run api:check       # public API snapshot
pnpm run notices:check   # third-party notices are current

# Release a change
pnpm run changeset
```

## Testing

| Tier | Command | Notes |
| --- | --- | --- |
| Adapter — unit | `pnpm exec ng test ngx-docx --watch=false` | Fake engine; sets its own change-detection mode. |
| Adapter — behaviour | `pnpm exec ng run ngx-docx:test-behavior --watch=false` | Real engine; zoneless only. |
| Engine suite | `node scripts/test/run-parallel.mjs --jobs 3` | Memory-hungry; run alone on an idle machine. |

The behaviour tier compares semantic golden digests. Regenerate with `UPDATE_GOLDEN=1` and review the diff. The engine suite currently has **known failures** caused by upstream fixtures withheld pending a licence review; they are tracked in [packages/engine/CHANGES.md](packages/engine/CHANGES.md) and are deliberately not skipped.

## Documentation

- [Architecture](docs/onboarding/01-architecture.md) — component diagram, data flows, cross-cutting concerns
- [Project structure](docs/onboarding/02-project-structure.md) — where code lives and where new features go
- [Conventions](docs/onboarding/03-conventions.md) — naming, patterns, enforced coding rules
- [Anti-patterns](docs/onboarding/04-anti-patterns.md) — what not to do, by domain
- [Testing guide](docs/onboarding/05-testing-guide.md) — tiers, mock strategy, known issues
- [External services](docs/onboarding/06-external-services.md) — assets, optional peers, no HTTP API
- [Troubleshooting](docs/onboarding/07-troubleshooting.md) — build, runtime, and test failures
- [Public API snapshot](docs/api/ngx-docx.api.md)
- [Engine README](packages/engine/README.md) and [change ledger](packages/engine/CHANGES.md)

## Contributing

1. Read [Conventions](docs/onboarding/03-conventions.md) and [Anti-patterns](docs/onboarding/04-anti-patterns.md) before changing code.
2. **Word behaviour goes in the engine; Angular configuration goes in the adapter.** Keep the adapter thin.
3. The engine is vendored. Record every engine change in `packages/engine/CHANGES.md` and run `node tools/sync-check.mjs` before taking upstream updates.
4. Keep `@ronn/docx-engine` a **peer** dependency. Do not add Pro packages (`@docx-editor.dev/pro`, `/editor-api`, `/docx-to-pdf`, `/telemetry`).
5. Add a changeset for anything published. Both packages are versioned as one fixed group.
6. Run the gates before opening a pull request: `pnpm run lint && pnpm run typecheck && pnpm run format:check && pnpm run api:check`.

## License and attribution

Licensed under the [Apache License 2.0](LICENSE).

The engine is derived from [`@docx-editor.dev/core`](https://www.npmjs.com/package/@docx-editor.dev/core) 2.41.1 by EigenPal. The copied files, the mechanical rename, and every project change are documented in [packages/engine/CHANGES.md](packages/engine/CHANGES.md). Third-party licences are listed in [packages/engine/THIRD_PARTY_NOTICES.md](packages/engine/THIRD_PARTY_NOTICES.md) and [packages/engine/licenses](packages/engine/licenses).

Pro packages (review UI, tracked-change UI, collaboration provider, PDF conversion) are **not** part of this repository.

## Status and known limits

- **Phase 1 — no toolbar.** No menus, dialogs, or object panes. Build controls from `state` and `exec()`.
- **No server-side rendering.** The engine is created in `afterNextRender`; the server renders an empty host, and hydration is untested. For SSR builds, externalize `@napi-rs/canvas`.
- **One engine copy per application.** The peer dependency is load-bearing.
- **Engine suite gate is not honest yet.** `continue-on-error` stays until the known-failure list is empty.
- **Angular 20 and older are unsupported.** Angular no longer fixes those majors.
