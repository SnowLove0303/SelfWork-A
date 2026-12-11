import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CompareDiffMode,
  DecodedCompareDocument,
  TextDiffResult,
} from '../../types/compare.ts';
import {
  computeInlineWordDiff,
  diffTabularSheetsByKey,
} from '../../utils/compareDiffEngine.ts';
import { Select } from '../ui/Select.tsx';

interface CompareDiffViewProps {
  diffMode: CompareDiffMode;
  leftTitle: string;
  rightTitle: string;
  leftDoc?: DecodedCompareDocument;
  rightDoc?: DecodedCompareDocument;
  textDiff: TextDiffResult | null;
  activeChangeCursor: number;
}

export const CompareDiffView: React.FC<CompareDiffViewProps> = ({
  diffMode,
  leftTitle,
  rightTitle,
  leftDoc,
  rightDoc,
  textDiff,
  activeChangeCursor,
}) => {
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const [keyColumnIndex, setKeyColumnIndex] = useState(0);
  const [onlyShowChanges, setOnlyShowChanges] = useState(false);
  const hunkRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!textDiff || textDiff.changeHunkIndices.length === 0) return;
    const targetHunkIndex = textDiff.changeHunkIndices[activeChangeCursor];
    const node = hunkRefs.current.get(targetHunkIndex);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [textDiff, activeChangeCursor]);

  const leftSheet = leftDoc?.sheets?.[selectedSheetIndex] ?? leftDoc?.sheets?.[0];
  const rightSheet = rightDoc?.sheets?.[selectedSheetIndex] ?? rightDoc?.sheets?.[0];

  const tabularDiff = useMemo(() => {
    if (diffMode !== 'tabular' || !leftSheet || !rightSheet) return null;
    return diffTabularSheetsByKey(
      leftDoc?.fileRef.id || 'left',
      rightDoc?.fileRef.id || 'right',
      leftSheet.name,
      leftSheet,
      rightSheet,
      keyColumnIndex
    );
  }, [diffMode, leftSheet, rightSheet, leftDoc?.fileRef.id, rightDoc?.fileRef.id, keyColumnIndex]);

  if (diffMode === 'tabular') {
    if (!leftSheet || !rightSheet || !tabularDiff) {
      return (
        <div className="p-6 text-center text-xs text-fg-muted">
          请在左、右对照栏同时打开电子表格（`.xlsx` / `.xls` / `.csv`）以启用按主键列找差。
        </div>
      );
    }

    const sheetOptions = (leftDoc?.sheets || []).map((s, idx) => ({
      value: String(idx),
      label: s.name,
    }));
    const keyColOptions = tabularDiff.headers.map((h, idx) => ({
      value: String(idx),
      label: `主键：${h}`,
    }));
    const displayRows = onlyShowChanges
      ? tabularDiff.rows.filter((r) => r.status !== 'unchanged')
      : tabularDiff.rows;

    return (
      <div className="flex flex-col h-full min-h-0" data-testid="compare-tabular-diff-view">
        <div className="px-3 py-2 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {sheetOptions.length > 0 && (
              <div className="w-36">
                <Select
                  value={String(selectedSheetIndex)}
                  onValueChange={(v) => setSelectedSheetIndex(Number(v) || 0)}
                  options={sheetOptions}
                  triggerClassName="h-7 px-2 text-ui-xs"
                  ariaLabel="选择比对工作表"
                />
              </div>
            )}
            <div className="w-40">
              <Select
                value={String(keyColumnIndex)}
                onValueChange={(v) => setKeyColumnIndex(Number(v) || 0)}
                options={keyColOptions}
                triggerClassName="h-7 px-2 text-ui-xs"
                ariaLabel="选择对齐主键列"
              />
            </div>
            <button
              type="button"
              aria-pressed={onlyShowChanges}
              onClick={() => setOnlyShowChanges((v) => !v)}
              className={`h-7 px-2.5 rounded-control text-ui-xs ${
                onlyShowChanges ? 'vk-seg-active text-brand-sky' : 'vk-btn-ghost text-fg-secondary'
              }`}
            >
              仅看差异行
            </button>
          </div>
          <div className="flex items-center gap-2 text-ui-xs font-mono tabular-nums">
            <span className="text-intent-success">+{tabularDiff.counts.added} 新增</span>
            <span className="text-intent-danger">-{tabularDiff.counts.removed} 删除</span>
            <span className="text-intent-warning">~{tabularDiff.counts.modified} 变更</span>
            <span className="text-fg-muted">={tabularDiff.counts.unchanged} 一致</span>
          </div>
        </div>

        <div className="flex-1 overflow-auto min-h-0">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 vk-table-head">
              <tr>
                <th className="px-2.5 py-1.5 border-b border-r border-border-subtle text-left text-ui-2xs text-fg-muted">
                  状态
                </th>
                {tabularDiff.headers.map((h, i) => (
                  <th
                    key={i}
                    className="px-2.5 py-1.5 border-b border-r border-border-subtle text-left font-medium text-fg-primary"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row, idx) => {
                const statusRowClass =
                  row.status === 'added'
                    ? 'bg-intent-success/10'
                    : row.status === 'removed'
                    ? 'bg-intent-danger/10'
                    : row.status === 'modified'
                    ? 'bg-intent-warning/10'
                    : '';
                const changedSet = new Set(row.changedColIndices);
                return (
                  <tr key={`${row.key}-${idx}`} className={statusRowClass}>
                    <td className="px-2.5 py-1 border-b border-r border-border-subtle font-mono text-ui-2xs whitespace-nowrap">
                      {row.status === 'added'
                        ? '新增'
                        : row.status === 'removed'
                        ? '删除'
                        : row.status === 'modified'
                        ? '变更'
                        : '一致'}
                    </td>
                    {tabularDiff.headers.map((_, cIdx) => {
                      const lv = row.leftRow?.[cIdx] ?? '';
                      const rv = row.rightRow?.[cIdx] ?? '';
                      const isModifiedCell = changedSet.has(cIdx);
                      return (
                        <td
                          key={cIdx}
                          className={`px-2.5 py-1 border-b border-r border-border-subtle ${
                            isModifiedCell ? 'bg-intent-warning/20 font-medium text-fg-primary' : 'text-fg-secondary'
                          }`}
                        >
                          {isModifiedCell ? (
                            <div className="space-y-0.5">
                              <div className="line-through text-intent-danger">{lv || '∅'}</div>
                              <div className="text-intent-success">{rv || '∅'}</div>
                            </div>
                          ) : (
                            <span>{rv || lv}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Text Diff View
  if (!leftDoc || !rightDoc || !textDiff) {
    return (
      <div className="p-6 text-center text-xs text-fg-muted">
        请在左、右对照栏均打开文档后查看文本差异对比。
      </div>
    );
  }

  if (leftDoc.isScannedPdf || rightDoc.isScannedPdf) {
    return (
      <div className="p-6 text-center text-xs text-intent-warning-fg">
        至少一侧为纯图像扫描 PDF（无文本层），无法执行字符级文本 Diff，请切回「阅览模式」进行并排视觉对照。
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0" data-testid="compare-text-diff-view">
      <div className="px-3 py-1.5 border-b border-border-subtle flex items-center justify-between gap-2 text-ui-xs shrink-0">
        <div className="truncate text-fg-secondary font-medium">
          {leftTitle} ↔ {rightTitle}
        </div>
        <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
          <span className="text-intent-danger">-{textDiff.removedCount} 行删除</span>
          <span className="text-intent-success">+{textDiff.addedCount} 行新增</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-1 font-mono text-xs min-h-0">
        {textDiff.hunks.map((hunk, idx) => {
          const isFocused =
            textDiff.changeHunkIndices[activeChangeCursor] === idx;
          const nextHunk = textDiff.hunks[idx + 1];
          const prevHunk = textDiff.hunks[idx - 1];
          const pairedWords =
            hunk.type === 'removed' && nextHunk?.type === 'added'
              ? computeInlineWordDiff(hunk.value, nextHunk.value).filter((w) => w.type !== 'added')
              : hunk.type === 'added' && prevHunk?.type === 'removed'
              ? computeInlineWordDiff(prevHunk.value, hunk.value).filter((w) => w.type !== 'removed')
              : null;

          const toneClass =
            hunk.type === 'removed'
              ? 'bg-intent-danger/10 border-l-2 border-intent-danger text-fg-primary'
              : hunk.type === 'added'
              ? 'bg-intent-success/10 border-l-2 border-intent-success text-fg-primary'
              : 'text-fg-secondary';

          return (
            <div
              key={hunk.id}
              ref={(el) => {
                if (el) hunkRefs.current.set(idx, el);
                else hunkRefs.current.delete(idx);
              }}
              className={`px-2.5 py-1 rounded-sm whitespace-pre-wrap break-words leading-relaxed ${toneClass} ${
                isFocused ? 'ring-1 ring-brand-primary' : ''
              }`}
            >
              <span className="inline-block w-14 text-ui-2xs text-fg-muted select-none mr-2 tabular-nums">
                {hunk.type === 'added'
                  ? `+${hunk.rightLineStart}`
                  : hunk.type === 'removed'
                  ? `-${hunk.leftLineStart}`
                  : `${hunk.leftLineStart}`}
              </span>
              {pairedWords ? (
                pairedWords.map((seg, sIdx) => (
                  <span
                    key={sIdx}
                    className={
                      seg.type === 'removed'
                        ? 'bg-intent-danger/25 line-through px-0.5 rounded-sm'
                        : seg.type === 'added'
                        ? 'bg-intent-success/25 px-0.5 rounded-sm'
                        : ''
                    }
                  >
                    {seg.value}
                  </span>
                ))
              ) : (
                <span>{hunk.value}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
