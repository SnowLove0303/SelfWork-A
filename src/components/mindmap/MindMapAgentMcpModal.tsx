import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Lock,
  Network,
  RefreshCw,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import type { AgentAuditLogEntry } from '../../types/mindmapCapability.ts';
import {
  getLocalApiStatus,
  listAgentAuditLogs,
  setLocalApiReadOnly,
  type LocalApiStatusInfo,
} from '../../services/db.ts';
import { MINDMAP_CAPABILITY_GRAPH } from './mindmapCapabilityGraph.ts';
import { getCapabilityOverview } from './capabilityGraphEngine.ts';

interface MindMapAgentMcpModalProps {
  open: boolean;
  activeDocId: string | null;
  onGenerateCapabilityGraphMap: () => void;
  onClose: () => void;
}

export const MindMapAgentMcpModal: React.FC<MindMapAgentMcpModalProps> = ({
  open,
  activeDocId,
  onGenerateCapabilityGraphMap,
  onClose,
}) => {
  const [status, setStatus] = useState<LocalApiStatusInfo | null>(null);
  const [logs, setLogs] = useState<AgentAuditLogEntry[]>([]);
  const [copied, setCopied] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const overview = useMemo(() => getCapabilityOverview(MINDMAP_CAPABILITY_GRAPH), []);

  const mcpSnippet = useMemo(
    () =>
      JSON.stringify(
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
      ),
    [],
  );

  const refresh = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [st, audit] = await Promise.all([
        getLocalApiStatus(),
        listAgentAuditLogs(activeDocId ?? undefined, 25),
      ]);
      setStatus(st);
      setLogs(audit);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '读取本地 API 状态失败');
    }
  }, [activeDocId]);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    void refresh();
  }, [open, refresh]);

  const handleToggleReadOnly = useCallback(async () => {
    if (!status) return;
    setToggling(true);
    setErrorMsg(null);
    try {
      const next = await setLocalApiReadOnly(!status.readOnly);
      setStatus(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '切换只读状态失败');
    } finally {
      setToggling(false);
    }
  }, [status]);

  const handleCopyConfig = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(mcpSnippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }, [mcpSnippet]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      data-testid="mindmap-agent-mcp-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[84vh] flex flex-col rounded-xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-slate-950/80">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-sky-400" />
            <span className="text-sm font-semibold text-white">Agent MCP 与能力图谱中心</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-sky-500/15 text-sky-300 border border-sky-400/30">
              {overview.totalDomains} 域 · {overview.totalOperations} 能力 · {overview.distinctMcpTools.length} MCP Tools
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void refresh()}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
              title="刷新状态"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
              title="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div className="px-3 py-2 rounded-lg text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20">
              {errorMsg}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-slate-950/70 border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>本地 HTTP 桥接服务</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                    status?.running
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border border-white/10'
                  }`}
                >
                  {status?.running ? `ONLINE :${status.port}` : 'OFFLINE WAL 模式'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono space-y-0.5">
                <div>Endpoint: http://{status?.host ?? '127.0.0.1'}:{status?.port ?? 17321}</div>
                <div>Revision: #{status?.revision ?? 0}</div>
              </div>
              <button
                type="button"
                disabled={toggling}
                onClick={() => void handleToggleReadOnly()}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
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

            <div className="p-3 rounded-lg bg-slate-950/70 border border-white/10 flex flex-col justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
                  <Network className="w-3.5 h-3.5 text-amber-400" />
                  <span>可视化能力图谱 (Capability Graph)</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  将玄枢思维导图全部 {overview.totalDomains} 大能力域与 {overview.totalOperations} 项原子能力一键生成为可浏览导图。
                </p>
              </div>
              <button
                type="button"
                data-testid="mindmap-generate-graph-map-btn"
                onClick={() => {
                  onGenerateCapabilityGraphMap();
                  onClose();
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
              >
                <Network className="w-3.5 h-3.5" />
                <span>一键生成能力图谱导图</span>
              </button>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-950/70 border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-200">
                MCP 客户端配置（Antigravity / Claude Code / Codex）
              </span>
              <button
                type="button"
                data-testid="mindmap-copy-mcp-config-btn"
                onClick={() => void handleCopyConfig()}
                className="px-2.5 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-[11px] flex items-center gap-1 transition-colors"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? '已复制' : '复制 mcp_config.json'}</span>
              </button>
            </div>
            <pre className="p-2.5 rounded-md bg-black/50 border border-white/5 text-[11px] font-mono text-slate-300 overflow-x-auto">
              {mcpSnippet}
            </pre>
          </div>

          <div className="p-3 rounded-lg bg-slate-950/70 border border-white/10 space-y-2">
            <div className="text-xs font-medium text-slate-200">最近 Agent 操作审计记录</div>
            {logs.length === 0 ? (
              <div className="text-[11px] text-slate-500 py-3 text-center">
                暂无 Agent 写入记录
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-2.5 py-1.5 rounded bg-slate-900/80 border border-white/5 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-sky-300 mr-2">{entry.tool}</span>
                      <span className="text-slate-300 truncate">{entry.summary}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">
                      {entry.opCount} ops · rev #{entry.revision}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
