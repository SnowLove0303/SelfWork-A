import React from 'react';
import type { CompareTabularSheet, SearchMatchItem } from '../../types/compare.ts';

interface CompareTabularViewProps {
  sheets: CompareTabularSheet[];
  activeSheetIndex: number;
  onSelectSheet: (index: number) => void;
  searchMatches: SearchMatchItem[];
  activeSearchQuery: string;
}

export const CompareTabularView: React.FC<CompareTabularViewProps> = ({
  sheets,
  activeSheetIndex,
  onSelectSheet,
  searchMatches,
  activeSearchQuery,
}) => {
  const safeIndex = activeSheetIndex >= 0 && activeSheetIndex < sheets.length ? activeSheetIndex : 0;
  const activeSheet = sheets[safeIndex];

  if (!activeSheet) {
    return (
      <div className="p-6 text-center text-xs text-fg-muted">
        当前工作簿无可读工作表数据
      </div>
    );
  }

  const hitKeys = new Set(
    searchMatches
      .filter((m) => m.sheetName === activeSheet.name && typeof m.rowIndex === 'number' && typeof m.colIndex === 'number')
      .map((m) => `${m.rowIndex}:${m.colIndex}`)
  );
  const kwLower = activeSearchQuery.trim().toLowerCase();

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* 多 Sheet 切换条 */}
      <div className="px-2.5 py-1.5 border-b border-border-subtle flex items-center gap-1 overflow-x-auto shrink-0">
        {sheets.map((sheet, idx) => {
          const sheetHitCount = searchMatches.filter((m) => m.sheetName === sheet.name).length;
          return (
            <button
              key={sheet.name}
              type="button"
              onClick={() => onSelectSheet(idx)}
              className={`h-6 px-2.5 rounded-control text-ui-xs whitespace-nowrap flex items-center gap-1 transition-colors shrink-0 ${
                idx === safeIndex
                  ? 'vk-seg-active text-fg-primary font-medium'
                  : 'vk-btn-ghost text-fg-muted'
              }`}
            >
              <span>{sheet.name}</span>
              <span className="text-ui-2xs font-mono text-fg-muted tabular-nums">
                {sheet.totalRows}
              </span>
              {sheetHitCount > 0 && (
                <span className="px-1 rounded bg-brand-primary/20 text-brand-sky font-mono text-ui-2xs tabular-nums">
                  {sheetHitCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 表格滚动视图 */}
      <div className="flex-1 overflow-auto vk-compare-scroll min-h-0">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 vk-table-head">
            <tr>
              <th className="w-10 px-2 py-1.5 border-b border-r border-border-subtle text-center font-mono text-ui-2xs text-fg-muted tabular-nums">
                #
              </th>
              {activeSheet.headers.map((header, cIdx) => (
                <th
                  key={cIdx}
                  className="px-2.5 py-1.5 border-b border-r border-border-subtle text-left font-medium text-fg-primary whitespace-nowrap"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeSheet.rows.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-mist-hover/50 transition-colors">
                <td className="px-2 py-1 border-b border-r border-border-subtle text-center font-mono text-ui-2xs text-fg-muted tabular-nums">
                  {rIdx + 1}
                </td>
                {activeSheet.headers.map((_, cIdx) => {
                  const val = String(row[cIdx] ?? '');
                  const isHit =
                    hitKeys.has(`${rIdx}:${cIdx}`) ||
                    (kwLower.length > 0 && val.toLowerCase().includes(kwLower));
                  return (
                    <td
                      key={cIdx}
                      className={`px-2.5 py-1 border-b border-r border-border-subtle whitespace-pre-wrap break-words max-w-xs ${
                        isHit
                          ? 'bg-intent-warning/20 text-fg-primary font-medium'
                          : 'text-fg-secondary'
                      }`}
                    >
                      {val}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
