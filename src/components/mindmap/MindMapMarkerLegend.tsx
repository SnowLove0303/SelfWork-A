import React, { useMemo } from 'react';
import { Tag, X } from 'lucide-react';
import type { MindMapFloatingNode, MindMapNode } from '../../types/mindmap.ts';
import { MARKER_BY_ID } from './catalogs.ts';
import { STICKER_BY_ID } from './stickerCatalog.ts';
import { MindMapStickerGlyph } from './MindMapStickerGlyph.tsx';

interface MindMapMarkerLegendProps {
  visible: boolean;
  root: MindMapNode;
  floatingTopics?: MindMapFloatingNode[];
  onFilterByMarker?: (markerId: string) => void;
  onClose: () => void;
}

export const MindMapMarkerLegend: React.FC<MindMapMarkerLegendProps> = ({
  visible,
  root,
  floatingTopics,
  onFilterByMarker,
  onClose,
}) => {
  const { markerCounts, stickerCounts } = useMemo(() => {
    const mMap = new Map<string, number>();
    const sMap = new Map<string, number>();
    const walk = (n: MindMapNode) => {
      for (const m of n.markers ?? []) {
        mMap.set(m, (mMap.get(m) ?? 0) + 1);
      }
      if (n.sticker && STICKER_BY_ID.has(n.sticker)) {
        sMap.set(n.sticker, (sMap.get(n.sticker) ?? 0) + 1);
      }
      for (const s of n.summaries ?? []) {
        if (s.topic) walk(s.topic);
      }
      for (const c of n.children ?? []) walk(c);
    };
    walk(root);
    for (const ft of floatingTopics ?? []) walk(ft.node);
    return {
      markerCounts: Array.from(mMap.entries()).sort((a, b) => b[1] - a[1]),
      stickerCounts: Array.from(sMap.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [root, floatingTopics]);

  if (!visible) return null;

  return (
    <div
      data-testid="mindmap-marker-legend"
      className="absolute top-14 right-4 z-30 w-56 max-h-72 overflow-y-auto rounded-xl vk-surface-popover border border-white/15 p-2.5 text-xs text-slate-200 shadow-xl select-none"
    >
      <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-white/10">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
          <Tag className="w-3.5 h-3.5 text-amber-400" />
          <span>标记与贴纸图例</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          title="隐藏图例"
          className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {markerCounts.length === 0 && stickerCounts.length === 0 ? (
        <div className="py-3 text-center text-[11px] text-slate-500">
          当前画布暂无标记或贴纸
        </div>
      ) : (
        <div className="space-y-2">
          {markerCounts.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] text-slate-400">标记 ({markerCounts.length})</div>
              {markerCounts.map(([id, count]) => {
                const spec = MARKER_BY_ID.get(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onFilterByMarker?.(id)}
                    className="w-full px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 flex items-center justify-between gap-2 text-[11px] transition-colors"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: spec?.color ?? '#38BDF8' }}
                      />
                      <span className="truncate text-slate-200">{spec?.label ?? id}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {stickerCounts.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-white/10">
              <div className="text-[10px] text-slate-400">贴纸 ({stickerCounts.length})</div>
              {stickerCounts.map(([id, count]) => {
                const spec = STICKER_BY_ID.get(id);
                return (
                  <div
                    key={id}
                    className="px-2 py-1 rounded-md bg-white/5 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <MindMapStickerGlyph stickerId={id} size={16} />
                      <span className="truncate text-slate-200">{spec?.label ?? id}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{count}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
