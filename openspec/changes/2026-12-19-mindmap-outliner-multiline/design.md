# Design

## Three-way split

| Layer | Content |
|---|---|
| Engine primitives | None new — wrapping/measurement already live in `layout.ts` from the previous change; outliner reuses the same title strings |
| Pluggable schema | None — no new fields; title keeps storing `\n` |
| Fixtures | Existing outlinerOps/treeOps suites must stay green; host first-line derivation covered by a targeted unit case if the helper is extracted |

## Class A–D

- No L2 change. This is a Class C boundary presentation fix (L4): the outliner is an alternate surface for the same node titles, and its single-line control is the dirty boundary.
- Root first-line derivation is an L4 host write-boundary rule (`MindMapView.tsx` `updatedTitle` site), not layout policy.

## Universality proof

1. **Context stripping**: Remove the outliner sample; the rule still says every title editing surface must show the full title and support the same newline gesture.
2. **Non-externalizable**: The row control choice belongs to the outliner component because only it owns row layout and key handling; the host change is one derivation at the document-title site.
3. **Invariant**: A title string means the same thing in canvas and outliner — `\n` segments render as lines in both, and document title is always single-line.
4. **Orthogonal scenarios**: (a) long unbroken title wraps in the row; (b) title with explicit `\n` from the canvas shows all segments; (c) root title with newline keeps document title single-line; (d) short title — unchanged single-line row.

## Examples

- 120-char title in the outliner: textarea wraps at row width, row height grows to fit, list scrolls — nothing clipped horizontally.
- Canvas-created title `第一行\n第二行`: outliner row shows two lines and edits without dropping the break.
- Root edited to `导图名\n副标题`: node title stores both lines; document title becomes `导图名`.
- Anti-example: `Enter` must still create a sibling (not commit a newline); `Shift+Enter` must NOT create a child in the outliner anymore.

## Construction risks flagged for Step 3

- 受控直写语义：`value={node.title}` + `onChange` 即时存。换 `<textarea>` 后须保留该数据流，仅改控件与 `onKeyDown` 中 `Shift+Enter` 分支；不要引入本地草稿态（会与 `pendingFocusId` 聚焦/选中冲突）。
- 行容器 `flex items-center`：多行后改为顶对齐（`items-start`），徽章/按钮与首行对齐；行高由 textarea 内容决定，禁止固定行高。
- `pendingFocusId` 的 `el.focus(); el.select()` 对 textarea 同样有效；`inputRefs` 类型 `HTMLInputElement` 需改为 `HTMLTextAreaElement` 或联合类型。
- IME 组合输入：画布编辑器有 composing 守卫；大纲现无，改造时至少保证 `Enter` 在 composition 中不误触发建行（沿用画布守卫形态）。
- 根首行截取只影响文档标题派生，不改节点标题存量；截取点在 `handleUpdateTitle` 的 `updatedTitle`，不得反写节点。
