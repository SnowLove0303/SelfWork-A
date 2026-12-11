# Design: Multi-Pane Compare Reader & Folder Explorer

## 1. Architecture Boundaries (Three-Way Separation)
- **L0 Protocol Constants**: `SELECT_EMPTY_SENTINEL` (from `selectValue.ts`), UTF-8/UTF-16LE BOM & OLE2/PKZIP magic validation rules, IEEE line/cell diff tags.
- **L1 Pluggable Schema & Policies**:
  - `src/types/compare.ts`: Typed models for panes, folder queues, unified decoded documents (`ReadableDocumentView`), tabular grids, diff anchors, global search hits, and saved sessions.
  - `src/components/compare/formatRegistry.ts`: Table-driven L1 capability matrix mapping extension -> `{ family, decoderKind, supportsVisual, supportsTextDiff, supportsTabularDiff, filterGroup }` + Explorer filter chips + toolbar layout density tiers.
  - `scripts/toolbar-layout-contract.json`: Registers `module-4` (`navIndex: 4`) in the automated viewport geometry guard.
- **L2 Pure Algorithmic Engines** (Zero React/DOM/Tauri/SQLite imports, verified by deterministic Node unit tests + blind schema-swap tests):
  - `src/utils/folderQueueEngine.ts`: Office temp-file filtering (`~$*` etc.), extension-table filtering, natural filename/mtime/type sorting, queue binding, index clamping, and `< Prev / Next >` wrapping/bounded stepping.
  - `src/utils/compareSessionEngine.ts`: Layout state machine (`2 | 3 | 4` panes, `columns | grid`), Pin-safe target resolution (`resolveTargetPaneIndex`), layout/session normalization, and external file fingerprint change detection.
  - `src/utils/compareDiffEngine.ts`: Block/line Myers Diff (`diff` package wrapper) producing normalized diff hunks, summary counts, and navigation anchors; plus `diffTabularSheetsByKey` for key-column Excel/CSV comparison.
  - `src/utils/compareSearchEngine.ts`: Safe cross-pane query compiler (literal + guarded regex) and coordinate indexer returning per-pane match slices without leaking exceptions on malformed user patterns.
- **L3 ACL & External Bridges**:
  - `src-tauri/src/compare_fs.rs`: Native OS commands (`compare_list_directory`, `compare_read_local_file`, `compare_pick_directory`, `compare_pick_files`, `compare_stat_files`, `compare_convert_doc_to_docx`). Safely rejects nonexistent/inaccessible paths, strips outer quotes, enforces readable file size bounds (64 MB), skips lock files, and detects Word COM / WPS / LibreOffice converters for `.doc -> .docx` with deterministic temp-cache naming and UTF-16LE/ASCII fallback text extraction when no suite exists.
  - `src/services/compareBridge.ts`: Runtime-neutral adapter choosing Tauri IPC when desktop kernel is active, and cleanly supporting browser `File` objects, `webkitdirectory` folder uploads, injected virtual directories (CDP test harness), and SelfWork internal Docs (`docsDb.ts`).
  - `src/services/compareDecoders.ts`: Strategy table dispatching `swdoc | markdown | text | docx | doc | pdf | tabular` via `formatRegistry.ts`.
  - `src/services/compareSyncBridge.ts`: SQLite `app_settings` (`sw_compare_workspace_v1`) persistence + Push-to-Task / Push-to-Doc actions.
- **L4 Presentation UI**:
  - `src/components/CompareView.tsx` & `src/components/compare/*` built strictly with design system CSS tokens, Radix `Dialog`/`Select`/`Popover`/`Button`, `PanelResizeHandle`, and `XuanshuCompareIcon`.

## 2. Axiom 85 Four-Dimensional Universality Justification
1. **Context Stripping**: Folder queues (`folderQueueEngine`), N-pane pin-protected slot routing (`compareSessionEngine`), text/tabular diff (`compareDiffEngine`), and cross-pane search (`compareSearchEngine`) contain zero hardcoded format branches, folder paths, or business domain terms (`docx`/`pdf`/`xlsx` semantics live purely in L1 `formatRegistry.ts` and L3 decoders).
2. **Non-Externalizable Core**: Monotonic clamped queue stepping, pin-lock slot routing invariants, Myers diff hunk anchor alignment, key-column hash-join row classification, and malformed-regex safety cannot be expressed in static CSS/JSON schemas without losing deterministic correctness.
3. **Universal Invariants**:
   - Stepping a queue of length $N > 0$ never produces out-of-range index; an empty queue ($N = 0$) always keeps `currentIndex = -1`.
   - `resolveTargetPaneIndex` never overwrites a pinned pane unless the user explicitly targets that specific pinned pane ID directly; auto/next-available routing selects an unlocked slot or surfaces `pinned_all`.
   - `diffTabularSheetsByKey` classifies every distinct key from Left and Right into disjoint `added ⊔ removed ⊔ modified ⊔ unchanged`.
   - Cross-pane regex search rejects malformed regexes without crashing UI.
4. **Orthogonal Scenario Verification ($\ge 2$ scenarios + Schema-Swap Blind Test)**:
   - Tested across: (a) homogeneous contract `.docx` diff, (b) 3-pane heterogeneous `.pdf` + `.xlsx` + `.md` search, (c) folder-bound 3-file queue stepping with auto-re-diff, (d) key-column Excel diff with reordered rows, (e) blind custom L1 extension-policy swap test (`yaml`/`log`) verifying zero engine modifications.

## 3. Dual Checklists
### Planned Changes
- **Rust Backend (`L3`)**: `src-tauri/src/compare_fs.rs`, `src-tauri/src/lib.rs` (module + handler registration).
- **L1 Schemas & Registry**: `package.json`, `pnpm-lock.yaml`, `scripts/toolbar-layout-contract.json`, `src/types/workbench.ts`, `src/types/compare.ts`, `src/components/compare/formatRegistry.ts`, `src/services/db.ts` (cache key whitelist).
- **L2 Pure Engines**: `src/utils/folderQueueEngine.ts`, `src/utils/compareSessionEngine.ts`, `src/utils/compareDiffEngine.ts`, `src/utils/compareSearchEngine.ts`.
- **L3 Services & Decoders**: `src/services/compareBridge.ts`, `src/services/compareDecoders.ts`, `src/services/compareSyncBridge.ts`.
- **L4 UI Components**: `src/components/ui/XuanshuIcons.tsx`, `src/components/Sidebar.tsx`, `src/components/SlotContainer.tsx`, `src/components/CompareView.tsx`, `src/components/compare/{CompareExplorerSidebar,CompareToolbar,ComparePane,CompareDocumentBody,CompareDiffView,CompareTabularView,ComparePdfView,CompareInternalDocModal,CompareSessionPopover}.tsx`, lightweight synergy buttons in `DocsView.tsx` / optional cross-module event listener.
- **Verification Gates**: `scripts/test-compare-engines.mjs`, `scripts/verify-compare.mjs`, updated `package.json` (`test:unit`, `verify:compare`).

### Preservation Commitments
- Zero modifications to existing `launcher/`, `tasks/`, `mindmap/` internal engines or persisted user databases (`selfwork.db`).
- Zero native `<select>` or arbitrary non-token Tailwind `px`/`#hex` drift across all new `compare/` UI files (`check-ui-slop.mjs` = 0 violations).
- Existing `verify:geometry`, `verify:memo`, `verify:mindmap`, and `verify-dual-theme-and-primitives.mjs` remain 100% green.
