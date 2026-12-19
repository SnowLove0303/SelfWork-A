/**
 * L1 Declarative Policies for Docs AI Harness (Zero React/DOM/IO dependencies).
 * Context budget, retry/backoff, argument repair aliases, error actions, tool metadata,
 * skill templates, model hints, citation protocol, inline review presets and retrieval policy.
 */
import type {
  AiUsage,
  DocsAiRisk,
  DocsAiSelectionContext,
} from '../../../types/docsAi.ts';
import type { DocsAiContextPolicy } from '../../../utils/docsAiContextEngine.ts';
import type { ArgsNormalizeConfig } from '../../../utils/docsAiArgsEngine.ts';
import type { CitationProtocol } from '../../../utils/docsAiCitationEngine.ts';
import type { AgentRetryPolicy } from '../../../utils/docsAiAgentEngine.ts';
import type { RetrievalPolicy } from '../../../utils/docRetrievalEngine.ts';

export const DOCS_AI_POLICY_VERSION = 2;

// ==================== Context / Compaction Policy ====================

export const DOCS_AI_CONTEXT_POLICY: DocsAiContextPolicy = {
  budgetTokens: 48000,
  charsPerToken: 2,
  pruneTriggerRatio: 0.65,
  compactTriggerRatio: 0.82,
  maxToolResultChars: 12000,
  keepRecentToolResults: 4,
  maxSummaryChars: 1800,
  keepRecentMessages: 6,
  overflowPatterns: [
    'context_length_exceeded',
    'context length exceeded',
    'maximum context length',
    'context window',
    'too many tokens',
    'prompt is too long',
    'input is too long',
    '上下文长度',
    '超出上下文',
  ],
};

export const DOCS_AI_SMALL_DOC_AUTO_CONTEXT = {
  maxBlocks: 12,
  maxChars: 1800,
} as const;

export const DOCS_AI_RUNTIME_DIGEST_POLICY = {
  headingTypes: ['h1', 'h2', 'h3'],
  maxOutlineEntries: 12,
  outlineSnippetChars: 40,
  maxPreviewLines: 8,
  previewTotalChars: 600,
  previewSnippetChars: 90,
} as const;

export const DOCS_AI_RUNTIME_PERSIST_POLICY = {
  maxProposals: 120,
  maxRuntimeStates: 20,
  maxLlmHistoryMessages: 160,
  maxContextSummaryChars: 4000,
  maxCitationsPerMessage: 12,
  maxStepsPerMessage: 24,
  maxChoicesPerMessage: 12,
  maxDesktopPayloadChars: 2_000_000,
} as const;

// ==================== Agent Retry / Overflow Policy ====================

export const DOCS_AI_AGENT_RETRY_POLICY: AgentRetryPolicy = {
  maxAttempts: 3,
  baseDelayMs: 500,
  maxDelayMs: 4000,
  retryableCodes: ['rate_limited', 'timeout', 'network_error', 'provider_error'],
  maxOverflowRecoveries: 1,
};

// ==================== Generic Tool Argument Repair Config ====================

export const DOCS_AI_ARG_ALIASES: Record<string, string> = {
  page_id: 'pageId',
  page: 'pageId',
  doc_id: 'pageId',
  document_id: 'pageId',
  block_id: 'blockId',
  block_ids: 'blockIds',
  title_hint: 'titleHint',
  content_hint: 'contentHint',
  recent_within_days: 'recentWithinDays',
  max_chars: 'maxChars',
  selected_text: 'selectedText',
  selection: 'selectedText',
  heading_path: 'headingPath',
  list_index: 'listIndex',
  table_index: 'tableIndex',
  row_index: 'rowIndex',
  col_index: 'colIndex',
  col_name: 'colName',
  cell_text: 'cellText',
  case_sensitive: 'caseSensitive',
  around_block_id: 'aroundBlockId',
  radius: 'radius',
  block_type: 'blockType',
  type: 'blockType',
  block_types: 'blockTypes',
  after_block_id: 'afterBlockId',
  before_block_id: 'beforeBlockId',
  replace_block_id: 'replaceBlockId',
  target_page_id: 'targetPageId',
  template_id: 'templateId',
  partition_id: 'partitionId',
  default_value: 'defaultValue',
  has_header_row: 'hasHeaderRow',
  file_name: 'fileName',
  max_preview_chars: 'maxPreviewChars',
};

export const DOCS_AI_ARG_PER_TOOL_ALIASES: Record<string, Record<string, string>> = {
  search_documents: {
    keyword: 'query',
    keywords: 'query',
    q: 'query',
  },
  propose_doc_edits: {
    ops: 'operations',
    edits: 'operations',
  },
  propose_create_document: {
    doc_title: 'title',
    name: 'title',
    body: 'markdown',
  },
};

export const DOCS_AI_OP_ALIASES: Record<string, string> = {
  delete: 'delete_blocks',
  replace: 'replace_text',
  insert: 'insert_blocks',
  add_block: 'insert_blocks',
  add_blocks: 'insert_blocks',
  append: 'insert_blocks',
  append_blocks: 'insert_blocks',
  insert_markdown: 'insert_blocks',
  write_blocks: 'insert_blocks',
  update_cells: 'update_table_cells',
  update_table: 'update_table_cells',
  comment: 'add_comment',
  checkbox: 'set_todo_checked',
  todo: 'set_todo_checked',
  page_link: 'insert_page_link',
  template: 'insert_template',
};

export const DOCS_AI_NUMERIC_ARGS: readonly string[] = [
  'index',
  'row',
  'col',
  'rowIndex',
  'colIndex',
  'listIndex',
  'tableIndex',
  'occurrence',
  'recentWithinDays',
  'limit',
  'maxChars',
  'radius',
];

export const DOCS_AI_BOOLEAN_ARGS: readonly string[] = [
  'all',
  'checked',
  'caseSensitive',
  'hasHeaderRow',
  'case_sensitive',
];

export const DOCS_AI_ARRAY_ARGS: readonly string[] = [
  'tags',
  'blockIds',
  'updates',
  'cells',
  'header',
  'rows',
  'headingPath',
  'operations',
  'blocks',
];

export const DOCS_AI_ARG_NORMALIZE_CONFIG: ArgsNormalizeConfig = {
  aliases: DOCS_AI_ARG_ALIASES,
  perToolAliases: DOCS_AI_ARG_PER_TOOL_ALIASES,
  opAliases: DOCS_AI_OP_ALIASES,
  opField: 'op',
  conditionalAliases: [
    {
      whenField: 'op',
      whenValues: ['insert_blocks'],
      aliases: { content: 'markdown', text: 'markdown' },
      onlyWhenFieldsAbsent: ['markdown', 'blocks'],
    },
    {
      whenField: 'op',
      whenValues: ['add_comment'],
      aliases: { text: 'content' },
      onlyWhenFieldsAbsent: ['content'],
    },
  ],
  numericFields: DOCS_AI_NUMERIC_ARGS,
  booleanFields: DOCS_AI_BOOLEAN_ARGS,
  arrayFields: DOCS_AI_ARRAY_ARGS,
  singleObjectArrayFields: ['operations'],
  jsonStringArrayFields: ['operations', 'blockIds', 'tags'],
  blockArrayFields: ['blocks'],
  blockShape: { typeKey: 'blockType', contentKey: 'content', defaultType: 'p' },
  maxDepth: 12,
  errorCode: 'TOOL_ARGUMENT_INVALID',
};

export const DOCS_AI_BLOCK_TYPE_ALIASES: Record<string, string> = {
  paragraph: 'p',
  text: 'p',
  heading: 'h2',
  heading1: 'h1',
  heading_1: 'h1',
  heading2: 'h2',
  heading_2: 'h2',
  heading3: 'h3',
  heading_3: 'h3',
  bullet_list: 'bullet',
  bulleted_list: 'bullet',
  ul: 'bullet',
  ordered_list: 'numbered',
  numbered_list: 'numbered',
  ol: 'numbered',
  to_do: 'todo',
  task: 'todo',
  checkbox: 'todo',
  code_block: 'code',
  blockquote: 'quote',
  hr: 'divider',
  horizontal_rule: 'divider',
  latex: 'math',
  formula: 'math',
};

// ==================== Tool Metadata ====================

export interface DocsAiToolMeta {
  readonly name: string;
  readonly tier: 'read' | 'propose';
  readonly label: string;
  readonly risk?: DocsAiRisk;
}

export const DOCS_AI_TOOL_META: Record<string, DocsAiToolMeta> = {
  search_documents: { name: 'search_documents', tier: 'read', label: '搜索文档' },
  read_document: { name: 'read_document', tier: 'read', label: '读取文档' },
  find_content: { name: 'find_content', tier: 'read', label: '定位内容' },
  read_blocks: { name: 'read_blocks', tier: 'read', label: '读取块' },
  propose_doc_edits: { name: 'propose_doc_edits', tier: 'propose', label: '生成编辑提案' },
  propose_create_document: { name: 'propose_create_document', tier: 'propose', label: '生成新建提案' },
  query_database: { name: 'query_database', tier: 'read', label: '读取多维表' },
};

// ==================== Error Action Hints ====================

export type DocsAiErrorActionKind =
  | 'open-settings'
  | 'edit-settings'
  | 'retry'
  | 'compact'
  | 'wait';

export interface DocsAiErrorActionHint {
  readonly action: DocsAiErrorActionKind;
  readonly label: string;
  readonly description: string;
}

export const DOCS_AI_ERROR_ACTIONS: Record<string, DocsAiErrorActionHint> = {
  missing_api_key: {
    action: 'open-settings',
    label: '前往 AI 设置',
    description: '配置 Base URL、模型 ID 与 API Key 后再试。',
  },
  missing_base_url: {
    action: 'open-settings',
    label: '配置 Base URL',
    description: '在 AI 设置中填写 OpenAI 兼容端点的 Base URL。',
  },
  model_required: {
    action: 'open-settings',
    label: '选择模型',
    description: '在 AI 设置中选择或填写支持工具调用的模型 ID。',
  },
  auth_failed: {
    action: 'open-settings',
    label: '检查 API Key',
    description: 'API Key 无效或已过期，请重新保存。',
  },
  model_not_found: {
    action: 'open-settings',
    label: '更换模型',
    description: '当前模型 ID 不存在，请从模型列表选择后重试。',
  },
  desktop_runtime_required: {
    action: 'open-settings',
    label: '检查运行环境',
    description: '请在桌面应用中打开 AI 设置并保存配置。',
  },
  rate_limited: {
    action: 'wait',
    label: '稍后重试',
    description: '请求过于频繁，等待片刻后重试。',
  },
  timeout: {
    action: 'retry',
    label: '重试',
    description: '请求超时，可直接重试或在设置中调大超时时间。',
  },
  network_error: {
    action: 'retry',
    label: '重试',
    description: '网络连接失败，请检查网络或 Base URL 后重试。',
  },
  provider_error: {
    action: 'retry',
    label: '重试',
    description: '模型服务暂时不可用，可稍后重试。',
  },
  context_overflow: {
    action: 'compact',
    label: '压缩上下文后重试',
    description: '历史上下文超出模型窗口，压缩历史工具结果后重试。',
  },
  OUTPUT_TRUNCATED: {
    action: 'edit-settings',
    label: '调大最大 Tokens',
    description: '模型输出被截断，请在 AI 设置中调大最大 Tokens 或分段生成。',
  },
  TOOL_LOOP_BREAKER: {
    action: 'retry',
    label: '重试',
    description: '工具连续失败已中止，可调整问题后重试。',
  },
};

export const DOCS_AI_DEFAULT_ERROR_ACTION: DocsAiErrorActionHint = {
  action: 'retry',
  label: '重试',
  description: '可重试一次；若持续失败请检查 AI 设置。',
};

export function resolveDocsAiErrorAction(code: string | undefined | null): DocsAiErrorActionHint {
  if (!code) return DOCS_AI_DEFAULT_ERROR_ACTION;
  return DOCS_AI_ERROR_ACTIONS[code] ?? DOCS_AI_DEFAULT_ERROR_ACTION;
}

export function errorActionRequiresSettings(code: string | undefined | null): boolean {
  const action = resolveDocsAiErrorAction(code).action;
  return action === 'open-settings' || action === 'edit-settings';
}

// ==================== Skill Templates ====================

export interface DocsAiSkillTemplate {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly prompt: string;
}

export const DOCS_AI_SKILL_TEMPLATES: readonly DocsAiSkillTemplate[] = [
  {
    id: 'meeting_minutes',
    name: '会议纪要整理',
    description: '按「议题 - 结论 - 待办」结构整理纪要',
    prompt:
      '整理会议纪要时，按「议题 / 结论 / 待办」结构输出；待办事项使用 Markdown 待办列表 - [ ]，并尽量标注负责人。',
  },
  {
    id: 'project_review',
    name: '项目复盘',
    description: '按「目标 - 结果 - 差距 - 改进」复盘',
    prompt:
      '进行项目复盘时，按「目标 / 结果 / 差距 / 原因 / 改进措施」结构组织内容，结论先行，避免空泛表述。',
  },
  {
    id: 'tech_doc',
    name: '技术方案文档',
    description: '按背景下、方案、接口、风险输出',
    prompt:
      '编写技术方案时，使用标准 Markdown 标题层级，至少包含背景与目标、总体方案、关键接口/数据流、风险与回滚；代码与配置使用带语言标注的代码块。',
  },
  {
    id: 'concise_report',
    name: '简洁汇报',
    description: '结论先行、要点化表达',
    prompt:
      '输出汇报内容时结论先行，优先使用短句和要点列表；除非用户要求，不要输出冗长铺垫。',
  },
];

export function resolveSkillTemplate(id: string): DocsAiSkillTemplate | null {
  return DOCS_AI_SKILL_TEMPLATES.find((t) => t.id === id) ?? null;
}

export const DOCS_AI_MAX_CUSTOM_INSTRUCTIONS_CHARS = 4000;

export function sanitizeCustomInstructions(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, DOCS_AI_MAX_CUSTOM_INSTRUCTIONS_CHARS);
}

// ==================== Model Hints ====================

export interface DocsAiModelHint {
  readonly recommended: string;
  readonly examples: readonly string[];
  readonly note: string;
}

export const DOCS_AI_MODEL_HINTS: Record<string, DocsAiModelHint> = {
  opencode_go: {
    recommended: 'muse-ember-1.1',
    examples: ['muse-ember-1.1', 'glm-5', 'kimi-k2.5', 'minimax-m2.1'],
    note: 'OpenCode Go 网关需选择支持工具调用（tools）与流式输出的模型。',
  },
  custom: {
    recommended: '',
    examples: [],
    note: '填写服务商提供的模型 ID，需兼容 /chat/completions 与 tools 调用。',
  },
};

export const DOCS_AI_DEFAULT_MODEL_HINT: DocsAiModelHint = {
  recommended: '',
  examples: [],
  note: '请选择支持工具调用与流式输出的模型。',
};

export function resolveModelHint(presetId: string): DocsAiModelHint {
  return DOCS_AI_MODEL_HINTS[presetId] ?? DOCS_AI_DEFAULT_MODEL_HINT;
}

// ==================== Citation Protocol ====================

export const DOCS_AI_CITATION_PROTOCOL: CitationProtocol = {
  scheme: 'swdoc',
  maxCitations: 12,
};

// ==================== Context Telemetry Labels ====================

export function formatUsageCompact(usage: AiUsage | undefined | null): string {
  if (!usage) return '';
  const total = usage.totalTokens ?? (usage.promptTokens ?? 0) + (usage.completionTokens ?? 0);
  if (!total) return '';
  return `${total} tokens`;
}

// ==================== Inline Selection Review Presets ====================

export interface DocsAiInlineActionPreset {
  readonly id: string;
  readonly label: string;
  readonly instruction: string;
  readonly expectedRisk: DocsAiRisk;
}

export const DOCS_AI_INLINE_REVIEW_POLICY = {
  maxSelectedChars: 1500,
  actions: [
    {
      id: 'improve',
      label: '改进表达',
      instruction: '在保持原意、术语与格式的前提下改写选区文本，使表达更清晰自然。',
      expectedRisk: 'medium',
    },
    {
      id: 'concise',
      label: '精简',
      instruction: '精简选区文本，删去冗余表达并保留关键信息与结论。',
      expectedRisk: 'medium',
    },
    {
      id: 'polish',
      label: '润色纠错',
      instruction: '修正选区文本中的错别字、语病与标点，并适度润色，保持原意不变。',
      expectedRisk: 'medium',
    },
  ] as readonly DocsAiInlineActionPreset[],
} as const;

export function buildInlineReviewInstruction(
  actionId: string | undefined,
  fallback: string | undefined
): string {
  const preset = DOCS_AI_INLINE_REVIEW_POLICY.actions.find((a) => a.id === actionId);
  if (preset) return preset.instruction;
  const trimmed = (fallback || '').trim();
  return trimmed || DOCS_AI_INLINE_REVIEW_POLICY.actions[0].instruction;
}

export function buildInlineReviewSystemPrompt(): string {
  return `你是玄枢文档的行内选区改写助手。只输出改写后的纯文本内容，不要输出 Markdown 围栏、HTML 标签、标题、解释或前后缀说明。保持原文语言、术语和语气。`;
}

export function buildInlineReviewUserPrompt(input: {
  selectedText: string;
  instruction: string;
  pageTitle?: string;
  headingPath?: string[];
  selection?: DocsAiSelectionContext;
}): string {
  const lines = [
    `改写指令：${input.instruction}`,
    `选区类型：${input.selection?.blockId ? '块级文本片段' : '文本'}`,
  ];
  if (input.pageTitle) lines.push(`所属文档：${input.pageTitle}`);
  if (input.headingPath && input.headingPath.length > 0) {
    lines.push(`所在章节：${input.headingPath.join(' / ')}`);
  }
  lines.push(`选区原文：\n${input.selectedText}`);
  return lines.join('\n');
}

// ==================== Retrieval / Heading-Aware Chunk Policy ====================

export const DOCS_AI_RETRIEVAL_POLICY: RetrievalPolicy = {
  maxChunkChars: 900,
  maxChunksPerPage: 40,
  maxSources: 6,
  maxSnippetChars: 180,
  maxHeadingChars: 80,
  headingTypes: ['h1', 'h2', 'h3'],
  chunkBreakTypes: ['quote', 'callout', 'table', 'code', 'divider', 'image', 'mindmap', 'math', 'columns', 'toc', 'media', 'synced'],
  minScore: 20,
  scoreWeights: {
    titleMatch: 50,
    headingMatch: 40,
    phraseMatch: 80,
    tokenMatch: 25,
    maxTokenBonus: 75,
    occurrenceBonus: 5,
    maxOccurrenceBonus: 20,
  },
};

// ==================== Risk Labels / Approval Policy ====================

export const DOCS_AI_AUTO_APPLY_OPT_IN_NOTE =
  '默认关闭：所有文档修改先生成提案，由你在文档中预览确认后再应用。仅当你手动勾选并保存后才对低风险修改自动应用；中/高风险操作始终需要确认。';

// ==================== Turn Intent Policy (Phase A completion contract) ====================

/**
 * L1 strategy for classifying a chat turn as `production` (must yield tool/proposal
 * evidence) vs `question` (plain-text answer is a valid completion). Wordlists live
 * here so L2/Hook code stays business-agnostic and the policy can be tuned without
 * touching engine logic.
 *
 * Evaluation order (strong question semantics first, then production actions):
 * 1. Explicit explanation requests (CN/EN) -> question, even with a selection.
 * 2. Strong production action verbs -> production.
 * 3. Question markers (？/?, CN/EN question words) -> question.
 * 4. Selection/pinned context without an explanation request -> production.
 * 5. Default -> production.
 */
export const DOCS_AI_TURN_INTENT_POLICY = {
  questionCues: [
    '什么是',
    '为什么',
    '如何理解',
    '怎么理解',
    '什么意思',
    '讲了什么',
    '请解释',
    '解释一下',
    '请问',
    'what is',
    'what are',
    'what does',
    'why',
    'explain',
    'how does',
    'how do',
    'how to understand',
    'meaning of',
    'summarize what',
    'tell me about',
  ],
  productionCues: [
    '写',
    '生成',
    '创建',
    '新建',
    '修改',
    '改写',
    '润色',
    '翻译',
    '续写',
    '插入',
    '整理',
    '提取',
    '补充',
    '扩写',
    '精简',
    '纠错',
    '制作',
    '起草',
    '拟定',
    'create',
    'write',
    'generate',
    'draft',
    'rewrite',
    'edit',
    'insert',
    'translate',
    'summarize and write',
    'turn into',
  ],
  questionMarkers: ['？', '?'],
  correctivePrompt:
    '上一条回复没有产生完成任务所需的可验证结果，因此任务尚未完成。请立即调用工具完成请求：写文档内容时调用 propose_doc_edits 或 propose_create_document 生成可确认的变更提案；不要只用文字承诺已经完成。',
} as const;

/** Pure classifier consuming the L1 wordlists above; no business literals beyond policy. */
export function classifyDocsAiTurnIntent(input: {
  text: string;
  hasSelection: boolean;
  hasPinned: boolean;
}): 'production' | 'question' {
  const text = input.text.trim().toLowerCase();
  const policy = DOCS_AI_TURN_INTENT_POLICY;
  const hasQuestionCue = policy.questionCues.some((cue) => text.includes(cue));
  // Strong explanation requests win over selection context and action verbs:
  // `解释一下这段` on a selection is a question, not a production edit.
  if (hasQuestionCue) return 'question';
  const hasProductionCue = policy.productionCues.some((cue) => text.includes(cue));
  if (hasProductionCue) return 'production';
  const hasQuestionMarker = policy.questionMarkers.some((marker) => text.includes(marker));
  if (hasQuestionMarker) return 'question';
  if (input.hasSelection || input.hasPinned) return 'production';
  return 'production';
}
