# Conventions & Patterns

1. [Naming Conventions](#naming-conventions)
2. [Design Patterns](#design-patterns)
3. [Coding Rules (MUST follow)](#coding-rules-must-follow)
4. [Test Conventions](#test-conventions)

---

## Naming Conventions

- **Files:** kebab-case, one concept per file. Long but precise names are normal and expected: `semantic-paint-line-end-whitespace.ts`, `clipboard-html-list-level-rule.ts`.
- **Engine tests:** `src/<lane>/__tests__/<subject>.test.ts`, beside the source. Cross-lane tests live in `src/__tests__/`.
- **Adapter tests:** `*.spec.ts`; behaviour/golden specs in `src/behavior/`.
- **Classes:** PascalCase with a role suffix — `*Component`, `*Port`, `*Resolver`, `*Session`, `*Store`, `*Writer`.
- **Functions:** camelCase with a verb (`createDocxEditor`, `applyInPlaceInputs`, `resolveFont`).
- **Signals:** no `$` suffix; inputs/outputs are plain names (`document`, `ready`). The read-only state signal is `state`, deliberately not `snapshot` (which is a method).
- **Angular selectors:** component `ng-docx-editor`, attribute prefix `ngDocx` (camelCase), element prefixes `ng-docx` and `app` (kebab-case). Enforced by ESLint.
- **Test names:** `should_<behaviour>_when_<condition>` or `should <behaviour>`. Names describe the scenario, never `test1`. Both snake_case and prose forms appear; match the file you are editing.

---

## Design Patterns

| Pattern | Description | Example |
|---------|-------------|---------|
| Lane architecture | Strict dependency direction: DOM-free core → DOM painting. Each lane declares what it must not depend on. | `store` (DOM-free) → `layout` (DOM-free) → `output` (DOM) |
| Ports & adapters | Side effects behind injectable ports, replaced in tests and server hosts. | `ImageDecodePort`, `FontResolver`, `DocumentPort`, `PackagedFileRead` |
| Facade | One root entry (`createDocxEditor`) over deep subpaths. | `@ronn/docx-engine` root vs `/store`, `/layout` |
| Contract-first | Public vocabulary is type-only; implementations depend on the contract. | `contracts/editor.ts` re-exported by the root |
| Trust boundary | All untrusted bytes are parsed and bounded in one lane. | `store/package/*` |
| Vendored + change ledger | Upstream copy with a mechanical rename and an explicit diff. | `CHANGES.md` + `tools/sync-check.mjs` |
| API snapshot | The public surface is frozen and reviewed as a file. | `docs/api/ngx-docx.api.md` |
| Zone bridge | Engine runs outside Angular's zone; notifications re-enter it once. | `zone.runOutsideAngular`, `queueMicrotask(publish)`, `zone.run` |
| Remount vs in-place | Inputs that need a new engine are tracked separately from ones applied live. | `createdFor`, `applied` in `ng-docx-editor.ts` |
| Fixed release group | Both published packages version together. | `.changeset/config.json` `fixed` |

---

## Coding Rules (MUST follow)

These are enforced by tooling, not suggestions:

1. **Adapter runtime dependencies are `tslib` only. The engine is a peer dependency, never a regular dependency.** Everything else is a peer. This guarantees one engine copy, because engine caches are keyed by object identity. `projects/ngx-docx/src/package-dependencies.spec.ts` enforces this.
2. **No Pro-licensed packages** (`@docx-editor.dev/pro`, `/editor-api`, `/docx-to-pdf`, `/telemetry`). Pro capabilities enter only through the `EditorModule` contract, which this repository does not implement.
3. **Max 1,000 lines per file** — both oxlint (`max-lines`) and ESLint. Split by responsibility instead of growing a file.
4. **Engine lint bans:** HTML-from-string sinks (`docx/no-html-sinks`), global `@keyframes` names (`docx/no-global-keyframes`), and array spread into calls in `store`/`layout` (`docx/no-varargs-spread`, prevents attacker-sized stack growth). Labels are banned (`no-labels`) because the published bundle must stay label-free.
5. **`console` is limited to `warn` and `error`.**
6. **Public API changes require a rebuild and `pnpm run api:extract`**; CI runs `api:check` against `docs/api/ngx-docx.api.md`. The adapter is a published package: the snapshot *is* the contract.
7. **A published change needs a changeset.** Both packages are in one fixed group; breaking changes require a major bump.
8. **Format with Prettier** (`pnpm run format:check` gates CI).
9. **Record every engine change in `packages/engine/CHANGES.md`** and run `tools/sync-check.mjs` before taking upstream updates.

---

## Test Conventions

- **Arrange → Act → Assert**, one logical outcome per test.
- No skipped, commented-out, or hidden tests. The engine's 269 known failures are tracked in `CHANGES.md`, deliberately not skipped.
- Test behaviour, not private implementation. Renaming a private method must not break a test.
- Cover boundaries first: empty document, `'blank'`, open failure, destroyed-before-render, missing `matchMedia`, refused command (`ok: false`), and an invalid document.
- Goldens freeze current engine behaviour; they do **not** prove Word would render the same. Regenerate only with `UPDATE_GOLDEN=1` and review the diff.
- Unit tier may set its own change-detection mode with an explicit provider; do not rely on the TestBed default (it differs between Angular 21 and 22).
