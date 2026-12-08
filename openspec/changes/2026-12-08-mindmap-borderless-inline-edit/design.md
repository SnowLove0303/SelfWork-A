# Design: Xmind-Grade Borderless Inline Editing

## 1. Tri-Ledger Separation & Class A–D Boundary (Axiom 84)

| Layer | Ledger Role | Scope & Files | Mutation Class |
|---|---|---|---|
| **L1 (Design Tokens / Surface Contract)** | Pluggable UI Surface Class | `src/styles/globals.css` (`.vk-inline-editor`) | Class D (Missing reusable embedded-editor surface primitive) |
| **L2 (Generic Layout Engine)** | Engine Primitive | `src/components/mindmap/layout.ts` (`MindMapDimensionContext.liveTextOverrides`) | Class D (Pure map-driven dimension measurement invariant) |
| **L4 (Presentation & Interaction)** | View & Input Adapters | `MindMapCanvas.tsx`, `MindMapView.tsx`, `MindMapOutlinerView.tsx`, `MindMapSheetTabs.tsx` | Class D (UI wiring + IME/direct-type interaction) |
| **L2 Verification Fixtures** | Sample Fixtures & Probes | `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs` | Automated unit + real-browser regression gates |

## 2. Axiom 85 Four-Part Universality Proof

### A. L1 `.vk-inline-editor` Surface Contract (`globals.css`)
1. **Context Stripping**: Pure CSS class decoupling *embedded container-owned focus* from *standalone control `:focus-visible`*, completely independent of MindMap or any specific node title.
2. **Cannot Be Externalized Further**: CSS specificity of global `input:focus-visible, textarea:focus-visible` in `globals.css` overrides utility `.outline-none`; the contract MUST live in the same L1 stylesheet cascade.
3. **Universal Invariant**: Any element carrying `.vk-inline-editor` renders zero inner outline/border/box-shadow/scrollbar while its parent surface visually indicates focus; all non-inline controls keep full WCAG 2.2 AA `:focus-visible` outlines.
4. **$\ge 2$ Orthogonal Scenarios**: (1) MindMap canvas SVG/HTML node cards, callouts, zones, boundaries, relationship labels; (2) MindMap Outliner rows & bottom Sheet tabs (and future Document/Table inline cells).

### B. L2 `liveTextOverrides` Dimension Measurement (`layout.ts`)
1. **Context Stripping**: Pure `ReadonlyMap<string, string>` keyed by arbitrary `node.id`, with zero knowledge of React, DOM `<textarea>`, or MindMap UI state.
2. **Cannot Be Externalized**: Connector paths, sibling spacing, summary brackets, boundary boxes, and 15 structure layouts are computed mathematically inside `layout.ts` / `structureLayout.ts`; CSS cannot dynamically reflow SVG edges around a live-growing box.
3. **Universal Invariant**: `calculateFullDocumentLayout(doc, { liveTextOverrides: new Map([[id, T]]) })` produces the EXACT same geometry as mutating `node.title = T` and laying out, guaranteeing zero pixel jump upon commit.
4. **$\ge 2$ Orthogonal Scenarios**: (1) Live canvas typing & `Shift+Enter` multiline drafting without polluting Undo stack; (2) Live IME composition preview or real-time Outliner/remote-cursor title preview.

## 3. Atomic Issue-by-Issue Resolution Plan (Problem-Task Gate)

### `[ISSUE-01]` Eliminate Inner Blue Focus Box ("框中框") in Topic Node
- **Input**: User double-clicks「中心主题」or presses `F2`.
- **Decision**: Apply `.vk-inline-editor` to `<textarea>` inside `NodeCardItem`; rely strictly on the node card's own outer ring (`ring-2 ring-brand-primary`) plus subtle outer edit halo (`shadow-[0_0_0_3px_rgba(59,149,235,0.20)]`) to communicate active editing.
- **Output**: Zero nested inner box; computed `outlineStyle === 'none'`, `borderWidth === '0px'`, `backgroundColor === 'rgba(0, 0, 0, 0)'`.
- **Boundary/Counter-Example**: On a `shape: 'none'` or `shape: 'underline'` node, the outer card border is subtle/bottom-only; adding a subtle outer edit halo on the card wrapper keeps editing clearly visible without creating an inner box around the text.

### `[ISSUE-02]` Real-Time Live Card Expansion & IME Safety
- **Input**: User types `"这是一个很长的实时自适应展开测试标题"` or inserts `\n第二行` via `Shift+Enter`.
- **Decision**: `NodeCardItem` notifies `MindMapCanvas` of live draft text (`onLiveDraftChange(node.id, next)`), populating `liveTextOverrides = new Map([[draft.nodeId, draft.text]])` passed into `calculateFullDocumentLayout`. Guard `Enter` against `e.nativeEvent.isComposing || e.keyCode === 229`.
- **Output**: Node card width/height and sibling/child connectors expand smoothly on every keystroke; `<textarea>` never clips or shows scrollbars. Pressing `Escape` clears `liveEditDraft` immediately, snapping card dimensions cleanly back to original title.

### `[ISSUE-03]` Zero-Jump Continuity on Enter/Exit Edit
- **Input**: User double-clicks a numbered/marked node (`1. P0 目标与范围`).
- **Decision**: Remove `&& !isEditing` guards on numbering badge, markers, topic count, icon indicators, and bottom label/task/rollup rows inside `NodeCardItem` (keeping them gently non-interactive during typing), and bind `<textarea style={{ textAlign: resolved.textAlign }}>`.
- **Output**: Text starts at the exact same x/y baseline as static mode; zero horizontal/vertical jump when entering or committing edit.

### `[ISSUE-04]` Unify All Other MindMap Inline Inputs
- **Input**: User focuses Outliner row input (`1.2.1 大纲实时同步改名`), double-clicks a Sheet tab, Callout bubble, Boundary title, Zone title, or Relationship label.
- **Decision**: Apply `.vk-inline-editor` to all 6 secondary inline `<input>` elements and remove duplicate inner borders where the parent pill/header/row already provides visual framing.
- **Output**: Clean single-layer framing across the entire MindMap workspace.

### `[REQ-05 / Decision 1A]` Direct Type-to-Edit on Selected Node
- **Input**: Single node selected in `map` view; user presses printable key `k` (`k.length === 1 && !ctrl && !meta && !alt`, excluding `' '`, `'/'`, `'?'`).
- **Decision**: `MindMapView` sets `editingSeed = { nodeId: selectedId, text: e.key, selectAll: false }` and `editingId = selectedId` (`e.preventDefault()`). `NodeCardItem` initializes `editText` to `editingSeed.text` and places caret at end (rather than selecting all). Pressing `Escape` cancels via `onCancelEdit()` so original `node.title` stays unchanged.
- **Output**:
  - *Positive*: Select `"目标与范围"`, press `"X"`, `"Y"`, `Enter` → title becomes `"XY"`, 1 Undo step restores `"目标与范围"`.
  - *Counter-Example 1*: Select node, press `Space` → toggles collapse/expand (unchanged).
  - *Counter-Example 2*: Select node, press `"X"`, then `Escape` → title stays `"目标与范围"` with 0 Undo entries created.

## 4. Data Flow Diagram

```mermaid
flowchart LR
    Key["User Keystroke / DoubleClick / F2"] -->|"Direct printable key (Decision 1A)"| Seed["MindMapView: editingId + editingSeed"]
    Key -->|"DoubleClick / F2"| Edit["MindMapView: editingId (selectAll)"]
    Seed --> Card["NodeCardItem (.vk-inline-editor textarea)"]
    Edit --> Card
    Card -->|"onChange / IME update"| Draft["MindMapCanvas: liveEditDraft"]
    Draft -->|"liveTextOverrides Map"| Layout["L2 layout.ts: calculateFullDocumentLayout"]
    Layout -->|"Live width/height + smooth connectors"| Card
    Card -->|"Enter (non-IME) / Blur"| Commit["handleUpdateTitle (Single Undo Snapshot)"]
    Card -->|"Escape"| Cancel["Clear liveEditDraft + Restore Original"]
```
