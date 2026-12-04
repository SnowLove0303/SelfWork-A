import React, { useState, useEffect, useRef } from 'react';
import {
  Terminal,
  Copy,
  Trash2,
  ArrowDown,
  Check,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  Clock,
  Sparkles,
  X,
} from 'lucide-react';
import { TelemetryLogEntry, TelemetryLogLevel } from '../../types/launcher.ts';

interface TelemetryPanelProps {
  logs: TelemetryLogEntry[];
  onClearLogs: () => void;
  onClose?: () => void;
}

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({ logs, onClearLogs, onClose }) => {
  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [filterLevel, setFilterLevel] = useState<'all' | TelemetryLogLevel>('all');
  const [copied, setCopied] = useState<boolean>(false);
  const logContainerRef = useRef<HTMLDivElement>(null);

  // 自动滚动到最新日志行
  useEffect(() => {
    if (autoScroll && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const filteredLogs = logs.filter((log) => {
    if (filterLevel === 'all') return true;
    return log.level === filterLevel;
  });

  const handleCopy = async () => {
    if (logs.length === 0) return;
    const text = logs
      .map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] [${l.target}] ${l.message}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (_e) {
      // 兼容非安全上下文
    }
  };

  const getLevelBadge = (level: TelemetryLogLevel) => {
    switch (level) {
      case 'info':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-[4px] text-[10px] bg-brand-subtle text-[#69aeee] border border-brand-border/50 shrink-0 whitespace-nowrap">
            <Info className="w-2.5 h-2.5 shrink-0" />
            INFO
          </span>
        );
      case 'success':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-[4px] text-[10px] bg-[#2f9952]/15 text-[#74bb8c] border border-[#2f9952]/30 shrink-0 whitespace-nowrap">
            <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
            OK
          </span>
        );
      case 'warn':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-[4px] text-[10px] bg-[#f27b13]/15 text-[#f6a762] border border-[#f27b13]/30 shrink-0 whitespace-nowrap">
            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
            WARN
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-[4px] text-[10px] bg-[#e53232]/15 text-[#f29999] border border-[#e53232]/30 shrink-0 whitespace-nowrap">
            <AlertCircle className="w-2.5 h-2.5 shrink-0" />
            ERR
          </span>
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-canvas-sidebar border-l border-border-default shadow-[inset_1px_0_0_rgba(235,244,255,0.05)] select-text min-w-0">
      {/* 终端顶部操作栏：严格对齐主工作区 h-[49px] 水平基线，筛选条分置次行防窄抽屉溢出 */}
      <div className="shrink-0 h-[49px] px-3 vk-header-bar border-b border-border-subtle flex items-center justify-between gap-2 bg-canvas-sidebar min-w-0">
        <div className="flex items-center gap-1.5 min-w-0 shrink">
          <Terminal className="w-3.5 h-3.5 text-[#7cc4ff] shrink-0" />
          <span className="text-[12.5px] font-semibold text-fg-primary tracking-tight whitespace-nowrap truncate">
            报文
          </span>
          <span className="text-[10.5px] tabular-nums px-1.5 py-0.2 rounded-[4px] bg-canvas-elevated border border-border-subtle text-fg-muted shrink-0">
            {logs.length}
          </span>
        </div>

        {/* 动作按钮组（280px 抽屉下始终完整可见） */}
        <div className="flex items-center gap-1 shrink-0 select-none">
          <button
            type="button"
            onClick={() => setAutoScroll((prev) => !prev)}
            title={autoScroll ? '已开启自动滚屏 (点击暂停)' : '已锁定滚屏 (点击开启)'}
            className={`h-6 w-6 rounded-[6px] border flex items-center justify-center transition-colors shrink-0 ${
              autoScroll
                ? 'bg-brand-subtle border-brand-border text-[#69aeee]'
                : 'vk-btn text-fg-muted'
            }`}
          >
            <ArrowDown className="w-3 h-3 shrink-0" />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={logs.length === 0}
            title="复制全部报文"
            className="h-6 w-6 rounded-[6px] vk-btn flex items-center justify-center shrink-0 disabled:opacity-40"
          >
            {copied ? (
              <Check className="w-3 h-3 text-[#52aa6f] shrink-0" />
            ) : (
              <Copy className="w-3 h-3 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={onClearLogs}
            disabled={logs.length === 0}
            title="清空报文"
            className="h-6 w-6 rounded-[6px] vk-btn hover:border-[#e95454]/35 hover:text-[#f29999] flex items-center justify-center shrink-0 disabled:opacity-40"
          >
            <Trash2 className="w-3 h-3 shrink-0" />
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="收起报文面板"
              className="h-6 w-6 rounded-[6px] vk-btn flex items-center justify-center shrink-0 ml-0.5"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* 日志级别内凹分段筛选条 */}
      <div className="shrink-0 px-3 py-2 border-b border-border-subtle bg-canvas-sidebar select-none">
        <div className="grid grid-cols-4 gap-0.5 vk-track p-0.5 rounded-[7px]">
          {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setFilterLevel(lvl === filterLevel ? 'all' : lvl)}
              className={`py-1 rounded-[5px] text-[10.5px] text-center transition-all whitespace-nowrap ${
                filterLevel === lvl
                  ? 'vk-seg-active text-fg-primary font-medium'
                  : 'border border-transparent text-fg-muted hover:text-fg-primary'
              }`}
            >
              {lvl === 'all' ? '全部' : lvl.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* 终端报文输出区域 */}
      <div
        ref={logContainerRef}
        className="flex-1 p-3 overflow-y-auto font-mono text-[11.5px] leading-relaxed space-y-2 select-text min-w-0 bg-canvas-inset/60"
      >
        {filteredLogs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-fg-muted gap-2.5 select-none font-sans">
            <div className="w-10 h-10 rounded-[10px] border border-border-default bg-canvas-elevated flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-fg-muted" />
            </div>
            <p className="text-xs text-fg-muted">暂无执行报文</p>
          </div>
        ) : (
          filteredLogs.map((log) => (
            <div
              key={log.id}
              className="group p-2 rounded-[6px] bg-canvas-elevated/40 hover:bg-canvas-elevated/80 transition-colors border border-border-subtle min-w-0"
            >
              <div className="flex items-center gap-2 mb-1 flex-wrap text-[10px]">
                <span className="text-fg-muted flex items-center gap-1 shrink-0 whitespace-nowrap tabular-nums">
                  <Clock className="w-2.5 h-2.5 shrink-0" />
                  {log.timestamp}
                </span>
                {getLevelBadge(log.level)}
                <span className="px-1.5 py-0.2 rounded-[4px] bg-canvas-card border border-border-subtle text-fg-secondary font-sans shrink-0 whitespace-nowrap">
                  {log.target}
                </span>
              </div>
              <pre className="text-fg-primary/90 whitespace-pre-wrap break-all font-mono leading-snug pl-2 border-l-2 border-border-emphasis min-w-0">
                {log.message}
              </pre>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
