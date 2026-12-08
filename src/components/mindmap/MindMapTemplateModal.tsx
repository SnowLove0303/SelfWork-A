import React, { useEffect, useMemo, useState } from 'react';
import { LayoutTemplate, X } from 'lucide-react';
import {
  MINDMAP_STRUCTURE_SPECS,
  MINDMAP_TEMPLATES,
  type MindMapTemplateSpec,
} from './catalogs.ts';

interface MindMapTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTemplate: (template: MindMapTemplateSpec) => void;
}

const CATEGORIES = ['全部', '通用', '项目', '分析', '时间', '组织'] as const;

export const MindMapTemplateModal: React.FC<MindMapTemplateModalProps> = ({
  isOpen,
  onClose,
  onSelectTemplate,
}) => {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('全部');

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const filtered = useMemo(
    () =>
      category === '全部'
        ? MINDMAP_TEMPLATES
        : MINDMAP_TEMPLATES.filter((t) => t.category === category),
    [category]
  );

  if (!isOpen) return null;

  return (
    <div
      data-testid="mindmap-template-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] select-none"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-[12px] vk-surface-modal overflow-hidden flex flex-col max-h-[82vh]"
      >
        <div className="h-11 px-4 border-b border-border-default flex items-center justify-between bg-canvas-sidebar shrink-0">
          <div className="flex items-center gap-2">
            <LayoutTemplate className="w-4 h-4 text-brand-primary" />
            <span className="text-[13px] font-semibold text-fg-primary">模板中心</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1 rounded-[5px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-1.5 bg-canvas-default shrink-0">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`h-7 px-2.5 rounded-[6px] text-xs transition-colors ${
                category === cat
                  ? 'bg-brand-subtle text-[#69aeee] border border-brand-border font-medium'
                  : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover border border-transparent'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Template Grid */}
        <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3 overflow-y-auto">
          {filtered.map((tpl) => {
            const structLabel =
              MINDMAP_STRUCTURE_SPECS.find((s) => s.id === tpl.structure)?.label ?? tpl.structure;
            const branchCount = tpl.root.children?.length ?? 0;
            return (
              <button
                key={tpl.id}
                type="button"
                data-template-id={tpl.id}
                onClick={() => {
                  onSelectTemplate(tpl);
                  onClose();
                }}
                className="group text-left rounded-[10px] border border-border-default bg-canvas-elevated/70 hover:border-brand-primary/70 hover:bg-mist-hover p-3 flex flex-col gap-2.5 transition-all cursor-pointer"
              >
                {/* Mini Structural Glyph Preview */}
                <div className="h-20 rounded-[7px] bg-[#0B111E] border border-white/5 flex items-center justify-center overflow-hidden">
                  <svg viewBox="0 0 160 72" className="w-full h-full" aria-hidden="true">
                    <rect x="14" y="28" width="44" height="16" rx="4" fill="#0E3A53" stroke="#38BDF8" strokeWidth="1.2" />
                    {(tpl.root.children ?? []).slice(0, 4).map((c, idx, arr) => {
                      const step = arr.length <= 1 ? 0 : 48 / (arr.length - 1);
                      const y = arr.length <= 1 ? 36 : 12 + idx * step;
                      const colors = ['#4F87FF', '#10B981', '#F59E0B', '#A855F7'];
                      return (
                        <g key={c.id}>
                          <path
                            d={`M 58 36 C 78 36, 78 ${y}, 98 ${y}`}
                            fill="none"
                            stroke={colors[idx % colors.length]}
                            strokeWidth="1.4"
                          />
                          <rect
                            x="98"
                            y={y - 5}
                            width="46"
                            height="10"
                            rx="3"
                            fill="#1E293B"
                            stroke={colors[idx % colors.length]}
                            strokeOpacity="0.65"
                            strokeWidth="1"
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-fg-primary group-hover:text-[#69aeee] truncate">
                    {tpl.title}
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] text-fg-muted tabular-nums">
                    <span>{structLabel}</span>
                    <span>{branchCount} 分支</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
