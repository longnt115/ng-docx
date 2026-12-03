# Testing Guide

1. [Test Structure](#test-structure)
2. [When to Write What](#when-to-write-what)
3. [Mock Strategy](#mock-strategy)
4. [Running Tests](#running-tests)
5. [Coverage Expectations](#coverage-expectations)
6. [Known Issues](#known-issues)

---

## Test Structure

| Tier | Location | Runner | Setup |
|------|----------|--------|-------|
| Engine | `packages/engine/src/**/__tests__/*.test.ts` | Bun via `scripts/test/run-parallel.mjs` | `bunfig.toml`: root `./packages`, happy-dom preloaded |
| Adapter — unit | `projects/ngx-docx/src/**/*.spec.ts` (behaviour excluded) | Vitest via `@angular/build:unit-test` | `src/test-setup.ts` loads `zone.js`; each suite picks its mode |
| Adapter — behaviour | `projects/ngx-docx/src/behavior/**/*.spec.ts` | Same builder, target `test-behavior` | `src/test-setup-behavior.ts` is intentionally **zoneless** |
| Golden | `src/behavior/golden-digest.spec.ts` + `expected/*.json` | Behaviour tier | `UPDATE_GOLDEN=1` rewrites expected files |

**Naming:** `should_<behaviour>_when_<condition>`; describe blocks group by scenario (`creation`, `remount versus apply in place`, `state and notifications`, `ready and loadError`).

**Fixtures:** `sample.docx` (439 KB), `clipboard-rich` (420 KB), `unsupported-canvas`, `unsupported-chart`, `yu-mincho-punctuation`. Large fixtures store a SHA-256 + readable summary; small ones store the full semantic digest.

---

## When to Write What

The user's policy: **test critical paths**; the rest leans on golden/behaviour coverage.

- **Unit test:** adapters, transformations, command dispatch, refused commands, lifecycle guards (destroyed before render, missing `matchMedia`), signal/zone bridging.
- **Behaviour/golden test:** any change to parsing, layout, pagination, or painting that must stay byte/semantically stable. Record the semantic digest, not pixels.
- **Regression test:** every bug fix starts with a failing test that reproduces it.
- **Engine test beside the source:** new store op, layout rule, paint rule, or command. Cross-lane behaviour goes in `src/__tests__/`.
- **Do not** write a test for a one-off script or a throwaway probe.

---

## Mock Strategy

- **Unit tier isolates the subject:** use a fake engine instance (an object emitting `change` / `selectionChange` / `error` and recording calls) and the Angular TestBed DOM. This is the tier for asserting adapter logic without paying for the real engine.
- **Behaviour tier deliberately does not mock:** it opens real DOCX bytes with the real engine and compares semantic digests. That is the point of the tier.
- **Engine tests** preload happy-dom globally (module-scope `document` capture depends on load order) but keep `store`/`layout` tests DOM-free.
- **Never mock** the canonical tree or `TreeDocOp` in tests that claim to verify document behaviour — the transaction semantics are the thing under test.

---

## Running Tests

```bash
# Adapter unit tier (zone-based and zoneless suites)
pnpm exec ng test ngx-docx --watch=false

# Adapter behaviour tier (real engine; must be zoneless)
pnpm exec ng build ngx-docx                 # once, so dist exists
pnpm --dir packages/engine run build        # the real engine must be built
pnpm exec ng run ngx-docx:test-behavior --watch=false

# Regenerate goldens (review the diff)
UPDATE_GOLDEN=1 pnpm exec ng run ngx-docx:test-behavior --watch=false

# Engine suite — run ALONE on an idle machine
node scripts/test/run-parallel.mjs --jobs 3

# Everything CI gates
pnpm run format:check
pnpm run lint          # oxlint (engine) + eslint (projects)
pnpm run typecheck     # tsc over ngx-docx lib config
pnpm run api:check     # requires a built library
pnpm run notices:check # third-party notices current
```

---

## Coverage Expectations

- **No coverage threshold is configured** (no `.nycrc`, no JaCoCo, no Vitest coverage gate).
- Per the user: **critical paths must be covered**; the remainder relies on behaviour and golden tests.
- Priority for new tests: open/save round-trip, command execution and refusal, layout/pagination changes, adapter lifecycle (remount vs in-place), font/wasm failure paths.
- A green engine suite is **not** an honest gate yet (`continue-on-error` in CI); do not treat it as coverage proof.

---

## Known Issues

| Issue | Detail |
|-------|--------|
| 269 known engine failures | Missing upstream fixtures pending licence review. Not skipped; tracked in `CHANGES.md`. |
| Engine suite memory pressure | Needs several GiB per worker; `--jobs 3` and an idle machine. Contention produced three false failures that passed alone. |
| `l.observe is not a function` | Caused by loading `zone.js` in the behaviour tier; keep it zoneless. |
| Windows-only failure | `subpath-tables.test.ts` compares a `path.resolve` path with a `/`-separated one. Expected to pass on Linux (CI). |
| Missing fixtures in specific tests | `equation-sample-integration`, `image-overlay-frame`, `image-resize-published-layout`, emoji/shaped-measurer, chrome-controls, compare-documents-state, semantic-paint-drawings. See `CHANGES.md`, "Not done yet". |
| Golden tests are not Word-equivalence proofs | They freeze the engine's current behaviour only. |
