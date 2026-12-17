/**
 * L3 compatibility barrel for Docs AI tool services.
 * Implementation split into cohesive modules to keep each file below the monolith threshold.
 */
export type { ToolOutcome } from './docsAiRuntimeContext.ts';
export { buildRuntimeDocumentDigest } from './docsAiRuntimeContext.ts';

export type { DocsAiToolExecutorOptions } from './docsAiEditProposal.ts';
export { runProposeCreateDocument, runProposeDocEdits } from './docsAiEditProposal.ts';

export type { DocsAiToolExecutor } from './docsAiToolExecutors.ts';
export { createDocsAiToolExecutor, summarizeToolCall } from './docsAiToolExecutors.ts';

export type { ProposalActionResult } from './docsAiProposalStore.ts';
export {
  applyProposal,
  buildSlashProposal,
  getProposal,
  isProposalApplying,
  registerProposal,
  rejectProposal,
  summarizeProposalForTool,
  undoAppliedProposal,
} from './docsAiProposalStore.ts';
