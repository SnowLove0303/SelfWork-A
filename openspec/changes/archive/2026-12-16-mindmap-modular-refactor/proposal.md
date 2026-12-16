# Proposal: Modular Decomposition of MindMap Monoliths

## Why
`src/components/MindMapView.tsx` (~235 KB / 6,181 lines) and `src/components/mindmap/MindMapCanvas.tsx` (~186 KB / 4,978 lines) exceed the 50 KB monolith governance threshold in `AGENTS.md`. Extracting cohesive, single-responsibility modules improves maintainability and prevents future ad-hoc stacking while keeping 100% behavioral, DOM, and capability-graph equivalence.

## What Changes
1. **Extract Left Outline Navigation Sidebar (`src/components/mindmap/MindMapOutlineSidebar.tsx`)**:
   - Decouples the docked outline sidebar header controls, sync/independent fold toggles, peer-level tree rows, multi-selection, and drag-and-drop row reparenting from `MindMapView.tsx`.
2. **Extract MindMap Structure & Clipboard Operations Hook (`src/components/mindmap/useMindMapStructureOps.ts`)**:
   - Consolidates node creation (`addChildToNode`, `handleAddChild`, `handleAddSibling`, `handleInsertTopicBefore`, `handleInsertParentTopic`, `handleCreateFloatingTopic`), reordering/duplication (`handleMoveNode`, `handleDuplicateNode`, `handleKeepTextOnly`), cross-tree reparenting (`handleDropNodes`, `handleDropNode`, `handleDetachToFloating`), and subtree clipboard (`nodeClipboard`, `handleCopyNodes`, `handleCutNodes`, `handlePasteNodes`), while preserving top-level handler bindings in `MindMapView.tsx` so `check-capability-graph-coverage.mjs` retains 100% coverage.
3. **Extract Node Card & Precision Inline Editor (`src/components/mindmap/MindMapNodeCard.tsx`)**:
   - Extracts `PRIORITY_COLORS`, `toCssBorderStyle`, `resolveTitleCaretOffsetAtPoint`, `MindMapNodeCardProps`, and `MindMapNodeCard` (`NodeCardItem`) from `MindMapCanvas.tsx`, preserving all `data-*` selectors, SVG shell rendering, KaTeX, badges, and click-isolated precision inline editing.
4. **Pure Equivalence & Zero Regression**:
   - Zero behavior changes, zero removed DOM attributes/selectors, and full validation across `pnpm run check`, `pnpm run build`, `pnpm run verify:mindmap` (28/28), `pnpm run verify:geometry` (26/26), and independent `/ortho-audit`.
