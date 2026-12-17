/**
 * L4 Presentation: Actionable error card for Docs AI responses.
 * Uses L1 error action hints to map missing key/model/overflow errors to recovery actions.
 */
import React from 'react';
import { AlertTriangle, Minimize2, RotateCcw, Settings } from 'lucide-react';
import type { DocsAiGatewayError } from '../../../types/docsAi.ts';
import { AI_ERROR_LABELS } from './docsAiCatalog.ts';
import { resolveDocsAiErrorAction } from './docsAiPolicies.ts';

export interface DocsAiErrorCardProps {
  error: DocsAiGatewayError;
  canRetry: boolean;
  retrying?: boolean;
  onRetry: () => void;
  onOpenSettings: () => void;
  onCompact: () => void;
}

export const DocsAiErrorCard: React.FC<DocsAiErrorCardProps> = ({
  error,
  canRetry,
  retrying = false,
  onRetry,
  onOpenSettings,
  onCompact,
}) => {
  const hint = resolveDocsAiErrorAction(error.code);
  const title = AI_ERROR_LABELS[error.code] || error.code;
  const isSettingsAction = hint.action === 'open-settings' || hint.action === 'edit-settings';
  const isCompactAction = hint.action === 'compact';

  return (
    <div
      data-testid="ai-error-box"
      data-error-code={error.code}
      data-error-action={hint.action}
      className="mt-1.5 rounded-panel border border-intent-danger-border bg-intent-danger-bg px-2.5 py-2 text-ui-xs text-intent-danger-fg space-y-1.5"
    >
      <div className="flex items-center gap-1.5 font-medium">
        <AlertTriangle size={12} className="shrink-0" />
        <span data-testid="ai-error-title">{title}</span>
      </div>
      {error.message && error.message !== title && (
        <div className="text-ui-2xs break-words opacity-90" data-testid="ai-error-message">
          {error.message}
        </div>
      )}
      <div className="text-ui-2xs break-words opacity-80 leading-relaxed" data-testid="ai-error-hint">
        {hint.description}
      </div>
      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
        {isSettingsAction && (
          <button
            type="button"
            data-testid="ai-error-open-settings"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs cursor-pointer"
          >
            <Settings size={10} />
            {hint.label}
          </button>
        )}
        {isCompactAction && (
          <button
            type="button"
            data-testid="ai-error-compact-btn"
            onClick={onCompact}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs cursor-pointer"
          >
            <Minimize2 size={10} />
            {hint.label}
          </button>
        )}
        {canRetry ? (
          <button
            type="button"
            data-testid="ai-retry-btn"
            disabled={retrying}
            onClick={onRetry}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control vk-btn text-ui-2xs cursor-pointer disabled:opacity-50"
          >
            <RotateCcw size={10} />
            重试
          </button>
        ) : null}
      </div>
    </div>
  );
};
