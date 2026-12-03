# Troubleshooting & FAQ

1. [Build Errors](#build-errors)
2. [Runtime Errors](#runtime-errors)
3. [Test Failures](#test-failures)
4. [Debug Tips](#debug-tips)
5. [FAQ](#faq)

---

## Build Errors

| Error | Cause | Fix |
|-------|-------|-----|
| Adapter typecheck/tests cannot resolve `@ronn/docx-engine` | Engine `dist/` missing | `pnpm --dir packages/engine run build` before adapter build/tests |
| Initial bundle budget exceeded (engine ≈ 5.8 MB) | Default Angular budgets | Raise to 6 MB warning / 8 MB error (demo already does) |
| `ng new` fails on Angular 22 with Node 22 | CLI needs Node `^22.22.3`, `^24.15`, or newer | Use Node 24.16+ |
| `api:check` fails after an API change | Snapshot not updated | Build, then `pnpm run api:extract`; review `docs/api/ngx-docx.api.md` |
| `notices:check` fails | Third-party notices stale | `pnpm run notices:generate` |
| oxlint fails on HarfBuzz plugin guards | `harfbuzzjs` glue changed shape | Re-point `tsup.config.ts` plugins; the count guard fails closed |
| Engine build fails on top-level await | Module-level `await` in HarfBuzz glue | The tsup plugin should remove it; run `node tools/check-zone-bundle.mjs` |

---

## Runtime Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `wasmUnavailable`, `expected magic word … found 3c 21 64 6f` | `harfbuzz.wasm` not served; dev server returned `index.html` | Add the asset entry, or call `setHarfBuzzWasmUrl(url)` |
| `unexpected byte length 651` | Font asset missing; HTML served instead of a font | Add the fonts asset entry to `/assets` |
| Text renders with wrong line breaks | No fonts passed | Pass `packagedFonts()` from `@docx-editor.dev/fonts` |
| `TypeError: l.observe is not a function` | `zone.js` loaded in a real-engine (behaviour) context | Keep the behaviour tier zoneless |
| Engine caches silently miss | Two engine copies installed | Keep `@ronn/docx-engine` a single peer install |
| `open.failed` / `loadError` | Invalid or unsupported DOCX | Inspect the `DocumentOpenFailure`; use `tools/inspect-docx.mjs` |
| `exec()` returns `{ ok: false, code: 'notFound' }` | No editor mounted yet | Wait for `ready`, or check `getEditor() !== null` |

---

## Test Failures

| Error | Cause | Fix |
|-------|-------|-----|
| Engine suite hangs / "low system memory: pausing dispatch" | Memory pressure from parallel workers | Run alone, `--jobs 3`, idle machine |
| Three layout tests fail only under load | Contention, not defects (measured) | Re-run each alone with the 30 s budget |
| 269 known engine failures | Missing upstream fixtures (licence review) | Do not skip; see `CHANGES.md` |
| `subpath-tables.test.ts` fails on Windows | Path separator comparison | Expected on Linux/CI only |
| Behaviour tier fails after loading zone.js | Runner wraps jsdom `MutationObserver` | Remove zone.js from `test-setup-behavior.ts` |
| Golden mismatch | Current behaviour differs from the recorded digest | Inspect the semantic diff; regenerate only if the change is intended (`UPDATE_GOLDEN=1`) |
| Adapter tests behave differently across Angular majors | TestBed default change detection differs | Set the provider explicitly in the suite |

---

## Debug Tips

- **WASM path:** call `setHarfBuzzWasmUrl(url)` before the first editor; the engine otherwise derives it from its own module URL.
- **Inspect a DOCX:** `node tools/inspect-docx.mjs <file.docx>` (repository tool).
- **Probe the demo:** `projects/demo` exposes `window.__demo` with `component()`, `counters()`, `replaceDocument()`, `setZoom()`, `setMode()`; `tools/probe-demo.mjs` and `tools/probe-pages.mjs` drive it.
- **Sync drift:** `node tools/sync-check.mjs --upstream <clone> --check` exits 1 on an unnamed project change.
- **Zone bundling:** `node tools/check-zone-bundle.mjs` bundles the built engine with async/await disabled and reports any top-level await.
- **Snapshot vs events:** `change` fires mid-commit, before the layout publish. Read `snapshot()` in a microtask, not synchronously inside the handler (the adapter already does this).
- **Remount vs in-place:** only a new `document` remounts. Use `load()` to swap a document on the same instance and keep undo history.

---

## FAQ

**Q: Why must the engine be built before the adapter?**
A: The behaviour tier and the consumer matrix run the real engine from `dist/`, and the adapter declares it as a workspace peer (`workspace:*`). Build the engine first.

**Q: Can I move the engine to `dependencies` to make install simpler?**
A: No. A regular dependency can be nested twice; engine caches are keyed by object identity, so a second copy silently loses every cache. `package-dependencies.spec.ts` fails the build.

**Q: Why is the engine code not in this project's style?**
A: It is a vendored copy of upstream `@docx-editor.dev/core`, renamed mechanically. Match the upstream file you are editing, and record every change in `CHANGES.md`.

**Q: Where are comments, tracked changes, collaboration, and PDF?**
A: Review features and collaboration come from Pro packages not distributed here. The engine exposes the contracts; PDF can be produced through the optional `pdf-lib` export lane.

**Q: Does the component support SSR?**
A: No. The engine is created in `afterNextRender`, so the server renders an empty host; hydration is untested. If you build with SSR, externalize `@napi-rs/canvas`.

**Q: Why is `state` named `state` and not `snapshot`?**
A: `snapshot(options)` is one of the seven ref methods. The signal is the read model; the method reads synchronously.

**Q: Why did `ready` fire before the page count stopped changing?**
A: `ready` means the document opened, not that layout is final. For a long document, wait for `state().page.total` to stabilize.
