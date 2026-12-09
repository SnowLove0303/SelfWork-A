import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Lock,
  Network,
  RefreshCw,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import type { AgentAuditLogEntry } from '../../types/mindmapCapability.ts';
import {
  getLocalApiStatus,
  listAgentAuditLogs,
  setLocalApiReadOnly,
  type LocalApiStatusInfo,
} from '../../services/db.ts';
import { MINDMAP_CAPABILITY_GRAPH } from '../mindmap/mindmapCapabilityGraph.ts';
import { getCapabilityOverview } from '../mindmap/capabilityGraphEngine.ts';

interface McpSettingsSectionProps {
  onGenerateCapabilityGraphMap: () => void;
  onStatusLoaded?: (status: LocalApiStatusInfo) => void;
}

export const McpSettingsSection: React.FC<McpSettingsSectionProps> = ({
  onGenerateCapabilityGraphMap,
  onStatusLoaded,
}) => {
  const [status, setStatus] = useState<LocalApiStatusInfo | null>(null);
  const [logs, setLogs] = useState<AgentAuditLogEntry[]>([]);
  const [transportTab, setTransportTab] = useState<'stdio' | 'http'>('stdio');
  const [copied, setCopied] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const overview = useMemo(() => getCapabilityOverview(MINDMAP_CAPABILITY_GRAPH), []);

  const mcpSnippet = useMemo(() => {
    if (transportTab === 'http') {
      return `# 启动 Streamable HTTP MCP 服务（自动生成回环 Bearer Token）\nnode "<SELFWORK_REPO_DIR>/mcp-server/index.ts" --http --port 17322`;
    }
    return JSON.stringify(
      {
        mcpServers: {
          'selfwork-mindmap': {
            command: 'node',
            args: ['<SELFWORK_REPO_DIR>/mcp-server/index.ts'],
          },
        },
      },
      null,
      2,
    );
  }, [transportTab]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const [st, audit] = await Promise.all([
        getLocalApiStatus(),
        listAgentAuditLogs(undefined, 25),
      ]);
      if (!mountedRef.current) return;
      setStatus(st);
      setLogs(audit);
      onStatusLoaded?.(st);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '读取本地 API 状态失败');
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, [onStatusLoaded]);

  useEffect(() => {
    setCopied(false);
    void refresh();
  }, [refresh]);

  const handleToggleReadOnly = useCallback(async () => {
    if (!status) return;
    setToggling(true);
    setErrorMsg(null);
    try {
      const next = await setLocalApiReadOnly(!status.readOnly);
      if (!mountedRef.current) return;
      setStatus(next);
      onStatusLoaded?.(next);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '切换只读状态失败');
    } finally {
      if (mountedRef.current) setToggling(false);
    }
  }, [status, onStatusLoaded]);

  const handleCopyConfig = useCallback(async () => {
    setErrorMsg(null);
    try {
      await navigator.clipboard.writeText(mcpSnippet);
      if (!mountedRef.current) return;
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      if (!mountedRef.current) return;
      setCopied(false);
      setErrorMsg('无法写入系统剪贴板，请直接选中上方配置手动复制。');
    }
  }, [mcpSnippet]);

  return (
    <div
      data-testid="mindmap-agent-mcp-modal"
      data-settings-section="mcp"
      className="space-y-4"
    >
      {/* 概览徽章与手动刷新 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-sky-500/15 text-sky-300 border border-sky-400/30">
          {overview.totalDomains} 域 · {overview.totalOperations} 能力 ·{' '}
          {overview.distinctMcpTools.length} MCP Tools
        </span>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="h-7 px-2.5 rounded-[6px] text-xs vk-btn-ghost flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          title="刷新本地服务与审计日志"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>刷新状态</span>
        </button>
      </div>

      {errorMsg && (
        <div className="px-3 py-2 rounded-lg text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20">
          {errorMsg}
        </div>
      )}

      {/* 状态卡 + 能力图谱导图卡 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-[10px] bg-canvas-inset/70 border border-border-subtle space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-fg-primary flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>本地 HTTP 桥接服务</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono shrink-0 ${
                status?.running
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border border-white/10'
              }`}
            >
              {status?.running ? `ONLINE :${status.port}` : 'OFFLINE WAL 模式'}
            </span>
          </div>
          <div className="text-[11px] text-fg-muted font-mono space-y-0.5">
            <div>
              Endpoint: http://{status?.host ?? '127.0.0.1'}:{status?.port ?? 17321}
            </div>
            <div>Revision: #{status?.revision ?? 0}</div>
          </div>
          <button
            type="button"
            data-testid="settings-mcp-readonly-btn"
            disabled={toggling || !status}
            onClick={() => void handleToggleReadOnly()}
            className={`w-full px-2.5 py-1.5 rounded-[7px] text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${
              status?.readOnly
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200 hover:bg-amber-500/30'
                : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
            }`}
          >
            {status?.readOnly ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>当前只读锁定（点击解除）</span>
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5" />
                <span>允许 Agent 写入（点击切为只读）</span>
              </>
            )}
          </button>
        </div>

        <div className="p-3.5 rounded-[10px] bg-canvas-inset/70 border border-border-subtle flex flex-col justify-between gap-2.5">
          <div>
            <div className="text-xs font-medium text-fg-primary flex items-center gap-1.5">
              <Network className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>可视化能力图谱 (Capability Graph)</span>
            </div>
            <p className="text-[11px] text-fg-muted mt-1.5 leading-relaxed">
              将玄枢思维导图全部 {overview.totalDomains} 大能力域与 {overview.totalOperations}{' '}
              项原子操作一键生成为可交互浏览导图。
            </p>
          </div>
          <button
            type="button"
            data-testid="mindmap-generate-graph-map-btn"
            onClick={onGenerateCapabilityGraphMap}
            className="w-full px-3 py-1.5 rounded-[7px] bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Network className="w-3.5 h-3.5" />
            <span>一键生成能力图谱导图</span>
          </button>
        </div>
      </div>

      {/* MCP 客户端接入配置（stdio / HTTP） */}
      <div className="p-3.5 rounded-[10px] bg-canvas-inset/70 border border-border-subtle space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-fg-primary">MCP 客户端配置</span>
            <div className="flex rounded-[6px] vk-track p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setTransportTab('stdio');
                  setCopied(false);
                }}
                className={`px-2 py-0.5 rounded-[4px] transition-colors cursor-pointer ${
                  transportTab === 'stdio'
                    ? 'vk-seg-active text-fg-primary font-medium'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                Stdio JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setTransportTab('http');
                  setCopied(false);
                }}
                className={`px-2 py-0.5 rounded-[4px] transition-colors cursor-pointer ${
                  transportTab === 'http'
                    ? 'vk-seg-active text-fg-primary font-medium'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                HTTP 模式
              </button>
            </div>
          </div>

          <button
            type="button"
            data-testid="mindmap-copy-mcp-config-btn"
            onClick={() => void handleCopyConfig()}
            className="px-2.5 py-1 rounded-[6px] bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? '已复制' : '复制配置'}</span>
          </button>
        </div>
        <pre className="p-2.5 rounded-[7px] bg-black/50 border border-white/10 text-[11px] font-mono text-slate-300 overflow-x-auto select-text">
          {mcpSnippet}
        </pre>
      </div>

      {/* 最近 Agent 操作审计日志 */}
      <div className="p-3.5 rounded-[10px] bg-canvas-inset/70 border border-border-subtle space-y-2">
        <div className="text-xs font-medium text-fg-primary">最近 Agent 操作审计记录</div>
        {logs.length === 0 ? (
          <div className="text-[11px] text-fg-muted py-3 text-center">暂无 Agent 写入记录</div>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="px-2.5 py-1.5 rounded-[6px] bg-canvas-default/70 border border-white/5 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0 flex-1 flex items-center gap-2">
                  <span className="font-mono text-sky-300 shrink-0">{entry.tool}</span>
                  <span className="text-fg-secondary truncate">{entry.summary}</span>
                </div>
                <span className="text-[10px] font-mono text-fg-muted shrink-0">
                  {entry.opCount} ops · rev #{entry.revision}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
