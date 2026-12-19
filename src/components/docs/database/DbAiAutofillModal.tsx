/**
 * L4 Presentation: AI Autofill modal for TableDatabaseView columns.
 * Generates batch values via Docs AI gateway, previews per-row diffs, and writes back on confirmation.
 */
import React, { useMemo, useState } from 'react';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import type { ColumnSchema, DbCollectionRow } from '../../../types/docs.ts';
import { parseGatewayError, streamAiChat } from '../../../services/docsAiGateway.ts';
import { Dialog, DialogContent } from '../../ui/Dialog.tsx';

export interface DbAiAutofillModalProps {
  column: ColumnSchema | null;
  columns: ColumnSchema[];
  rows: DbCollectionRow[];
  onClose: () => void;
  onApplyCells: (updates: Array<{ rowId: string; value: string }>) => Promise<void>;
}

interface PreviewItem {
  rowId: string;
  label: string;
  before: string;
  after: string;
  selected: boolean;
}

function parseAutofillJson(raw: string): Array<{ rowId: string; value: string }> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const parsed = JSON.parse(slice) as unknown;
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item): item is { rowId: unknown; value: unknown } => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      rowId: String(item.rowId ?? ''),
      value: item.value === null || item.value === undefined ? '' : String(item.value),
    }))
    .filter((item) => item.rowId.length > 0);
}

export const DbAiAutofillModal: React.FC<DbAiAutofillModalProps> = ({
  column,
  columns,
  rows,
  onClose,
  onApplyCells,
}) => {
  const [prompt, setPrompt] = useState('');
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<PreviewItem[]>([]);

  const primaryCol = columns[0];
  const targetRows = useMemo(() => {
    if (!column) return [];
    return rows.filter((r) => {
      if (!onlyEmpty) return true;
      const v = r.cells?.[column.id];
      return v === undefined || v === null || String(v).trim() === '';
    });
  }, [column, rows, onlyEmpty]);

  if (!column) return null;

  const handleGenerate = async () => {
    if (!prompt.trim() || targetRows.length === 0 || generating) return;
    setGenerating(true);
    setError(null);

    const rowPayload = targetRows.slice(0, 40).map((r) => {
      const fields: Record<string, unknown> = {};
      for (const c of columns) {
        if (c.id === column.id) continue;
        const val = r.cells?.[c.id];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          fields[c.name] = val;
        }
      }
      return { rowId: r.id, fields };
    });

    const optionsHint =
      column.options && column.options.length > 0
        ? `可选枚举值: ${column.options.map((o) => o.label).join(', ')}。`
        : '';

    let rawText = '';
    try {
      await streamAiChat({
        requestId: `db_autofill_${Date.now()}`,
        request: {
          messages: [
            {
              role: 'system',
              content:
                '你是多维表格批量填充助手。请严格返回 JSON 数组，格式为 [{"rowId":"...","value":"..."}]，不要输出多余说明。',
            },
            {
              role: 'user',
              content:
                `目标列：「${column.name}」（类型: ${column.type}）。${optionsHint}\n` +
                `填充要求：${prompt.trim()}\n` +
                `待填充行数据：\n${JSON.stringify(rowPayload)}`,
            },
          ],
          temperature: 0.2,
          maxTokens: 1600,
        },
        onEvent: (ev) => {
          if (ev.type === 'delta' && ev.content) {
            rawText += ev.content;
          } else if (ev.type === 'error') {
            throw new Error(ev.message || ev.code);
          }
        },
      });

      const items = parseAutofillJson(rawText);
      const valueMap = new Map(items.map((it) => [it.rowId, it.value]));
      const nextPreviews: PreviewItem[] = targetRows.slice(0, 40).map((r, i) => {
        const labelVal = primaryCol ? r.cells?.[primaryCol.id] : undefined;
        const beforeVal = r.cells?.[column.id];
        const afterVal = valueMap.get(r.id) ?? '';
        return {
          rowId: r.id,
          label: labelVal ? String(labelVal) : `第 ${i + 1} 行`,
          before: beforeVal !== undefined && beforeVal !== null ? String(beforeVal) : '',
          after: afterVal,
          selected: afterVal.trim().length > 0,
        };
      });
      setPreviews(nextPreviews);
      if (nextPreviews.every((p) => !p.after.trim())) {
        setError('AI 未能解析出可填充的字段值，请尝试调整提示词。');
      }
    } catch (err) {
      setError(parseGatewayError(err).message || 'AI 生成失败');
    } finally {
      setGenerating(false);
    }
  };

  const selectedUpdates = previews
    .filter((p) => p.selected && p.after.trim().length > 0)
    .map((p) => ({ rowId: p.rowId, value: p.after }));

  const handleApply = async () => {
    if (selectedUpdates.length === 0 || applying) return;
    setApplying(true);
    try {
      await onApplyCells(selectedUpdates);
      onClose();
    } catch (err) {
      setError(parseGatewayError(err).message || '写回失败');
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog open={Boolean(column)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        ariaTitle={`AI 自动填充：${column.name}`}
        hideCloseButton
        className="max-w-2xl w-[calc(100vw-2rem)] max-h-[82vh] flex flex-col p-0 overflow-hidden border border-border-default bg-canvas-elevated shadow-2xl"
      >
        <div data-testid="db-ai-autofill-modal" className="flex flex-col max-h-[82vh] select-text">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle bg-canvas-base/60">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-sky-400" />
              <span className="text-[13px] font-semibold text-fg-primary">
                AI 自动填充列：{column.name}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭 AI 填充弹窗"
              className="p-1 rounded text-fg-muted hover:text-fg-primary hover:bg-surface-hover cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>

          <div className="p-4 space-y-3 overflow-y-auto flex-1">
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-fg-secondary block">
                填充规则 / 提示词（将结合每行已有字段生成）
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  data-testid="db-ai-autofill-prompt"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleGenerate();
                  }}
                  placeholder={`例如：根据标题归纳「${column.name}」标签或摘要`}
                  className="flex-1 bg-canvas-base/70 border border-border-default rounded-lg px-3 py-1.5 text-[12px] text-fg-primary placeholder:text-fg-muted focus:outline-none focus:border-sky-500/60"
                />
                <button
                  type="button"
                  data-testid="db-ai-autofill-generate"
                  disabled={!prompt.trim() || targetRows.length === 0 || generating}
                  onClick={() => void handleGenerate()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/30 disabled:opacity-45 cursor-pointer shrink-0"
                >
                  {generating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>{generating ? '生成中…' : '生成预览'}</span>
                </button>
              </div>
              <label className="inline-flex items-center gap-2 text-[11px] text-fg-muted cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={onlyEmpty}
                  onChange={(e) => setOnlyEmpty(e.target.checked)}
                  className="accent-sky-500 rounded"
                />
                <span>仅填充当前为空的单元格（共 {targetRows.length} 行待处理）</span>
              </label>
            </div>

            {error && (
              <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[12px] text-rose-300">
                {error}
              </div>
            )}

            {previews.length > 0 && (
              <div
                data-testid="db-ai-autofill-preview"
                className="border border-border-subtle rounded-lg overflow-hidden divide-y divide-border-subtle"
              >
                <div className="grid grid-cols-[28px_1fr_1fr] bg-canvas-base/50 px-3 py-1.5 text-[11px] font-medium text-fg-muted">
                  <span />
                  <span>记录</span>
                  <span>建议填充值 ({column.name})</span>
                </div>
                {previews.map((item) => (
                  <label
                    key={item.rowId}
                    className="grid grid-cols-[28px_1fr_1fr] items-center px-3 py-2 text-[12px] hover:bg-white/5 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={() =>
                        setPreviews((prev) =>
                          prev.map((p) =>
                            p.rowId === item.rowId ? { ...p, selected: !p.selected } : p
                          )
                        )
                      }
                      className="accent-sky-500 rounded"
                    />
                    <span className="truncate pr-2 text-fg-secondary">{item.label}</span>
                    <span className="truncate text-emerald-300 font-mono">
                      {item.after || <span className="text-fg-muted italic">（无结果）</span>}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between px-4 py-2.5 border-t border-border-subtle bg-canvas-base/60">
            <span className="text-[11px] text-fg-muted">
              {selectedUpdates.length > 0
                ? `将写入 ${selectedUpdates.length} 个单元格`
                : '请先生成预览后确认写入'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1 rounded text-[11px] bg-surface-hover text-fg-secondary cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                data-testid="db-ai-autofill-apply"
                disabled={selectedUpdates.length === 0 || applying}
                onClick={() => void handleApply()}
                className="inline-flex items-center gap-1 px-3 py-1 rounded text-[11px] font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/35 disabled:opacity-45 cursor-pointer"
              >
                <Check size={12} />
                <span>{applying ? '写入中…' : `确认写入 (${selectedUpdates.length})`}</span>
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
