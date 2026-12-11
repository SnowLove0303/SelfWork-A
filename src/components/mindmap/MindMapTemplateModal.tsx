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
        className="w-full max-w-3xl rounded-modal vk-surface-modal overflow-hidden flex flex-col max-h-[82vh]"
      >
        <div className="h-11 px-4 border-b border-border-default flex items-center justify-between bg-canvas-sidebar shrink-0">
          <div className="flex items-center gap-2">
            <LayoutTemplate className="w-4 h-4 text-brand-primary" />
            <span className="text-ui font-semibold text-fg-primary">模板中心</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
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
              className={`h-7 px-2.5 rounded-control text-xs transition-colors ${
                category === cat
                  ? 'bg-brand-subtle text-intent-info-fg border border-brand-border font-medium'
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
                className="group text-left rounded-surface border border-border-default bg-canvas-elevated/70 hover:border-brand-primary/70 hover:bg-mist-hover p-3 flex flex-col gap-2.5 transition-all cursor-pointer"
              >
                {/* Mini Structural Glyph Preview */}
                <div className="h-20 rounded-track bg-canvas-code border border-white/5 flex items-center justify-center overflow-hidden">
                  <svg viewBox="0 0 160 72" className="w-full h-full" aria-hidden="true">
                    {tpl.structure === 'both' ? (
                      <>
                        <rect x="60" y="28" width="40" height="16" rx="4" fill="#0E3A53" stroke="#38BDF8" strokeWidth="1.2" />
                        <path d="M 60 36 C 48 36, 48 18, 36 18 M 60 36 C 48 36, 48 54, 36 54" fill="none" stroke="#4F87FF" strokeWidth="1.3" />
                        <path d="M 100 36 C 112 36, 112 18, 124 18 M 100 36 C 112 36, 112 54, 124 54" fill="none" stroke="#10B981" strokeWidth="1.3" />
                        <rect x="10" y="13" width="26" height="10" rx="2.5" fill="#1E293B" stroke="#4F87FF" strokeWidth="1" />
                        <rect x="10" y="49" width="26" height="10" rx="2.5" fill="#1E293B" stroke="#A855F7" strokeWidth="1" />
                        <rect x="124" y="13" width="26" height="10" rx="2.5" fill="#1E293B" stroke="#10B981" strokeWidth="1" />
                        <rect x="124" y="49" width="26" height="10" rx="2.5" fill="#1E293B" stroke="#F59E0B" strokeWidth="1" />
                      </>
                    ) : tpl.structure === 'org-down' ? (
                      <>
                        <rect x="56" y="8" width="48" height="14" rx="4" fill="#0E3A53" stroke="#38BDF8" strokeWidth="1.2" />
                        <path d="M 80 22 V 34 M 28 34 H 132 M 28 34 V 44 M 80 34 V 44 M 132 34 V 44" fill="none" stroke="#4F87FF" strokeWidth="1.3" />
                        <rect x="12" y="44" width="32" height="12" rx="3" fill="#1E293B" stroke="#4F87FF" strokeWidth="1" />
                        <rect x="64" y="44" width="32" height="12" rx="3" fill="#1E293B" stroke="#10B981" strokeWidth="1" />
                        <rect x="116" y="44" width="32" height="12" rx="3" fill="#1E293B" stroke="#F59E0B" strokeWidth="1" />
                      </>
                    ) : tpl.structure === 'fishbone-l' ? (
                      <>
                        <rect x="14" y="29" width="34" height="14" rx="4" fill="#0E3A53" stroke="#38BDF8" strokeWidth="1.2" />
                        <path d="M 48 36 H 146 M 72 36 L 86 15 M 112 36 L 126 15 M 84 36 L 98 57 M 124 36 L 138 57" fill="none" stroke="#F59E0B" strokeWidth="1.3" />
                        <rect x="82" y="8" width="26" height="8" rx="2" fill="#1E293B" stroke="#4F87FF" strokeWidth="0.9" />
                        <rect x="122" y="8" width="26" height="8" rx="2" fill="#1E293B" stroke="#10B981" strokeWidth="0.9" />
                        <rect x="94" y="56" width="26" height="8" rx="2" fill="#1E293B" stroke="#A855F7" strokeWidth="0.9" />
                        <rect x="130" y="56" width="22" height="8" rx="2" fill="#1E293B" stroke="#F43F5E" strokeWidth="0.9" />
                      </>
                    ) : tpl.structure === 'timeline-h' ? (
                      <>
                        <rect x="10" y="29" width="32" height="14" rx="4" fill="#0E3A53" stroke="#38BDF8" strokeWidth="1.2" />
                        <path d="M 42 36 H 148 M 64 36 V 20 M 94 36 V 52 M 124 36 V 20" fill="none" stroke="#38BDF8" strokeWidth="1.3" />
                        <rect x="48" y="10" width="32" height="10" rx="2.5" fill="#1E293B" stroke="#4F87FF" strokeWidth="1" />
                        <rect x="78" y="52" width="32" height="10" rx="2.5" fill="#1E293B" stroke="#10B981" strokeWidth="1" />
                        <rect x="108" y="10" width="32" height="10" rx="2.5" fill="#1E293B" stroke="#F59E0B" strokeWidth="1" />
                      </>
                    ) : tpl.structure === 'matrix' ? (
                      <>
                        <rect x="12" y="28" width="32" height="16" rx="4" fill="#0E3A53" stroke="#38BDF8" strokeWidth="1.2" />
                        <rect x="56" y="10" width="42" height="22" rx="3" fill="#1E293B" stroke="#4F87FF" strokeWidth="1" />
                        <rect x="104" y="10" width="42" height="22" rx="3" fill="#1E293B" stroke="#10B981" strokeWidth="1" />
                        <rect x="56" y="40" width="42" height="22" rx="3" fill="#1E293B" stroke="#F59E0B" strokeWidth="1" />
                        <rect x="104" y="40" width="42" height="22" rx="3" fill="#1E293B" stroke="#A855F7" strokeWidth="1" />
                      </>
                    ) : tpl.structure === 'treetable' ? (
                      <>
                        <rect x="12" y="12" width="34" height="48" rx="3" fill="#0E3A53" stroke="#38BDF8" strokeWidth="1.2" />
                        <rect x="50" y="12" width="46" height="22" rx="2.5" fill="#1E293B" stroke="#4F87FF" strokeWidth="1" />
                        <rect x="100" y="12" width="46" height="22" rx="2.5" fill="#1E293B" stroke="#10B981" strokeWidth="1" />
                        <rect x="50" y="38" width="46" height="22" rx="2.5" fill="#1E293B" stroke="#F59E0B" strokeWidth="1" />
                        <rect x="100" y="38" width="46" height="22" rx="2.5" fill="#1E293B" stroke="#A855F7" strokeWidth="1" />
                      </>
                    ) : tpl.structure === 'brace-right' ? (
                      <>
                        <rect x="12" y="28" width="40" height="16" rx="4" fill="#0E3A53" stroke="#38BDF8" strokeWidth="1.2" />
                        <path d="M 56 36 C 68 36, 62 14, 78 14 M 56 36 C 68 36, 62 58, 78 58 M 56 36 H 78" fill="none" stroke="#38BDF8" strokeWidth="1.4" />
                        <rect x="82" y="9" width="62" height="10" rx="2.5" fill="#1E293B" stroke="#4F87FF" strokeWidth="1" />
                        <rect x="82" y="31" width="62" height="10" rx="2.5" fill="#1E293B" stroke="#10B981" strokeWidth="1" />
                        <rect x="82" y="53" width="62" height="10" rx="2.5" fill="#1E293B" stroke="#F59E0B" strokeWidth="1" />
                      </>
                    ) : (
                      <>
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
                      </>
                    )}
                  </svg>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-fg-primary group-hover:text-intent-info-fg truncate">
                    {tpl.title}
                  </div>
                  <div className="flex items-center justify-between text-ui-105 text-fg-muted tabular-nums">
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
