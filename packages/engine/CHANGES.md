# Changes from the source commit

Apache License 2.0, section 4(b): this file states the changes made to the copied files.

- **Source:** `@docx-editor.dev/core` 2.41.1, upstream commit `4b8c345b0854c9a65ca7085b11e0fc718bd3a836`, directory `packages/core`.
- **Copy method:** `git archive` of that directory, no history, then line endings normalized (see below).
- **State of this list:** written on 2026-12-01 while ticket "Vendor the engine" was still in progress. Items under "Not done yet" and "Test status" are open work, not decisions.

## Line endings

Upstream blobs use LF (`.prettierrc` has `endOfLine: lf`). The first copy was made on a machine with `core.autocrlf=true`, so `git archive` wrote CRLF into 4092 text files. They were converted back to LF. Binary files were not touched: two test fonts (`DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`) contain `0D 0A` byte pairs that are part of the font. `tools/sync-check.mjs` reads the archive with `-c core.autocrlf=false` so this cannot repeat. Evidence that it mattered: `table-chrome-styles.test.ts` searches the stylesheet for a marker that contains `\n`, and failed on CRLF text.

## The rename (mechanical)

`tools/rename-engine.mjs` replaces the string `@docx-editor.dev/core` with `@ronn/docx-engine` in:

- every `.ts` file under `src/` (1041 files), and
- `package.json`, `tsup.config.ts`, `tsconfig.json`, `tsconfig.api.json`.

It replaces the string wherever it appears, not only in import statements. That also changed text that is data, for example the log prefix `[@ronn/docx-engine]`, the diagnostic that says to serve `@ronn/docx-engine/harfbuzz.wasm`, and the `package` field of the lane table in `src/__tests__/core-lane-graph.ts`. The tests that check these strings were renamed by the same script, so they still agree. The prose in `README.md`, `CHANGELOG.md`, and `docs/` is upstream text and still names the old package.

At the moment of the rename, a byte comparison with the source commit (CRLF copy against CRLF archive) found 3060 files identical, 1045 different by the rename only, and none different in any other way. The script is idempotent. Run it again after each sync check.

References to other upstream packages stay as written (`@docx-editor.dev/i18n`, `@docx-editor.dev/pro` in comments and messages, `https://docx-editor.dev/...` links in documentation comments and diagnostic hints). They are upstream text, not part of the rename. Messages such as "Register reviewModule() from @docx-editor.dev/pro" still point users at a Pro package that this project does not copy.

## Sync check routine

Once per upstream release, the owner or an agent runs, by hand and never in CI:

```
node tools/sync-check.mjs --upstream <path-to-an-upstream-clone> [--commit <sha>] [--check]
```

The script reads the source commit with `git archive` (the clone is never modified) and compares `packages/core/src` with `packages/engine/src`. It reports files identical, files that differ only by the rename, and project changes (edited, removed, or added files). With `--check` it exits 1 when a project change is not named in this file. Then the owner decides which upstream fixes to take. Run `tools/rename-engine.mjs` again after taking upstream files.

Limits of the script, as written:

- It compares `src/` only. The four config files and the build scripts are not compared.
- "Named in this file" means the file's base name appears anywhere in this text. Two files with the same base name in different folders are not told apart.
- It compares against one commit. It does not show what changed upstream since that commit; read the upstream history for that.

## Files removed or edited beyond the rename

Test files that depend on other upstream packages or on upstream documentation:

| File | Change | Why |
| --- | --- | --- |
| `src/editor/__tests__/protected-document-commands.test.ts` | removed | imports `reviewModule` from the Pro-licensed package (`../../../../pro/src/review/review-module.ts`) |
| `src/editor/__tests__/whole-table-selection.test.ts` | removed | same import |
| `src/export/__tests__/export-font-admission-limit.test.ts` | one test removed ("later optional fallback supplies missing glyphs after an execution-limit rejection") | reads a font from `docx-to-pdf/test/fixtures/` (a Pro-licensed package) |
| `src/editor/__tests__/editor-diagnostics.test.ts` | one test removed ("every public code has an anchor in the diagnostics guide") and the now-unused `diagnosticAnchor` import | reads the upstream docs site (`docs/site/content/guides/diagnostics.mdx`) |
| `src/__tests__/part-for-call-sites.test.ts` | scans `engine/src` only; keys renamed `core/src/` to `engine/src/`; two `pro/src/custom-nodes/` entries removed | upstream scanned five packages; four do not exist here |
| `src/styles/__tests__/chrome-layering.test.ts`, `nav-scroll-padding.test.ts`, `table-chrome-styles.test.ts` | stylesheet path `packages/core/src/styles/editor.css` to `packages/engine/src/styles/editor.css` | the folder is named `engine` here |
| `src/styles/__tests__/stylesheet-parses.test.ts` | same path change; the React and Vue stylesheet entries removed | those packages do not exist here |
| `src/store/__tests__/lane-paths.test.ts`, `layout-authority.test.ts`, `package-authority.test.ts`, `prosemirror-isolation.test.ts` | path literals `core/src...` to `engine/src...` | folder name |
| `src/__tests__/core-lane-graph.ts` | `sourceRootOf` returns `engine/...` for a lane in the engine package, and strips the `@ronn/docx-` prefix as well as the upstream scope | folder name and package name |
| `src/__tests__/core-lane-graph.test.ts` | `join(PACKAGES, 'core', ...)` to `join(PACKAGES, 'engine', ...)` | folder name |

## Build and test tooling copied or changed

Copied from upstream `scripts/` and changed as listed:

- `scripts/build-core-declarations.mjs`: points at `packages/engine`; package constant is `@ronn/docx-engine`.
- `scripts/build-core-styles.mjs`: points at `packages/engine`.
- `scripts/core-css-assertions.mjs`: the check for the compiled utility `.docx-editor .flex` is removed. That utility comes from the Tailwind classes of the upstream React, Pro, and Vue adapters. The engine's own code uses no utility class (checked by search), so the stylesheet no longer contains it. The other positive checks stay (the `[contenteditable]` rule, the `.docx-editor` token block, the `--doc-*` tokens).
- `scripts/check-built-siblings.mjs`, `scripts/lib/declaration-files.mjs`: copied unchanged.
- `scripts/test/run-parallel.mjs`: walks `packages/` only (upstream also walked `scripts/`, `docs/`, `examples/`, `benchmarks/`); cache directory renamed.
- `scripts/test/preload-dom.ts`: the Vue runtime block is removed. `scripts/test/output-capture.mjs`, `scripts/test/shard.mjs`: unchanged.
- `bunfig.toml` (repository root): rewritten. Only the `[test]` section for the engine remains. The Vue JSX settings and the `[install]` release-age setting are removed.
- `packages/engine/tailwind.dist.config.cjs`: `content` scans `src/**/*.ts` of the engine instead of the upstream React, Pro, and Vue sources.

## Build changes

- `tsup.config.ts`: new esbuild plugin `harfBuzzTopLevelAwaitRemoval`, registered beside `harfBuzzWasmUrlEscapeHatch` in the ESM build. It rewrites `init(await createHarfBuzz());` in the inlined `harfbuzzjs/dist/index.mjs` into `const __docxHarfBuzzReady = createHarfBuzz().then(init);` and exports that promise. It has the same count guard (exactly one match) and applied guard (exactly one file patched) as the escape hatch. The CJS build keeps `harfbuzzjs` external and is not affected. The new exports `HARFBUZZ_TOP_LEVEL_AWAIT` and `HARFBUZZ_READY_EXPORT` are there for a test to read.
- `src/layout/harfbuzz-shaper.ts`: `initializeHarfBuzz()` awaits `__docxHarfBuzzReady` before it calls `versionString()`. When the module has no such export (source, CJS, tests) the `await` is on `undefined` and changes nothing.
- Why: an Angular application with `zone.js` in its polyfills could not bundle the engine, because the application builder turns off native async/await and esbuild cannot downlevel a module-level `await`. See ticket "Engine top-level await under Zone.js".
- Test guards in `src/__tests__/subpath-tables.test.ts` (2 tests added; the plugin-count assertion now expects 2 ESM plugins and 0 CJS plugins): the installed `harfbuzzjs` entry still contains the statement exactly once, and the built ESM chunk exports `__docxHarfBuzzReady` with no top-level `await` before its `export`. The second test skips with a warning when `dist` is absent.
- Guard: `tools/check-zone-bundle.mjs` bundles the built `dist` with async/await support off and reports any top-level `await`. Before the plugin it found one (`dist-EGIN4WS3.js`). After the plugin it finds none (10 entries, 0 errors). It checks the shape of the output with esbuild; it is not a build with the Angular CLI.
- To re-evaluate after each `harfbuzzjs` bump (the plugin fails the build if the statement changed).

## Packaging

- `package.json`: `version` is `0.1.0` (upstream `2.41.1`), as ticket "Vendored engine rename and upstream sync" decided. `files` now lists `LICENSE`, `NOTICE`, and `CHANGES.md`; without them the published tarball carried neither the notice nor this change statement, which Apache-2.0 section 4 requires.
- `THIRD_PARTY_NOTICES.md` is generated by `tools/generate-third-party-notices.mjs` from `dist/metafile-esm.json`. It lists `harfbuzzjs` (MIT) with its licence text in full. `pnpm run notices:check` fails when the file is stale.
## Temporary link to upstream npm packages

- `@docx-editor.dev/i18n` stays a dependency of the engine at `^2.41.1`. A later effort removes this link.
- `@docx-editor.dev/fonts` is not a dependency. It is a consumer choice (the adapter's `fonts` input).

## Test status

First full run of the engine suite in this repository (2026-12-01, `node scripts/test/run-parallel.mjs --jobs 4`, 2041 files, 49 minutes 46 seconds): **27106 pass, 269 fail, 1 skip, 1 todo; 82 files failed.** That run was made BEFORE the path fixes in the table above.

Second full run (2026-12-02, `--jobs 3`): **did not complete.** It stopped producing output after repeated `low system memory: pausing dispatch`, and the marker file it was going to write at the end was never created. It ran while three other agents were building and testing the Angular projects on the same machine, with about 1 GiB of physical memory free. No number from it is usable.

Three files failed in that second run that had passed in the first. Each was reran ALONE on an idle machine, with the same per-test budget the runner uses (30 s), and each passed:

- `src/layout/__tests__/float-wrap-pass-scaling.test.ts`: 9 pass, 355 s (495 s in run 1).
- `src/layout/__tests__/footnote-warm-equals-fresh.test.ts`: 12 pass, 249 s (322 s in run 1).
- `src/layout/__tests__/table-structure-edit-equivalence.test.ts`: 42 pass, 309 s (404 s in run 1).

So those three were contention, not defects. That is evidence, not proof that the rest of the suite has no new failures: the path fixes have still never been measured in a complete run. The next complete run must be made on an idle machine, alone.

What the failures of the first run were, counted by the error "no such file or directory" (179 + 30 + 11 + 10 + 10 + more, 56 distinct missing targets):

- `e2e/fixtures/*.docx` of upstream: 179 errors. The most requested file is `comprehensive-word-element-test.docx` (about 80 errors).
- `examples/vite/public/*.docx` (`sample.docx`, `textboxes.docx`): 10 errors.
- Paths that still said `packages/core/` (11) and relative paths computed for the upstream folder depth (30): fixed above.
- `packages/i18n`, `packages/fonts`, `packages/react`, `packages/vue`, `scripts/check-lane-boundaries.mjs`, `openspec/`: 10 errors.
- About 42 failure lines were assertion failures (`expect(...)`) that were not traced to a missing file in this analysis.

Decision of the owner (2026-12-01): the failing tests stay failing for now and are listed here. They are not skipped, deleted, or hidden. Fixtures are not copied until a license review. The CI job for the engine therefore cannot require a green suite yet (this changes the acceptance of ticket "Vendor the engine" and the engine job of the CI ticket).

Tests that check the structure of the upstream repository and still fail after the path fixes (they assert things this repository does not have):

- `src/__tests__/core-lane-graph.test.ts` (5 tests): a lane "still in its own package" must resolve, `pdf-lib` must be an optional peer in a lane package, `scripts/check-lane-boundaries.mjs` and a root `check:lane-boundaries` script must exist.
- `src/store/__tests__/lane-paths.test.ts` (1 test): needs `e2e/fixtures`.
- `src/store/__tests__/layout-authority.test.ts` (1) and `package-authority.test.ts` (2): need `packages/react/src`.
- `src/__tests__/subpath-tables.test.ts` (1 test): reports 17 disagreements, all of the form `alias=src\index.ts tsconfig=src/index.ts`. The cause is the Windows path separator (the test compares a path built with `path.resolve` against one written with `/`). It is not caused by the rename and not a defect of the tables. The test is expected to pass on Linux; this was not run there.
- `src/store/__tests__/prosemirror-isolation.test.ts` (1 test): needs built declaration rollups.

## Not done yet

- Tests that read files from other upstream packages and were NOT yet handled (no fixture or font has been copied; the owner stopped the copy of fixtures pending a license review):
  - `src/editor/__tests__/equation-sample-integration.test.ts`, `image-overlay-frame.test.ts`, `image-resize-published-layout.test.ts` read `examples/vite/public/sample.docx`.
  - `src/layout/__tests__/emoji-presentation-fallback.test.ts` and `shaped-measurer.test.ts` read fonts from `packages/fonts/assets/`.
  - `src/editor/__tests__/chrome-controls.test.ts`, `compare-documents-state.test.ts`, and `src/output/__tests__/semantic-paint-drawings.test.ts` read `packages/i18n/en.json` or `packages/i18n/src/disabled-reasons.ts`. The npm package `@docx-editor.dev/i18n` has an `./en` export whose content equals the upstream `en.json` (checked), but whether it exports `DISABLED_REASON_KEYS` was not confirmed.
- `package.json`: `name` is changed, but `version` is still `2.41.1`, and `repository` still points at the upstream repository.
- The top-level-await removal in the inlined `harfbuzzjs` module (ticket "Remove the engine's top-level await") is a separate ticket and is not part of this list yet.
- `THIRD_PARTY_NOTICES.md` is generated by the upstream release workflow and is not present in this copy.
