# Closure Report: Docs Format Toolbar & AI Write-Document Fix (`2026-12-19-docs-toolbar-and-ai-write-fix`)

- **Baseline HEAD**: `b0ecff7`
- **Status**: Completed & Verified (`APPROVAL: APPROVED` via independent `/ortho-audit`)

## 问题清单逐项审计对照确认表

| Issue ID | 问题描述 | 根因与修复落点 | 验证结果 (`[Measured]`) |
| --- | --- | --- | --- |
| `[ISSUE-01]` | 排版工具栏默认隐藏且顶部入口仅为无文字小图标，用户进入文档后直观感受“没有工具栏” | L1 [docEditorPolicies.ts](file:///F:/App%20Location/SelfWork/src/components/docs/editor/docEditorPolicies.ts) 将 `DOC_FORMAT_TOOLBAR_POLICY.defaultOpen` 调整为 `true`（保留 `localStorage` 记忆用户手动收起偏好）；L4 [DocEditorControlsBar.tsx](file:///F:/App%20Location/SelfWork/src/components/docs/editor/DocEditorControlsBar.tsx) 为 `doc-format-toolbar-toggle` 增加 `工具栏` 文字标签（`compact` 模式仅保留图标）。 | `pnpm run verify:geometry` 26/26 视口探针 PASS；`scripts/verify-docs-editor.mjs` 已同步更新默认展开契约断言。 |
| `[ISSUE-02]` | AI 助手在空白文档写长文档时调用 `propose_doc_edits` 返回 `操作参数无效`（`OPERATION_INVALID`），无法产出提案卡片 | L1 [docsAiPolicies.ts](file:///F:/App%20Location/SelfWork/src/components/docs/ai/docsAiPolicies.ts) 扩展 `type -> blockType`、`add_blocks`/`append`/`insert_markdown` -> `insert_blocks`、`text -> markdown` 别名并新增 `DOCS_AI_BLOCK_TYPE_ALIASES`；L3 ACL [docsAiEditProposal.ts](file:///F:/App%20Location/SelfWork/src/services/docsAiEditProposal.ts) 兼容顶层 `markdown`/`blocks` 自动包裹为 `insert_blocks` 及 `blocks[]` 字段归一化，保持 L2 `docEditEngine.ts` 零修改。 | `node scripts/test-docs-ai-harness.mjs` 38/38 PASS（含顶层 `markdown`、`type/text` 别名正例及非法 `unknown_widget` 严格拒收反例）；`pnpm run verify:docs:ai` Exit 0。 |

## 全量验证记录 (`[Measured]`)
- `pnpm check`：Exit 0
- `pnpm build`：Exit 0
- `pnpm run verify:docs:ai`：Exit 0
- `pnpm run verify:geometry`：Exit 0（26/26 probes, 0 overflow）
- 独立 `/ortho-audit`：`APPROVAL: APPROVED`
