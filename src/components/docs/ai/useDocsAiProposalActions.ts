/**
 * L4 UI hook: proposal action state (busy lock + inline failure notices) for
 * apply/reject/undo flows in the Docs AI conversation panel.
 */
import { useRef, useState } from 'react';
import type { DocsAiHost } from '../../../types/docsAi.ts';
import { AI_ERROR_LABELS } from './docsAiCatalog.ts';
import { parseGatewayError } from '../../../services/docsAiGateway.ts';
import {
  applyProposal,
  rejectProposal,
  undoAppliedProposal,
} from '../../../services/docsAiTools.ts';
import { errorLabel, errorToInfo } from './docsAiConversationHelpers.ts';

export interface UseDocsAiProposalActionsParams {
  host: DocsAiHost;
  isMounted: () => boolean;
  bumpProposalTick: () => void;
}

export function useDocsAiProposalActions({
  host,
  isMounted,
  bumpProposalTick,
}: UseDocsAiProposalActionsParams) {
  const [proposalBusyId, setProposalBusyId] = useState<string | null>(null);
  const [proposalNotices, setProposalNotices] = useState<Record<string, string>>({});
  const busyRef = useRef<string | null>(null);

  const clearProposalNotice = (id: string) => {
    setProposalNotices((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const clearAllProposalNotices = () => {
    setProposalNotices({});
  };

  const failureMessage = (res: {
    code?: string;
    message?: string;
  }): string => {
    if (res.code === 'STALE_TARGET') {
      return AI_ERROR_LABELS.STALE_TARGET || '文档已变化，提案已过期';
    }
    return res.message || errorLabel(res.code);
  };

  const handleApplyProposal = async (id: string, selectedBlockIds?: ReadonlySet<string>) => {
    if (busyRef.current) return;
    busyRef.current = id;
    setProposalBusyId(id);
    clearProposalNotice(id);
    try {
      const res = await applyProposal(id, host, { actor: 'human', selectedBlockIds });
      if (!res.ok) {
        setProposalNotices((prev) => ({ ...prev, [id]: failureMessage(res) }));
      }
    } catch (err) {
      const info = errorToInfo(err);
      setProposalNotices((prev) => ({
        ...prev,
        [id]: `${errorLabel(info.code)}：${info.message}`,
      }));
    } finally {
      busyRef.current = null;
      bumpProposalTick();
      if (isMounted()) setProposalBusyId(null);
    }
  };

  const handleRejectProposal = async (id: string) => {
    if (busyRef.current) return;
    busyRef.current = id;
    setProposalBusyId(id);
    try {
      await rejectProposal(id, host, { actor: 'human' });
    } catch (err) {
      console.warn('[DocsAiPanel] reject proposal failed:', parseGatewayError(err).message);
    } finally {
      busyRef.current = null;
      bumpProposalTick();
      if (isMounted()) setProposalBusyId(null);
    }
  };

  const handleUndoProposal = async (id: string) => {
    if (busyRef.current) return;
    busyRef.current = id;
    setProposalBusyId(id);
    clearProposalNotice(id);
    try {
      const res = await undoAppliedProposal(id, host, { actor: 'human' });
      if (!res.ok) {
        setProposalNotices((prev) => ({ ...prev, [id]: failureMessage(res) }));
      }
    } catch (err) {
      const info = errorToInfo(err);
      setProposalNotices((prev) => ({
        ...prev,
        [id]: `${errorLabel(info.code)}：${info.message}`,
      }));
    } finally {
      busyRef.current = null;
      bumpProposalTick();
      if (isMounted()) setProposalBusyId(null);
    }
  };

  return {
    proposalBusyId,
    proposalNotices,
    clearAllProposalNotices,
    handleApplyProposal,
    handleRejectProposal,
    handleUndoProposal,
  };
}
