import React, { useState } from 'react';
import { ColumnType } from '../../../types/docs.ts';
import { Type, Hash, Tag, Activity, CheckSquare, Calendar, X } from 'lucide-react';
import { Dialog, DialogContent } from '../../ui/Dialog.tsx';

interface AddColumnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (name: string, type: ColumnType) => void;
}

export const AddColumnModal: React.FC<AddColumnModalProps> = ({
  isOpen,
  onClose,
  onAdd,
}) => {
  const [name, setName] = useState('');
  const [type, setType] = useState<ColumnType>('text');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd(name.trim(), type);
    setName('');
    setType('text');
    onClose();
  };

  const TYPES: Array<{ type: ColumnType; label: string; desc: string; icon: React.ReactNode }> = [
    { type: 'text', label: '文本', desc: '纯文本段落或字符串', icon: <Type size={14} className="text-fg-muted" /> },
    { type: 'number', label: '数字', desc: '数值、金额或百分比', icon: <Hash size={14} className="text-intent-warning" /> },
    { type: 'status', label: '进度状态', desc: '待处理、进行中、已完成', icon: <Activity size={14} className="text-intent-success" /> },
    { type: 'select', label: '单选标签', desc: '自定义单选颜色标签', icon: <Tag size={14} className="text-brand-primary" /> },
    { type: 'checkbox', label: '复选框', desc: '布尔值勾选框', icon: <CheckSquare size={14} className="text-intent-violet" /> },
    { type: 'date', label: '日期', desc: '年月日时间戳', icon: <Calendar size={14} className="text-intent-danger" /> },
  ];

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        ariaTitle="添加新字段"
        hideCloseButton
        className="w-full max-w-sm rounded-modal vk-surface-modal p-5 text-fg-primary"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-fg-primary">添加新字段</h3>
          <button
            type="button"
            aria-label="关闭弹窗"
            onClick={onClose}
            className="p-1 text-fg-muted hover:text-fg-primary rounded-panel hover:bg-mist-hover cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs text-fg-secondary font-medium block mb-1.5">字段名称</label>
            <input
              type="text"
              placeholder="例如：优先级、负责人、估时..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              className="w-full vk-input rounded-panel px-3 py-2 text-xs text-fg-primary"
            />
          </div>

          <div>
            <label className="text-xs text-fg-secondary font-medium block mb-1.5">数据类型</label>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {TYPES.map((t) => (
                <button
                  key={t.type}
                  type="button"
                  onClick={() => setType(t.type)}
                  className={`w-full text-left flex items-center gap-3 p-2.5 rounded-surface border cursor-pointer transition-all ${
                    type === t.type
                      ? 'bg-brand-subtle border-brand-border text-fg-primary'
                      : 'bg-canvas-inset/60 border-border-subtle text-fg-secondary hover:bg-mist-hover'
                  }`}
                >
                  <div className="p-1.5 rounded-panel bg-canvas-elevated">{t.icon}</div>
                  <div className="flex-1 truncate">
                    <div className="text-xs font-medium">{t.label}</div>
                    <div className="text-ui-xs text-fg-muted truncate">{t.desc}</div>
                  </div>
                  {type === t.type && (
                    <div className="w-2 h-2 rounded-full bg-brand-primary" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-border-subtle">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs vk-btn rounded-panel cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-1.5 text-xs font-medium vk-btn-primary rounded-panel cursor-pointer"
            >
              确认添加
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
