import type { BlockType, DocBlock, DocPage, DocPartition } from './docs.ts';

export interface DocsAiConfigPublic {
  providerPreset: string;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  autoApplyLowRisk: boolean;
  defaultLanguage: string;
  customInstructions?: string;
}

export interface DocsAiConfigInput {
  providerPreset?: string;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  autoApplyLowRisk?: boolean;
  defaultLanguage?: string;
  clearApiKey?: boolean;
  customInstructions?: string;
}

export interface AiUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface DocsAiModelInfo {
  id: string;
}

export interface DocsAiConnectionTestResult {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  modelCount: number;
  sampleModels: string[];
  errorCode: string | null;
  message: string | null;
}

export interface DocsAiGatewayError {
  code: string;
  message: string;
  retryable: boolean;
}

export interface AiToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  reasoning?: string;
  toolCalls?: AiToolCall[];
  toolCallId?: string;
  name?: string;
}

export interface AiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}
export type AiToolSchema = AiToolDefinition;

export type AiToolChoice =
  | 'auto'
  | 'required'
  | 'none'
  | { type: 'function'; function: { name: string } };

export interface AiChatRequest {
  model?: string;
  messages: AiChatMessage[];
  tools?: AiToolSchema[];
  toolChoice?: AiToolChoice;
  temperature?: number;
  maxTokens?: number;
  sessionId?: string;
}

export type AiStreamEvent =
  | { type: 'delta'; requestId: string; content: string }
  | { type: 'reasoning'; requestId: string; content: string }
  | {
      type: 'tool_progress';
      requestId: string;
      index: number;
      name: string;
      argBytes: number;
    }
  | {
      type: 'retry';
      requestId: string;
      attempt: number;
      maxAttempts: number;
      delayMs: number;
      code: string;
      message: string;
    }
  | {
      type: 'capability_degraded';
      requestId: string;
      feature: string;
      message: string;
    }
  | {
      type: 'done';
      requestId: string;
      message: {
        content: string;
        reasoning?: string;
        toolCalls: AiToolCall[];
      };
      finishReason?: string | null;
      usage?: AiUsage;
    }
  | {
      type: 'error';
      requestId: string;
      code: string;
      message: string;
      retryable: boolean;
    };

export type DocsAiRisk = 'low' | 'medium' | 'high';

export type DocsAiTurnIntent = 'production' | 'question';

export interface DocsAiTurnSummary {
  intent: DocsAiTurnIntent;
  toolChoice: 'auto' | 'required' | 'none' | 'named';
  model?: string;
  toolCallCount: number;
  successfulToolCount: number;
  proposalIds: string[];
  degradedFeature?: string;
  errorCode?: string;
  status: 'completed' | 'awaiting_confirmation' | 'error' | 'cancelled' | 'max_steps';
}

export interface DocsAiDiffEntry {
  kind: 'added' | 'removed' | 'changed';
  blockId: string;
  blockType: BlockType;
  before: string;
  after: string;
}

export interface DocsAiSideEffects {
  addComments?: Array<{ blockId?: string; quote: string; content: string }>;
}

export interface DocsAiProposal {
  id: string;
  kind: 'edit' | 'create';
  pageId?: string;
  pageTitle?: string;
  title?: string;
  partitionId?: string;
  summary: string;
  operationsSummary: string[];
  risk: DocsAiRisk;
  diff: DocsAiDiffEntry[];
  beforeBlocks?: DocBlock[];
  nextBlocks?: DocBlock[];
  baseSignature?: string;
  nextSignature?: string;
  createMarkdown?: string;
  createBlocks?: DocBlock[];
  sideEffects?: DocsAiSideEffects;
  status: 'pending' | 'applied' | 'rejected' | 'stale' | 'undone';
  autoApplied?: boolean;
  createdPageId?: string;
  createdCommentIds?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface DocsAiDocumentCandidate {
  kind: 'document';
  pageId: string;
  title: string;
  partitionId?: string;
  partitionName?: string;
  score: number;
  reasonCodes: string[];
  snippet: string;
  updatedAt: number;
  matchedFields: string[];
}

export interface DocsAiContentCandidate {
  kind: 'content';
  pageId: string;
  pageTitle?: string;
  blockId: string;
  blockType: BlockType;
  headingPath: string[];
  preview: string;
  listIndex?: number;
  row?: number;
  col?: number;
  range?: { start: number; end: number };
}

export interface DocsAiChoice {
  id: string;
  kind: 'document' | 'content';
  label: string;
  sublabel?: string;
  document?: DocsAiDocumentCandidate;
  content?: DocsAiContentCandidate;
}

export interface DocsAiToolStep {
  id: string;
  callId: string;
  tool: string;
  label: string;
  argsSummary: string;
  status: 'running' | 'done' | 'error';
  summary?: string;
  errorCode?: string;
  choices?: DocsAiChoice[];
  proposalId?: string;
  argsRepaired?: string[];
}

export interface DocsAiCitation {
  id: string;
  pageId: string;
  blockId?: string;
  label: string;
  href: string;
  valid: boolean;
  reason?: string;
}

export interface DocsAiContextTelemetry {
  estimatedTokens: number;
  budgetTokens: number;
  usageRatio: number;
  saturated: boolean;
  nearLimit: boolean;
  messageCount: number;
  toolMessageCount: number;
  prunedCount?: number;
  compacted?: boolean;
  compactionCount?: number;
}

export interface DocsAiUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  createdAt: number;
  status?: 'streaming' | 'done' | 'error' | 'stopped';
  streamingToolStatus?: string;
  steps?: DocsAiToolStep[];
  proposalId?: string;
  choices?: DocsAiChoice[];
  error?: DocsAiGatewayError;
  citations?: DocsAiCitation[];
  usage?: AiUsage;
  finishReason?: string | null;
  contextTelemetry?: DocsAiContextTelemetry;
  source?: 'chat' | 'slash' | 'inline';
  turnIntent?: DocsAiTurnIntent;
  turnSummary?: DocsAiTurnSummary;
  degradedFeature?: string;
}

export interface DocsAiSession {
  id: string;
  title: string;
  pageId?: string;
  createdAt: number;
  updatedAt: number;
  messages: DocsAiUiMessage[];
  llmHistory?: AiChatMessage[];
  contextSummary?: string;
  usage?: AiUsage;
  contextTelemetry?: DocsAiContextTelemetry;
  policyVersion?: number;
}

export interface DocsAiInlineReviewState {
  id: string;
  pageId: string;
  blockId: string;
  selectedText: string;
  occurrence?: number;
  instruction: string;
  status: 'streaming' | 'ready' | 'applying' | 'applied' | 'discarded' | 'undone' | 'error' | 'stopped';
  content: string;
  reasoning?: string;
  proposalId?: string;
  error?: DocsAiGatewayError;
  createdAt: number;
  updatedAt: number;
}

export interface DocsAiAuditEntry {
  id: string;
  timestamp: number;
  action: string;
  actor: 'human' | 'agent-proxy' | 'auto-policy';
  pageId?: string;
  proposalId?: string;
  summary: string;
  risk?: DocsAiRisk;
  ok: boolean;
}

export interface DocsAiSelectionContext {
  pageId?: string;
  pageTitle?: string;
  blockId?: string;
  selectedText?: string;
  occurrence?: number;
}

export interface DocsAiTrigger {
  key: number;
  mode: 'panel' | 'selection' | 'slash' | 'prompt';
  blockId?: string;
  selectedText?: string;
  occurrence?: number;
  actionId?: string;
  initialPrompt?: string;
  autoSend?: boolean;
}

export interface DocsAiHost {
  getPages(): DocPage[];
  getPartitions(): DocPartition[];
  getActivePageId(): string | null;
  getActiveBlocks(): DocBlock[] | null;
  getSelection(): DocsAiSelectionContext | null;
  navigateToPage(pageId: string): void;
  navigateToBlock(pageId: string, blockId?: string): void;
  applyBlocksToActive(
    pageId: string,
    nextBlocks: DocBlock[],
    label: string,
    beforeBlocks: DocBlock[]
  ): Promise<{ ok: boolean; error?: string }>;
  restoreBlocksToActive(
    pageId: string,
    blocks: DocBlock[],
    label: string
  ): Promise<{ ok: boolean; error?: string }>;
  onPagesChanged?(): void | Promise<void>;
}

export interface DocsAiEngineToolResult {
  content: string;
  choices?: DocsAiChoice[];
  proposalId?: string;
  stopAgent?: boolean;
}

export interface DocsAiToolExecution {
  call: AiToolCall;
  args: unknown;
}
