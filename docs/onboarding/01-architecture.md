# Architecture Overview

1. [Component Diagram](#component-diagram)
2. [Key Components](#key-components)
3. [Critical Data Flows](#critical-data-flows)
4. [Cross-Cutting Concerns](#cross-cutting-concerns)
5. [Code Intelligence](#code-intelligence)

**Style:** pnpm monorepo with a layered, framework-agnostic library ("lanes") plus a thin Angular adapter.
**Tech stack:** TypeScript · Angular 21/22 (adapter) · Bun (engine tests) · Vitest via Angular builder (adapter tests) · tsup (engine bundle) · ng-packagr (adapter) · pnpm 11.1.1.

The engine (~99% of the code) is **vendored** from `@docx-editor.dev/core` 2.41.1 (upstream `eigenpal/docx-editor`) and renamed to `@ronn/docx-engine`. It is not original project code. The adapter and demo are the project's own.

---

## Component Diagram

```mermaid
flowchart TD
  Demo["Demo app<br/>projects/demo"] --> Adapter["NgDocxEditorComponent<br/>@ronn/ngx-docx"]
  Adapter -->|createDocxEditor| Editor["editor facade<br/>commands · chrome · lifecycle"]
  Editor --> Store["store<br/>canonical OOXML tree · TreeDocOp<br/>trust boundary"]
  Editor --> Layout["layout<br/>DOM-free measure · wrap · paginate"]
  Editor --> Output["output<br/>paint pages + selection"]
  Editor --> Binding["binding<br/>tree session · search · anchors"]
  Editor --> Automation["automation<br/>Office.js-like object model"]
  Editor --> Export["export<br/>headless layout for PDF"]
  Editor --> Collab["collaboration<br/>provider-neutral ops"]
  Store -->|tree| Layout
  Layout -->|layout result| Output
  Contracts["contracts<br/>type-only API"] -.-> Editor
  Adapter -.->|asset| Wasm["harfbuzz.wasm"]
  Adapter -.->|asset| Fonts["@docx-editor.dev/fonts"]
  Store <-->|"DOCX bytes ⇄ ArrayBuffer"| File["load() / save()"]
```

---

## Key Components

| Component | Responsibility | Key Files |
|-----------|---------------|-----------|
| `NgDocxEditorComponent` | Angular 21/22 adapter: signal inputs/outputs, lifecycle, zone bridge. One engine instance per component. | `projects/ngx-docx/src/lib/ng-docx-editor.ts` |
| `editor` lane | Facade `createDocxEditor` / `DocxEditorInstance`, typed commands, chrome registry, clipboard, print/export chrome. | `packages/engine/src/editor/` |
| `store` lane | Trust boundary and the only write path: OPC/OOXML limits, entity-free parsing, canonical ordered tree, `TreeDocumentStore`, atomic `TreeDocOp`. PM-free, DOM-free, Yjs-free, PDF-free. | `packages/engine/src/store/` |
| `layout` lane | DOM-free measurement, line breaking, pagination; HarfBuzz shaping; compatibility rules. | `packages/engine/src/layout/` |
| `output` lane | Paints layouts and selection overlays into the DOM; pages are the editable surface. | `packages/engine/src/output/` |
| `binding` lane | Tree/session binding, text search, paragraph anchors, theme, document outline. | `packages/engine/src/binding/` |
| `automation` lane | Office.js-shaped object model and operation/plan layer for automation hosts. | `packages/engine/src/automation/` |
| `export` lane | Headless layout sessions for exporters (PDF through optional `pdf-lib`), font admission. | `packages/engine/src/export/` |
| `collaboration` lane | Provider-neutral session contracts, replication helpers, primitive journal (optional `yjs`). | `packages/engine/src/collaboration/` |
| `contracts` | Type-only public vocabulary: `EditorCommand`, `EditorSnapshot`, `DocumentSource`, document/interaction/module types. | `packages/engine/src/contracts/` |
| `styles` | The single stylesheet and `--doc-*` tokens. | `packages/engine/src/styles/editor.css` |

---

## Critical Data Flows

The user confirmed open → edit → save is **one pipeline**, sharing a single canonical tree. None of the three stands alone.

1. **Open** — `DocumentSource` (`ArrayBuffer` / `Uint8Array` / `DocumentHandle` / `'blank'`) enters `createDocxEditor`. The `store` lane unzips and parses OOXML inside its trust boundary into a typed-where-needed, generic-elsewhere canonical tree. `layout` measures it with real fonts (HarfBuzz WASM) and paginates. `output` paints pages into the host element, which *is* the editable surface. `ready` fires after the document opens — not when layout is final.
2. **Edit** — Browser input is converted by `editor` into typed commands, then `store` `TreeDocOp`s applied in one transaction. A batch refused halfway leaves the document unchanged. `layout` recomputes the affected region, `output` repaints, and `change` / `documentChange` notify the host. State is read through `snapshot()` (version-cached).
3. **Save** — The tree is serialized back into an OPC package (parts, relationships, content types) and returned as an `ArrayBuffer`. The `export` lane can lay the same tree out headlessly for PDF.

---

## Cross-Cutting Concerns

- **Zone bridge (adapter):** the engine is created in `afterNextRender`, runs outside the Angular zone, and every notification re-enters it. Works the same in zone-based and zoneless apps. Only a new `document` remounts the engine; `fonts`, `author`, `mode`, `zoom`, `zoomMode`, `locale` apply in place and keep undo history.
- **Error handling:** `exec()` returns `{ ok: true, changed }` or `{ ok: false, code, reason }`; open failures surface as `DocumentOpenFailure` on the snapshot and `loadError`. Diagnostics use stable codes and fixed hints, never document content.
- **Security:** `store` is the trust boundary (zip/XML limits, entity-free parsing, OPC name validation, inert executable content). Custom oxlint rules ban HTML-from-string sinks and global `@keyframes`.
- **Assets:** `harfbuzz.wasm` and font files are served as static assets, not imported into the bundle.
- **i18n:** engine depends on `@docx-editor.dev/i18n` from npm; this link is scheduled for removal.
- **Identity caches:** the engine keeps module-level caches keyed by object identity. Exactly one engine copy must exist in an application — hence the peer dependency (see [03-conventions](03-conventions.md)).

---

## Code Intelligence

If `code-review-graph` MCP tools are available, prefer them for symbol-level exploration:

- **`get_architecture_overview_tool`** — high-level module/dependency scan.
- **`get_minimal_context_tool`** — resolve a specific symbol (~100 tokens).
- **`get_impact_radius_tool`** — blast radius before a change.
- **`query_graph_tool`** — callers, callees, imports, inheritance, tests.
- **`semantic_search_nodes_tool`** — find an entity by keyword.
- **`detect_changes_tool`** — risk-scored analysis of recent changes.
- **`get_review_context_tool`** — token-efficient structural review context.
- **`traverse_graph_tool`** — BFS/DFS from a node with a token budget.
- **`get_hub_nodes_tool` / `get_bridge_nodes_tool`** — architectural hotspots and coupling chokepoints.
- **`find_large_functions_tool`** — oversized functions/classes.
- **`refactor_tool`** — rename impact and dead-code detection.

**Caveat:** the graph builder indexes **git-tracked files only**. In this working tree most sources are untracked, so the index is empty until `git add -N .` or a commit. Hooks are installed (`code-review-graph install`) and update the graph after edits.

**Fallback:** if MCP tools are absent, use `Grep` + `Read`.
