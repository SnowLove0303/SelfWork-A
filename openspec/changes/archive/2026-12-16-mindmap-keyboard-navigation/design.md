# Design: Topology-Aware MindMap Keyboard Navigation & Viewport Follow

## 1. Tri-Partite Separation (Engine / Schema / Fixture) & Class A–D Boundaries

| Artifact / Layer | Role | Class | Mutation Boundary |
| :--- | :--- | :---: | :--- |
| `src/components/mindmap/catalogs.ts` (`MindMapKeyboardNavPolicy`, `DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY`, `MINDMAP_SHORTCUT_GROUPS`) | `[Pluggable Schema]` (L1) | Class B | Externalizes margins, cousin/floating fallback toggles, cone corridor thresholds, and shortcut cheatsheet rows. |
| `src/components/mindmap/keyboardNavEngine.ts` (`resolveMindMapKeyboardNavigation`) | `[Engine Primitives]` (L2) | Class D | Pure deterministic topology + box-separation directional solver. Zero React/DOM/business literals. |
| `src/components/mindmap/canvasViewportMath.ts` (`computePanToRevealRect`) | `[Engine Primitives]` (L2) | Class D | Pure minimal-delta viewport reveal projection feeding `snapViewportOffset`. |
| `src/components/MindMapView.tsx` & `src/components/mindmap/MindMapCanvas.tsx` | `[Interface]` (L4) | N/A | Thin wiring: keyboard events, inline edit commit-and-jump (`Ctrl+Arrow` / `Tab`), control blur, and viewport pan. |
| `scripts/test-mindmap-engines.mjs` & `scripts/verify-mindmap.mjs` | `[Sample Fixtures]` | N/A | Regression suites + Schema-Swap blind tests (`customNavPolicy` with disabled cousin/floating fallback). |

**Schema-Swap Blind Test**: Swapping `DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY` for an orthogonal strict policy (`allowCrossBranchCousinFallback: false, allowFloatingSpatialFallback: false, autoSelectRootWhenEmpty: false`) MUST alter traversal and empty-selection behavior deterministically with `git diff == 0` in `keyboardNavEngine.ts` and `canvasViewportMath.ts`.

---

## 2. Axiom 85 Four-Dimensional Generality Proof (L2 Engine Admissions)

1. **Context Stripping**: All node matching uses abstract graph links (`node.id`, `parentId`, `depth`, `side`, `isFloatingRoot`) and generic 2D box geometry (`x, y, width, height`). Deleting any template, document, or specific MindMap structure leaves the engine 100% intact.
2. **Non-Externalizable Reason**: Parent-child box-separation direction inference, sibling ordering projection, same-depth cousin stepping, `Shift` range construction, and minimal viewport margin clamping are invariant algorithmic primitives that cannot be expressed declaratively in JSON without sacrificing structural guarantees.
3. **Universal Invariants**:
   - Given finite `NodeLayout[]` and a non-empty tree, navigating along the box-separated parent axis (`parent <-> child`) is strictly invertible (`child -> arrow toward parent -> parent`) regardless of vertical span (`|dy|`).
   - Direct sibling ordering along the sibling axis strictly outranks deeper descendant nodes, preventing unintended depth-diving during sibling scans.
   - `computePanToRevealRect` is idempotent (`reveal(reveal(rect))` produces `changed: false`) and never mutates `zoom`.
4. **>= 2 Orthogonal Scenarios**:
   - **Scenario A (Horizontal Logic / Balanced Map — `right`, `left`, `both`)**: Tall `depth=1` subtree (`|dy| > 3 * |dx|`), `→` enters child / `←` always returns to parent, `↓`/`↑` iterates siblings without diving into children, cross-branch cousin steps `1.2 -> 2.1`, leaf `→` stays contained.
   - **Scenario B (Vertical Org Chart — `org-down` / `org-up`) + Floating Topics**: `↓`/`↑` enters child / returns to parent, `→`/`←` traverses horizontal siblings, and unattached floating topics fall back to spatial navigation.

---

## 3. Concrete Walkthrough Examples (Axiom 92)

- **Positive Example (Tall Horizontal Tree — `right` / `both`)**:
  - Input: `软考中项` (`root`) -> `分支主题 1` (5 children making `分支主题 1` `260px` higher than `root`, `dx = 190`). User selects `分支主题 1` and presses `ArrowLeft`.
  - Verdict: `parentLayout` (`软考中项`) satisfies `parent.x + parent.width <= cur.x + 4` (strict left box-separation along pressed `left` axis).
  - Output: Selects `软考中项`, pans only if off-screen. (Previously failed because `260 > 190 * 1.5`).
- **Orthogonal Example (Vertical `org-down` Structure)**:
  - Input: `Root` (`y=0`) -> children `Child A` (`x=-140, y=90`) and `Child B` (`x=140, y=90`). User selects `Child A` and presses `ArrowRight`, then `ArrowUp`.
  - Verdict: Sibling `Child B` shares `parentId = Root` and lies strictly right (`centerX(B) > centerX(A)`). Next, `ArrowUp` sees `Root.y + Root.height <= ChildB.y + 4`.
  - Output: `ArrowRight` selects `Child B`; `ArrowUp` returns cleanly to `Root`.
- **Boundary / Negative Examples**:
  - **Empty Selection (`selectedIds = []`)**: User presses `ArrowRight` with `autoSelectRootWhenEmpty: true` -> selects central `root` (`[rootId]`). With blind-test policy `autoSelectRootWhenEmpty: false` -> returns `null` no-op.
  - **Leaf Node Outward Press (`分支主题 3` has no children)**: User presses `ArrowRight` -> no direct child to the right, no same-row spatial/floating neighbor within tight corridor -> returns `null` (does NOT jump diagonally up to `子分支 2.1`).
  - **Viewport Margin Idempotency**: Node already inside `[48, vpW - 48] x [48, vpH - 48]` -> `computePanToRevealRect` returns `{ changed: false, pan }`.

---

## 4. Atomic Problem Ledger Resolution (`[ISSUE-01]`..`[ISSUE-04]`)

- **`[ISSUE-01]` Empty-selection deadlock**:
  - **Anchor**: `MindMapView.tsx` `navigateToNeighbor` & `handleGlobalKeyDown`.
  - **Fix**: When `selectedId` is null or absent from `layoutResultRef.current`, `resolveMindMapKeyboardNavigation` automatically selects the central root (`depth === 0 && !isFloatingRoot`, fallback `layouts[0]`) and reveals it inside the viewport.
- **`[ISSUE-02]` Fixed-cone navigation breaking parent return, sibling traversal, leaves, and vertical structures**:
  - **Anchor**: `MindMapView.tsx` `navigateToNeighbor` replaced by `keyboardNavEngine.ts`.
  - **Fix**: Priority pipeline per keypress:
    1. **Direct Children** separated in pressed box direction (`gap > -4` on pressed axis; if multiple children overlap box gap, pick closest orthogonal alignment / order).
    2. **Direct Parent** separated in pressed box direction (guaranteed parent return regardless of vertical subtree span).
    3. **Visible Siblings** sharing `parentId` (and matching horizontal/vertical side on `both` split trees) ordered cleanly along the pressed axis.
    4. **Same-Depth Cousin / Visual Row Fallback** (when `allowCrossBranchCousinFallback` is true and no sibling remains) preferring nodes at the same `depth` in the pressed direction before general spatial corridor fallback.
    5. **Tight Corridor Spatial Fallback** (primarily for floating topics or orthogonal neighbors aligned within `crossBranchConeRatio` / `corridorPad`).
- **`[ISSUE-03]` Off-screen selection blind spot & UI control focus trapping**:
  - **Anchor**: `MindMapCanvas.tsx` (`onMouseDown` canvas/node focus cleanup), `MindMapView.tsx` (`isEditableEl` + `computePanToRevealRect`).
  - **Fix**: Exclude `<select>` in `isEditableEl` so native dropdowns keep arrow behavior; blur stale `<button>`/`<select>` focus when clicking canvas or nodes; auto-pan minimal margin via `computePanToRevealRect` after arrow navigation.
- **`[ISSUE-04]` Continuous authoring & multi-select ergonomics**:
  - **Anchor**: `MindMapView.tsx`, `MindMapCanvas.tsx`, `catalogs.ts` (`MINDMAP_SHORTCUT_GROUPS`).
  - **Fix**: Support `Shift + ↑/↓/←/→` contiguous range/additive selection; allow `Ctrl + ↑/↓/←/→` inside inline `<textarea>` to commit active edit and immediately step to the neighbor; handle `Tab` inside inline `<textarea>` to commit and create a child node cleanly instead of tabbing focus out to toolbar buttons; document keyboard navigation shortcuts in `MINDMAP_SHORTCUT_GROUPS`.
