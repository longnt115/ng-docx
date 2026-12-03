# Project Structure

1. [Directory Tree](#directory-tree)
2. [Where New Features Go](#where-new-features-go)
3. [Configuration Files](#configuration-files)
4. [Build Artifacts](#build-artifacts)

---

## Directory Tree

```
ng-docx/
├── packages/engine/                 # @ronn/docx-engine — vendored, framework-agnostic
│   ├── src/
│   │   ├── store/                   # trust boundary, canonical OOXML tree, TreeDocOp
│   │   ├── layout/                  # DOM-free measure/wrap/paginate, HarfBuzz shaping
│   │   ├── editor/                   # facade, commands, chrome, clipboard, print/export
│   │   ├── output/                   # paint pages + selection into the DOM
│   │   ├── binding/                  # tree session, search, anchors, outline
│   │   ├── automation/               # Office.js-shaped object model
│   │   ├── export/                   # headless layout for exporters (PDF)
│   │   ├── collaboration/            # provider-neutral collaboration contracts
│   │   ├── contracts/                # type-only public API
│   │   ├── styles/                   # editor.css + --doc-* tokens
│   │   └── __tests__/                # cross-lane engine tests
│   ├── docs/                         # upstream task recipes (generated; may name Pro)
│   ├── licenses/                     # ECMA-376, HarfBuzz, Material Symbols notices
│   ├── CHANGES.md                    # REQUIRED ledger of changes vs upstream
│   ├── tsup.config.ts                # ESM/CJS bundle + HarfBuzz WASM plugins
│   └── package.json                  # exports map = public subpaths
├── projects/ngx-docx/                # @ronn/ngx-docx — Angular adapter (project-owned)
│   ├── src/lib/ng-docx-editor.ts     # the component (405 lines)
│   ├── src/behavior/                 # behavior tier + golden digests
│   ├── src/public-api.ts             # entire public surface
│   ├── src/test-setup*.ts            # unit (zone.js) / behavior (zoneless)
│   └── ng-package.json
├── projects/demo/                    # consumer app; exposes window.__demo for probes
│   ├── src/app/                      # App, app.config, zone config
│   └── public/sample.docx            # demo fixture fetched at startup
├── docs/
│   ├── api/ngx-docx.api.md           # api-extractor public API snapshot
│   └── onboarding/                   # this guide
├── scripts/                          # engine build, declarations/styles, test runner, oxlint rules
├── tools/                            # sync-check, rename-engine, CI consumer setup, probes, notices
├── .changeset/                       # versioning/release (fixed group)
├── .github/workflows/ci.yml          # checks · tests · engine · consumer-matrix
└── pnpm-workspace.yaml               # packages: packages/*, projects/*
```

Counts (for orientation): engine `src` ≈ 4,055 TS files (≈ 1,928 non-test), adapter 17 files, demo 6 source files.

---

## Where New Features Go

The user's rule:

- **Word behaviour — editing, formatting, layout, fidelity, commands, rendering** → the **engine lane** matching the responsibility (`store` for model/parse/ops, `layout` for measurement/pagination, `output` for painting, `editor` for commands/chrome). Add the test beside the source in `__tests__/`.
- **Angular configuration and usage** — inputs/outputs, lifecycle, zone behaviour, signal state → the **adapter** (`projects/ngx-docx`). Keep it thin; do not reimplement engine behaviour here.
- **Proving a consumer flow** → `projects/demo` first, then move durable behaviour into the library.
- **A capability crossing a framework boundary** → define a contract in `contracts/`, not a framework import in the engine.
- **Never edit a vendored engine file without recording it in `packages/engine/CHANGES.md` and running `tools/sync-check.mjs`.**

---

## Configuration Files

| File | Purpose |
|------|---------|
| `package.json` | Root scripts: build, test, lint, typecheck, api:extract/check, changeset, notices. |
| `pnpm-workspace.yaml` | Workspace members: `packages/*`, `projects/*`. |
| `angular.json` | Projects `ngx-docx` (build/test/test-behavior) and `demo` (build/serve/test); demo assets and budgets. |
| `tsconfig.json` | Strict TS base, path alias `@ronn/ngx-docx → ./dist/ngx-docx`, project references. |
| `projects/ngx-docx/tsconfig.lib*.json` | Library build configs (prod extends lib). |
| `projects/ngx-docx/tsconfig.spec.json` | Vitest globals + Node types for both test tiers. |
| `eslint.config.mjs` | ESLint for `projects/**` only (engine is ignored on purpose). Angular recommended + max-lines 1000. |
| `.oxlintrc.json` | oxlint for `packages/engine` only; custom rules in `scripts/oxlint/docx-rules.mjs`. |
| `.prettierrc` / `.prettierignore` | Formatting (LF, `format:check` in CI). |
| `api-extractor.json` | Public API snapshot → `docs/api/ngx-docx.api.md`. |
| `.changeset/config.json` | Fixed release group for both packages; `access: public`; base branch `main`. |
| `bunfig.toml` | Bun test root `./packages`; happy-dom preloaded before any test module. |
| `packages/engine/tsup.config.ts` | Engine ESM/CJS bundle; rewrites HarfBuzz WASM URL and removes module-level await. |
| `.github/workflows/ci.yml` | Four jobs: checks, tests, engine suite (allowed to fail), consumer matrix (Angular 21/22). |
| `tsconfig.json` build order | Engine must be built before the adapter's behaviour tier and consumer matrix. |

---

## Build Artifacts

| Path | Produced by | Notes |
|------|-------------|-------|
| `dist/ngx-docx/` | `ng build ngx-docx` | Packed into the `@ronn/ngx-docx` tarball. |
| `packages/engine/dist/` | `pnpm --dir packages/engine run build` | ESM/CJS, declarations, `editor.css`, `harfbuzz.wasm`. |
| `out-tsc/`, `.angular/` | Angular builds/tests | Ignored by git. |
| `.code-review-graph/` | `code-review-graph build` | Ignored by git; the knowledge graph. |
