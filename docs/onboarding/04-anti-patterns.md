# Anti-Patterns & Common Mistakes

1. [Upstream Sync](#upstream-sync)
2. [Dependencies](#dependencies)
3. [Rendering & Security](#rendering--security)
4. [Scale & Structure](#scale--structure)
5. [Testing & CI](#testing--ci)
6. [Common Mistakes for New Developers](#common-mistakes-for-new-developers)
7. [Patterns Being Phased Out](#patterns-being-phased-out)

Only patterns observed in this codebase. Each rule has a concrete reason — learn the reason, not just the rule.

---

## Upstream Sync

| ❌ Don't | ✅ Do Instead | Why |
|----------|--------------|-----|
| Edit a vendored engine file casually | Change it, then record the file and reason in `packages/engine/CHANGES.md` | Apache-2.0 §4(b) requires stating changes; the ledger is also the sync contract |
| Take upstream fixes without checking drift | Run `node tools/sync-check.mjs --upstream <clone> [--commit <sha>]` | Shows identical / rename-only / project-modified files; `--check` fails on unnamed changes |
| Re-run the rename by hand | Run `tools/rename-engine.mjs` (idempotent) | It replaced `@docx-editor.dev/core` in 1,045 files; a partial rename breaks imports and diagnostics |
| Delete the Pro/Vue/React references scattered in upstream prose | Leave upstream text alone unless the task is explicitly to clean it | Those strings are data/documentation, and the rename script intentionally did not touch them |

---

## Dependencies

| ❌ Don't | ✅ Do Instead | Why |
|----------|--------------|-----|
| Declare `@ronn/docx-engine` as `dependencies` | Keep it a **peer** dependency (`devDependencies: workspace:*` for local build) | A regular dependency lets the manager nest a second copy; identity-keyed caches then silently miss |
| Mark the engine peer optional | Keep it required | The adapter cannot render without it; optional means "install nothing, stay silent" |
| Add a Pro package | Implement/receive the capability through `EditorModule` | Pro packages are not distributed here; `package-dependencies.spec.ts` fails the build |
| Add runtime dependencies to the adapter | Peer they belong to (Angular) or drop the idea | Runtime deps must stay exactly `['tslib']` |
| Import engine internals from a new subpath | Use the documented `exports` map | `package.json` exports are the API; direct `src/...` imports break consumers |

---

## Rendering & Security

| ❌ Don't | ✅ Do Instead | Why |
|----------|--------------|-----|
| Build DOM from strings (`innerHTML`, `insertAdjacentHTML`) | Create nodes explicitly | File-derived strings are untrusted; `docx/no-html-sinks` enforces this |
| Use global `@keyframes` names | Scope them | Global names collide with host applications; `docx/no-global-keyframes` enforces this |
| Spread a document-controlled array into a call in `store`/`layout` | Pass a bounded collection/iterator | Argument stack grows with attacker-sized input; `docx/no-varargs-spread` enforces this |
| Parse XML outside `store` | Go through the store's package/trust boundary | Limits, entity-free parsing, and OPC validation live there; downstream assumes sanitized input |
| Trust a `DocumentHandle` from another engine copy | Keep one engine instance per application | Handles and caches are identity-keyed |

---

## Scale & Structure

| ❌ Don't | ✅ Do Instead | Why |
|----------|--------------|-----|
| Let a file pass 1,000 lines | Split by responsibility and name the file for the concept | `max-lines` is an error in both linters |
| Put framework code in the engine | Define a contract, implement the adapter | The engine must stay framework-agnostic |
| Ignore the lane dependency direction | Keep `store`/`layout` DOM-free, PM-free, Yjs-free, PDF-free | `docs/architecture` lane rules and tests enforce authority |
| Use `label` in engine code | Refactor to a helper/early return | Minified labels can collide with imported bindings; `no-labels` is an error |
| Log with `console.log` | `console.warn` / `console.error`, or a diagnostic code | Lint limits console to warn/error; diagnostics must not leak content |

---

## Testing & CI

| ❌ Don't | ✅ Do Instead | Why |
|----------|--------------|-----|
| Load `zone.js` in the behaviour tier | Keep it zoneless | jsdom's `MutationObserver` loses `observe` under zone.js → engine throws `TypeError: l.observe is not a function` |
| Skip, delete, or hide a failing engine test | Leave it failing and track it in `CHANGES.md` | 269 failures are known fixture/licence work, not permission to hide defects |
| Run the engine suite beside other heavy work | Run alone on an idle machine, `--jobs 3` | It needs several GiB per worker; contention caused three false failures (each passed alone) |
| Regenerate goldens casually | Use `UPDATE_GOLDEN=1` and review the semantic diff | A golden frozen from current code proves only current behaviour |
| Assume the TestBed default change-detection mode | Set `provideZoneChangeDetection` or stay zoneless explicitly | The default differs between Angular 21 and 22 |
| Rely on passing on Windows for `subpath-tables` | Trust CI (Linux) | One test compares path separators and is expected to fail on Windows |

---

## Common Mistakes for New Developers

The user named all four as mistakes to minimize:

1. **Editing the engine like internal code** — no `CHANGES.md` entry, no `sync-check`. This is the fastest way to lose the ability to take upstream fixes.
2. **Using the wrong dependency shape** — adding a Pro package, or moving the engine from a peer to a regular dependency. Both produce silent, hard-to-diagnose breakage.
3. **Forgetting build/serve prerequisites** — building the adapter before the engine, or not serving `harfbuzz.wasm` and font assets. Symptoms are `wasmUnavailable` or wrong line breaks, not an obvious missing file.
4. **Crossing a lint gate** — a >1,000-line file, an HTML-from-string sink, or array spread in `store`/`layout`. These gates exist for rendering safety and bounded input, not style policing.

---

## Patterns Being Phased Out

| Legacy Pattern | Modern Replacement | Status |
|---------------|-------------------|--------|
| `@docx-editor.dev/i18n` npm dependency | To be removed in a later release | Confirmed by the user; still required today |
| Upstream React/Vue/Pro prose, imports, and links in vendored files | Project-owned documentation and contracts | Clean up gradually; do not let it mislead newcomers |
| Upstream-only tests that read React/Vue/Pro/e2e fixtures | Tests owned by this repository, with licensed fixtures | Currently failing or removed; see `CHANGES.md` |
| Module-level `await` in the bundled HarfBuzz glue | `__docxHarfBuzzReady` promise export | Already replaced by a tsup plugin; guarded by tests |
