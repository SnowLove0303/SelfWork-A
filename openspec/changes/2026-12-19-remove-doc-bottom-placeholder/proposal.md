# Change: Remove Document Editor Bottom Placeholder

- **Status**: Gate 1 and Gate 2 approved by user; implemented and browser-verified (2026-12-19, `localhost:1420`; see `closure.md`).
- **Gate 1 record**: `openspec/changes/2026-12-19-remove-doc-bottom-placeholder/rtm-gate1.md`.
- **Scope**: [ISSUE-DOC-01] only — remove the bottom "click to add a new paragraph" placeholder button from the document editor. No logic change to paragraph insertion paths.

## Why

The block editor renders a large dashed placeholder button below the last block ("+ 点击此处添加新段落，或按 '/' 唤出快捷菜单..."). It carries no unique capability — appending a paragraph is already available via Enter in the last block, block menus, and the `/` shortcut menu — but it permanently occupies visual space and reads as clutter.

## What Changes

- Delete the placeholder `<button>` (`BlockEditor.tsx` bottom insert area, including its `py-10 mt-6` footprint). The `BacklinksPanel` above it stays.
- Paragraph insertion entry points (`handleInsertBelow` via block editors/menus, slash menu) are untouched.

## Deliberately Deferred

- No change to the empty-document first-line hint ("输入正文，或按 '/' 唤出快捷命令…").
- No new click-to-append surface; the user explicitly chose full removal over a transparent click area.
