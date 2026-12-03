# External Service Map

1. [Service Overview](#service-overview)
2. [HarfBuzz WASM — text shaping](#harfbuzz-wasm--text-shaping)
3. [Fonts — layout measurement](#fonts--layout-measurement)
4. [i18n — engine strings](#i18n--engine-strings)
5. [pdf-lib — PDF export](#pdf-lib--pdf-export)
6. [yjs — collaboration](#yjs--collaboration)
7. [emf-converter — EMF/WMF rendering](#emf-converter--emfwmf-rendering)
8. [Demo fetch — sample document](#demo-fetch--sample-document)

**There is no HTTP API, authentication provider, database, message queue, or cache server.** The library is client-side; consumers supply document bytes and receive document bytes. There is therefore no `openapi.yaml` in this project. The real public contract is `docs/api/ngx-docx.api.md`.

---

## Service Overview

| Service | Purpose | Config / Entry | Notes |
|---------|---------|----------------|-------|
| `harfbuzz.wasm` | Shape text (measure, line breaks) | Served asset; `setHarfBuzzWasmUrl()` | Required; missing → `wasmUnavailable` |
| `@docx-editor.dev/fonts` | Font files for layout | `fonts` input; assets at `/assets` | Optional but needed for correct line breaks |
| `@docx-editor.dev/i18n` | Engine labels/strings | npm dependency | Temporary; scheduled for removal |
| `pdf-lib` | PDF export | Optional peer | Only for export users |
| `yjs` | Collaboration transport | Optional peer | Engine provides contracts, never a connection |
| `emf-converter` | Render EMF/WMF images | npm dependency | SSR needs optional `@napi-rs/canvas` |
| Demo `fetch('sample.docx')` | Load demo document | `projects/demo/src/app/app.ts` | Demo only; not library code |

---

## HarfBuzz WASM — text shaping

**Called from:** `packages/engine/src/layout/` (the shaper).
**Served from:** `node_modules/@ronn/docx-engine/dist/harfbuzz.wasm` → application root.
**Auth / rate limit:** none.
**Important:** Bundlers that do not emit `new URL(..., import.meta.url)` assets (esbuild, Bun) build clean but 404 at runtime. Call `setHarfBuzzWasmUrl(url)` from `@ronn/docx-engine/layout` before creating the first editor. The tsup build rewrites the glue's URL and removes its module-level `await` so zone.js bundles work.

## Fonts — layout measurement

**Called from:** the adapter's `fonts` input → engine font resolution.
**Served from:** `node_modules/@docx-editor.dev/fonts/assets` → `/assets` (the documented recipe).
**Auth / rate limit:** none.
**Important:** without fonts the engine falls back to browser fonts, and line breaks differ from Word. Pass `packagedFonts()` (or a `FontResolver`) for fidelity. Font failures surface as `fontError`, not a crash.

## i18n — engine strings

**Called from:** engine labels and date input.
**Package:** `@docx-editor.dev/i18n` `^2.41.1`.
**Important:** this is a temporary upstream link, confirmed to be removed in a later release. Do not build new coupling to it.

## pdf-lib — PDF export

**Called from:** `packages/engine/src/export/`.
**Type:** optional peer dependency.
**Important:** absent by default. Consumers that export PDF install it. Do not make it required; the browser editor does not need it.

## yjs — collaboration

**Called from:** `packages/engine/src/collaboration/`.
**Type:** optional peer dependency.
**Important:** the engine exposes provider-neutral contracts and replication helpers; it never opens a connection. The consumer supplies the provider.

## emf-converter — EMF/WMF rendering

**Called from:** engine image/metafile handling.
**Type:** npm dependency (`4.29.0`).
**Important:** it has an optional native peer `@napi-rs/canvas`. For SSR builds, add `"externalDependencies": ["@napi-rs/canvas"]` to the server build.

## Demo fetch — sample document

**Called from:** `projects/demo/src/app/app.ts` (`fetch('sample.docx')`).
**Purpose:** load `projects/demo/public/sample.docx` at startup.
**Important:** demo-only. The library never fetches documents; the host application does.
