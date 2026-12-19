# Gate 1 Raw Requirements: Compare Depth & Sibling Folder Navigation (`2026-12-19-compare-depth-sibling-folder-nav`)

## 1. Original User Request (Verbatim)

> 有没有帮我解决：无法快速上下切换父文件夹的痛点，比如1-1 里有很多型号文件夹，文件夹里面有pdf/word，我想能够在末文件夹预览时能够很方便的切换父文件夹
> （附图：`media_1797646821606_70006219.jpg`）
> 或者做那种纵深的，两个按钮（上下）能切换父级文件夹，两个按钮切换同级文件夹（前后），比如，我点上切换到父级文件夹，在点前，就是在父级文件夹中做同级切换，类似于这样的，你懂我意思吗

## 2. Confirmed Interaction Model

- **Vertical Depth Axis (Up `↑` / Down `↓`)**:
  - `↑` (Up to Parent): navigates to `parentDir`, while recording the exited child directory path so drilling back down can restore it or enter the next sibling's first subfolder.
  - `↓` (Down to Child): navigates into a subfolder of `currentDir` — prioritizing the remembered child if it still belongs to `currentDir`, otherwise picking the first sorted subfolder.
- **Horizontal Sibling Axis (Prev `◀` / Next `▶` + Sibling Picker)**:
  - `◀` / `▶`: steps backward/forward among sibling folders under `parentDir` at the current depth (`1/N` index indicator + click-to-jump sibling folder popover).
  - Switching a sibling folder automatically binds and previews the first matching document in that folder (respecting pinned-pane protection and `supported` / active filter).
  - Also accessible cleanly in the pane header when browsing a folder so users can step across sibling folders even when the left explorer sidebar is collapsed.

## 3. 1:1 Requirements Traceability Matrix (RTM)

| Req ID | Requirement | Issue IDs | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| `REQ-CMP-NAV-01` | Vertical depth navigation (`↑` parent / `↓` child with drill-down memory) | `ISSUE-01` | Clicking `↑` enters `parentDir`; clicking `↓` enters the remembered child or first sorted child folder of `currentDir`; disabled cleanly at root or leaf with no subfolders. |
| `REQ-CMP-NAV-02` | Horizontal sibling folder navigation (`◀` prev / `▶` next + index & quick-jump list) with auto-preview | `ISSUE-02` | Clicking `◀` / `▶` switches to the previous/next sibling folder under `parentDir`, updates file list & previews matching document (respecting pane pin), and shows `k/N` sibling position + popover jump list. |
