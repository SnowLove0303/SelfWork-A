# Change: Docs Milkdown Editor, Full-Width Layout, Zoom & Select-All (`2026-12-18-docs-milkdown-editor-upgrade`)

- **Status**: Gate 2 specification awaiting approval (Gate 1 confirmed with Q1=A, Q2=A, Q3=A, Q4=A, Q5=Yes).
- **Gate 1 Record**: `openspec/raw-requirements/REQ-20261218-docs-milkdown-editor-upgrade.md`.
- **Baseline**: HEAD `c842ef5`.
- **Scope**: Docs module editor, codecs, policies, styles, and Docs E2E/unit verifiers ONLY. Zero changes to Mindmap, Tasks, Launcher, Compare, or SQLite schema.

## Why

1. **Fragmented multi-`contentEditable` editing (`ISSUE-01`)**: SelfWork's current Docs editor isolates every paragraph/list item into separate DOM `contentEditable` islands inside three >85 KB monoliths (`BlockEditor.tsx` 93.8 KB, `BlockItem.tsx` 91.8 KB, `TableBlock.tsx` 86.0 KB). Cross-block selection, copy, undo, paste, and nested lists feel brittle compared to `ai.hujiale.cloud` (which uses open-source **Milkdown / ProseMirror**).
2. **Severe horizontal space waste (`ISSUE-02`)**: `BlockEditor.tsx:1769` hardcodes a left-aligned `max-w-4xl xl:max-w-5xl` container without centering or full-width mode, leaving ~30%–40% dead empty space on the right on 1600–1920px displays.
3. **No document zoom (`ISSUE-03`)**: Users cannot zoom document text/tables/code in or out (`Ctrl+Wheel`, `Ctrl +/-/0`, or UI zoom controls) for high-DPI or varying viewing distances.
4. **Broken `Ctrl+A` select-all (`ISSUE-04`)**: Pressing `Ctrl+A` inside a block only selects that single block; the editor never escalates to full-document selection or supports full-document copy/cut/delete/paste-replace.
5. **Broken ordered-list numbering (`ISSUE-05`)**: Flat block numbering resets to `1.` whenever a nested bullet/paragraph interrupts consecutive `numbered` blocks, and Markdown export hardcodes `1.`.

## What Changes

- **L1 Pluggable Policies (`src/components/docs/editor/docEditorPolicies.ts`)**: Declarative zoom bounds/step/default, width modes (`full` default, `reading` centered), editor surface modes (`markdown` default vs `blocks` fallback for non-Markdown custom blocks), scoped `Ctrl+A` rules, ordered-list continuity rules, and Milkdown slash command catalog.
- **L2 Pure Engines**:
  - `src/utils/docViewportEngine.ts`: pure zoom clamping/stepping/formatting, width mode resolution, and editor-mode resolution against injected L1 policies.
  - `src/utils/docSelectAllEngine.ts`: pure scoped `Ctrl+A` decision state machine (`ignore` / `select_scope` / `select_document`) and clean clipboard Markdown/text serializer.
  - `src/utils/docListNumberingEngine.ts`: pure ordered-list numbering continuity calculator across nested/continuable sub-blocks.
  - `src/utils/docMilkdownCodec.ts`: lossless bidirectional `DocBlock[] <-> Markdown` codec preserving block IDs (for comments, outline, AI citations/bridge), nested ordered/unordered lists, internal page links (`#/page/<id>`), inline formatting, code blocks, tables, todos, and math.
- **L3 Services**:
  - Update `src/services/markdownExport.ts` to use `computeOrderedListNumbers` instead of hardcoded `1.`.
  - Update `src/services/markdownImport.ts` to preserve list indentation/ordered-list number metadata when importing Markdown.
- **L4 UI (Cohesive Modular Architecture, Zero Monolith Stacking)**:
  - Install `@milkdown/kit` and `@milkdown/react` (MIT, ProseMirror-based, React 19 compatible).
  - Add `MilkdownDocSurface.tsx` (ProseMirror unified Markdown editor with top-level `id="block-<id>"` node decoration, scoped `Ctrl+A` keymap, floating selection toolbar with `Ask AI` + comments, `/` slash menu including `/ai`, code block language/copy header, GFM tables, internal `#/page/<id>` links, and external sync for Docs AI / snapshots / templates).
  - Add `useDocEditorViewport.ts` (zoom + width + mode state, `Ctrl+Wheel` and `Ctrl +/-/0` listeners scoped properly in `compact` mode, localStorage persistence).
  - Add `DocEditorControlsBar.tsx` (compact header width/mode toggles + bottom-right zoom pill next to `DocStatsBadge` preserving `verify:geometry` right-gutter margins).
  - Add `useBlockModeSelectAll.ts` (matching `Ctrl+A` / copy / cut / delete / paste-replace in Block Mode for custom-block docs).
  - Add `src/styles/milkdown-editor.css` (theme-semantic Milkdown styling + `--doc-zoom` proportional `em` scaling with zero horizontal overflow and zero Tailwind opacity violations).
  - Wire `BlockEditor.tsx` cleanly to the new viewport/mode/surface modules without adding monolith bloat.
- **Verification**:
  - Add `scripts/test-docs-editor-upgrade.mjs` (registered in `package.json` `test:unit`) with positive, heterogeneous, negative, and schema-swap blind tests for all 4 L2 engines.
  - Add `scripts/verify-docs-editor.mjs` (`verify:docs:editor`) headless Chromium CDP E2E covering Milkdown editing, full-width vs centered layout (zero right dead zone), zoom 70%–200% (`Ctrl+Wheel` / `Ctrl +/-/0` / buttons / reload persistence), `Ctrl+A` select-all (body 1-step, code/table 2-step, copy/cut/delete/undo, input isolation), ordered list continuous numbering, and custom-block fallback mode.
  - Keep `verify:docs`, `verify:docs:ai` (updating selection helper to support ancestor `contenteditable="true"` without weakening any assertion), `verify:geometry`, `pnpm check`, and `pnpm build` green.

## Impact & Preserved Commitments

- **Affected Specs**: New capability delta `specs/docs-editor/spec.md` (no breaking changes to `docs-ai-assistant` or `docs-instant-open-and-progressive-render`).
- **Preserved Commitments**:
  1. Zero changes to SQLite schema or existing `doc_blocks` storage format; existing documents open losslessly.
  2. Documents containing non-Markdown custom blocks (`mindmap`, `columns`, `synced`, `media`, `toggle`, `toc`) automatically open in Block Mode with zero data loss; users may toggle modes freely on Markdown-compatible docs.
  3. Docs AI assistant (`BlockEditorAiBridge`, selection inline review, `/ai` slash generation, `swdoc://` citation highlight, undo/apply proposals), outline ScrollSpy, backlinks, comments, templates, and history snapshots remain fully functional.
  4. Mindmap (including `MindMapDocSynergyPane` compact `BlockEditor`), Tasks, Launcher, and Compare modules remain untouched and regression-free.
  5. All existing toolbar geometry (`verify:geometry` 26/26), Tailwind opacity (`check:opacity`), capability graph (`check:graph`), and Docs switching (`verify:docs`) gates remain green.
