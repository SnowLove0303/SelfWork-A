# mindmap-modular-refactor Specification

## Purpose
Decompose the MindMap UI monoliths into cohesive single-responsibility modules (`MindMapOutlineSidebar.tsx`, `useMindMapStructureOps.ts`, and `MindMapNodeCard.tsx`) with zero L2 modifications, zero duplicated SSOT helpers, preserved capability-graph coverage, and 100% functional equivalence.

## Requirements

### Requirement: Cohesive Modular Extraction of MindMap Outline Sidebar, Structure Ops Hook, and Node Card Editor
The MindMap UI layer MUST separate the docked Left Outline Navigation Sidebar (`MindMapOutlineSidebar.tsx`), structural & clipboard mutation hook (`useMindMapStructureOps.ts`), and individual node card & inline editor component (`MindMapNodeCard.tsx`) into focused modules with zero duplicated SSOT helpers, zero regression in DOM test selectors or capability graph coverage, and exact behavioral equivalence.

#### Scenario: Extracted submodules preserve 100% functional, visual, and mechanical-gate parity
- **WHEN** `MindMapOutlineSidebar`, `useMindMapStructureOps`, and `MindMapNodeCard` are wired into `MindMapView` and `MindMapCanvas`
- **THEN** all 28 headless CDP MindMap probes (`verify:mindmap`), 26 multi-viewport geometry probes (`verify:geometry`), `check-capability-graph-coverage.mjs`, `tsc --noEmit`, and all unit suites pass with exit code 0
- **AND** `MindMapView.tsx` and `MindMapCanvas.tsx` shrink substantially without duplicating helpers across extracted files.
