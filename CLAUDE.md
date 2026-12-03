<!-- code-review-graph MCP tools -->
## MCP Tools: code-review-graph

**IMPORTANT: This project has a knowledge graph. ALWAYS use the
code-review-graph MCP tools BEFORE using Grep/Glob/Read to explore
the codebase.** The graph is faster, cheaper (fewer tokens), and gives
you structural context (callers, dependents, test coverage) that file
scanning cannot.

### When to use graph tools FIRST

- **Exploring code**: `semantic_search_nodes` or `query_graph` instead of Grep
- **Understanding impact**: `get_impact_radius` instead of manually tracing imports
- **Code review**: `detect_changes` + `get_review_context` instead of reading entire files
- **Finding relationships**: `query_graph` with callers_of/callees_of/imports_of/tests_for
- **Architecture questions**: `get_architecture_overview` + `list_communities`

Fall back to Grep/Glob/Read **only** when the graph doesn't cover what you need.

### Key Tools

| Tool | Use when |
| ------ | ---------- |
| `detect_changes` | Reviewing code changes — gives risk-scored analysis |
| `get_review_context` | Need source snippets for review — token-efficient |
| `get_impact_radius` | Understanding blast radius of a change |
| `get_affected_flows` | Finding which execution paths are impacted |
| `query_graph` | Tracing callers, callees, imports, tests, dependencies |
| `semantic_search_nodes` | Finding functions/classes by name or keyword |
| `get_architecture_overview` | Understanding high-level codebase structure |
| `refactor_tool` | Planning renames, finding dead code |

### Workflow

1. The graph auto-updates on file changes (via hooks).
2. Use `detect_changes` for code review.
3. Use `get_affected_flows` to understand impact.
4. Use `query_graph` pattern="tests_for" to check coverage.

## Onboarding Index

Generated on 2026-12-03. Load on demand — only load what you need for the current task.

- **[01-architecture.md](docs/onboarding/01-architecture.md)** — System layout, component diagram, data flows
  - [1. Component Diagram](docs/onboarding/01-architecture.md#component-diagram)
  - [2. Key Components](docs/onboarding/01-architecture.md#key-components)
  - [3. Critical Data Flows](docs/onboarding/01-architecture.md#critical-data-flows)
  - [4. Cross-Cutting Concerns](docs/onboarding/01-architecture.md#cross-cutting-concerns)
  - [5. Code Intelligence](docs/onboarding/01-architecture.md#code-intelligence)

- **[02-project-structure.md](docs/onboarding/02-project-structure.md)** — Navigate directories, find module/file locations
  - [1. Directory Tree](docs/onboarding/02-project-structure.md#directory-tree)
  - [2. Where New Features Go](docs/onboarding/02-project-structure.md#where-new-features-go)
  - [3. Configuration Files](docs/onboarding/02-project-structure.md#configuration-files)
  - [4. Build Artifacts](docs/onboarding/02-project-structure.md#build-artifacts)

- **[03-conventions.md](docs/onboarding/03-conventions.md)** — Naming, patterns, and coding rules
  - [1. Naming Conventions](docs/onboarding/03-conventions.md#naming-conventions)
  - [2. Design Patterns](docs/onboarding/03-conventions.md#design-patterns)
  - [3. Coding Rules (MUST follow)](docs/onboarding/03-conventions.md#coding-rules-must-follow)
  - [4. Test Conventions](docs/onboarding/03-conventions.md#test-conventions)

- **[04-anti-patterns.md](docs/onboarding/04-anti-patterns.md)** — What NOT to do, organized by domain
  - [1. Upstream Sync](docs/onboarding/04-anti-patterns.md#upstream-sync)
  - [2. Dependencies](docs/onboarding/04-anti-patterns.md#dependencies)
  - [3. Rendering & Security](docs/onboarding/04-anti-patterns.md#rendering--security)
  - [4. Scale & Structure](docs/onboarding/04-anti-patterns.md#scale--structure)
  - [5. Testing & CI](docs/onboarding/04-anti-patterns.md#testing--ci)
  - [6. Common Mistakes](docs/onboarding/04-anti-patterns.md#common-mistakes-for-new-developers)
  - [7. Patterns Being Phased Out](docs/onboarding/04-anti-patterns.md#patterns-being-phased-out)

- **[05-testing-guide.md](docs/onboarding/05-testing-guide.md)** — Test strategy, mock approach, how to run
  - [1. Test Structure](docs/onboarding/05-testing-guide.md#test-structure)
  - [2. When to Write What](docs/onboarding/05-testing-guide.md#when-to-write-what)
  - [3. Mock Strategy](docs/onboarding/05-testing-guide.md#mock-strategy)
  - [4. Running Tests](docs/onboarding/05-testing-guide.md#running-tests)
  - [5. Coverage Expectations](docs/onboarding/05-testing-guide.md#coverage-expectations)
  - [6. Known Issues](docs/onboarding/05-testing-guide.md#known-issues)

- **[06-external-services.md](docs/onboarding/06-external-services.md)** — All external systems: assets, optional peers, no HTTP API
  - [1. Service Overview](docs/onboarding/06-external-services.md#service-overview)
  - [2. HarfBuzz WASM](docs/onboarding/06-external-services.md#harfbuzz-wasm--text-shaping)
  - [3. Fonts](docs/onboarding/06-external-services.md#fonts--layout-measurement)
  - [4. i18n](docs/onboarding/06-external-services.md#i18n--engine-strings)
  - [5. pdf-lib](docs/onboarding/06-external-services.md#pdf-lib--pdf-export)
  - [6. yjs](docs/onboarding/06-external-services.md#yjs--collaboration)
  - [7. emf-converter](docs/onboarding/06-external-services.md#emf-converter--emfwmf-rendering)
  - [8. Demo fetch](docs/onboarding/06-external-services.md#demo-fetch--sample-document)

- **[07-troubleshooting.md](docs/onboarding/07-troubleshooting.md)** — Diagnose common errors and failures
  - [1. Build Errors](docs/onboarding/07-troubleshooting.md#build-errors)
  - [2. Runtime Errors](docs/onboarding/07-troubleshooting.md#runtime-errors)
  - [3. Test Failures](docs/onboarding/07-troubleshooting.md#test-failures)
  - [4. Debug Tips](docs/onboarding/07-troubleshooting.md#debug-tips)
  - [5. FAQ](docs/onboarding/07-troubleshooting.md#faq)

### Code Intelligence

If `code-review-graph` MCP tools are available in context, prefer them for symbol-level exploration:

- **`get_minimal_context_tool`** — Resolve unknown symbols, functions, or classes (~100 tokens).
- **`get_architecture_overview_tool`** — Scan high-level module relationships and entry points.
- **`get_impact_radius_tool`** — Assess blast radius before refactoring or deleting code.
- **`query_graph_tool`** — Trace callers, callees, imports, inheritance, and tests.
- **`semantic_search_nodes_tool`** — Search code entities by name or meaning.
- **`detect_changes_tool`** — Risk-scored impact analysis for changed files.
- **`get_review_context_tool`** — Token-efficient structural summary for reviews.
- **`traverse_graph_tool`** — BFS/DFS traversal from any node with token budget.
- **`get_hub_nodes_tool`** — Find most-connected nodes (architectural hotspots).
- **`get_bridge_nodes_tool`** — Find dependency chokepoints via betweenness centrality.
- **`find_large_functions_tool`** — Detect functions/classes exceeding line thresholds.
- **`refactor_tool`** — Preview rename impact and detect dead code.

**Note:** the graph indexes git-tracked files only. This working tree currently has most sources untracked, so the index is empty until `git add -N .` or a commit.

**Fallback:** If MCP tools are absent, use `Grep` + `Read` as usual.
