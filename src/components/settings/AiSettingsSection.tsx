import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
} from 'lucide-react';
import type {
  DocsAiAuditEntry,
  DocsAiConfigInput,
  DocsAiConfigPublic,
  DocsAiModelInfo,
} from '../../types/docsAi.ts';
import {
  AI_ERROR_LABELS,
  DOCS_AI_CONFIG_EVENT,
  DOCS_AI_DEFAULT_CONFIG,
  DOCS_AI_PROVIDERS,
  resolveProviderPreset,
} from '../docs/ai/docsAiCatalog.ts';
import {
  DocsAiGatewayError,
  getAiConfig,
  listAiModels,
  parseGatewayError,
  saveAiConfig,
  testAiConnection,
} from '../../services/docsAiGateway.ts';
import {
  clearAiAudit,
  clearAiSessions,
  loadAiAudit,
  loadAiSessions,
} from '../../services/docsAiStore.ts';
import {
  DOCS_AI_AUTO_APPLY_OPT_IN_NOTE,
  DOCS_AI_MAX_CUSTOM_INSTRUCTIONS_CHARS,
  DOCS_AI_SKILL_TEMPLATES,
  resolveModelHint,
  resolveSkillTemplate,
  sanitizeCustomInstructions,
} from '../docs/ai/docsAiPolicies.ts';

interface FeedbackState {
  kind: 'ok' | 'error' | 'info';
  message: string;
}

const INPUT_CLASS =
  'w-full vk-input rounded-control px-2.5 py-1.5 text-ui-sm text-fg-primary outline-none transition-colors';
const CARD_CLASS = 'p-3.5 rounded-surface bg-canvas-inset/70 border border-border-subtle space-y-3';

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (err) {
    console.warn('[AiSettingsSection] formatTime failed:', err);
    return '';
  }
}

export const AiSettingsSection: React.FC = () => {
  const [config, setConfig] = useState<DocsAiConfigPublic | null>(null);
  const [providerPreset, setProviderPreset] = useState(DOCS_AI_DEFAULT_CONFIG.providerPreset);
  const [baseUrl, setBaseUrl] = useState(DOCS_AI_DEFAULT_CONFIG.baseUrl);
  const [model, setModel] = useState(DOCS_AI_DEFAULT_CONFIG.model);
  const [apiKey, setApiKey] = useState('');
  const [temperature, setTemperature] = useState(String(DOCS_AI_DEFAULT_CONFIG.temperature));
  const [maxTokens, setMaxTokens] = useState(String(DOCS_AI_DEFAULT_CONFIG.maxTokens));
  const [timeoutMs, setTimeoutMs] = useState(String(DOCS_AI_DEFAULT_CONFIG.timeoutMs));
  const [autoApplyLowRisk, setAutoApplyLowRisk] = useState(DOCS_AI_DEFAULT_CONFIG.autoApplyLowRisk);
  const [customInstructions, setCustomInstructions] = useState('');
  const [skillTemplateId, setSkillTemplateId] = useState('');
  const [models, setModels] = useState<DocsAiModelInfo[]>([]);
  const [audit, setAudit] = useState<DocsAiAuditEntry[]>(() => loadAiAudit());
  const [sessionCount, setSessionCount] = useState(() => loadAiSessions().length);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [saving, setSaving] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loading, setLoading] = useState(true);

  const persistFieldFromConfig = useCallback((next: DocsAiConfigPublic) => {
    setConfig(next);
    setProviderPreset(next.providerPreset || DOCS_AI_DEFAULT_CONFIG.providerPreset);
    setBaseUrl(next.baseUrl || DOCS_AI_DEFAULT_CONFIG.baseUrl);
    setModel(next.model || '');
    setTemperature(String(next.temperature));
    setMaxTokens(String(next.maxTokens));
    setTimeoutMs(String(next.timeoutMs));
    setAutoApplyLowRisk(next.autoApplyLowRisk === true);
    setCustomInstructions(sanitizeCustomInstructions(next.customInstructions || ''));
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const cfg = await getAiConfig();
        if (!active) return;
        persistFieldFromConfig(cfg);
      } catch (err) {
        if (!active) return;
        const parsed = parseGatewayError(err);
        setFeedback({ kind: 'error', message: AI_ERROR_LABELS[parsed.code] || parsed.message });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [persistFieldFromConfig]);

  const syncAuditAndSessions = useCallback(() => {
    setAudit(loadAiAudit());
    setSessionCount(loadAiSessions().length);
  }, []);

  const handleSelectPreset = (presetId: string) => {
    setProviderPreset(presetId);
    const preset = resolveProviderPreset(presetId);
    if (preset.baseUrl) {
      setBaseUrl(preset.baseUrl);
    }
    setFeedback(null);
  };

  const buildConfigInput = (): DocsAiConfigInput | null => {
    const trimmedUrl = baseUrl.trim();
    if (!trimmedUrl) {
      setFeedback({ kind: 'error', message: '请填写 Base URL' });
      return null;
    }
    const parsedTemp = Number(temperature);
    const parsedMaxTokens = Number(maxTokens);
    const parsedTimeout = Number(timeoutMs);
    const input: DocsAiConfigInput = {
      providerPreset,
      baseUrl: trimmedUrl,
      model: model.trim(),
      temperature: Number.isFinite(parsedTemp)
        ? Math.max(0, Math.min(2, parsedTemp))
        : DOCS_AI_DEFAULT_CONFIG.temperature,
      maxTokens: Number.isFinite(parsedMaxTokens)
        ? Math.max(128, Math.min(32768, Math.floor(parsedMaxTokens)))
        : DOCS_AI_DEFAULT_CONFIG.maxTokens,
      timeoutMs: Number.isFinite(parsedTimeout)
        ? Math.max(5000, Math.min(180000, Math.floor(parsedTimeout)))
        : DOCS_AI_DEFAULT_CONFIG.timeoutMs,
      autoApplyLowRisk,
      defaultLanguage: config?.defaultLanguage || DOCS_AI_DEFAULT_CONFIG.defaultLanguage,
      customInstructions: sanitizeCustomInstructions(customInstructions),
    };
    if (apiKey.trim()) {
      input.apiKey = apiKey.trim();
    }
    return input;
  };

  const persistCurrentForm = async (input: DocsAiConfigInput): Promise<DocsAiConfigPublic> => {
    const next = await saveAiConfig(input);
    setApiKey('');
    persistFieldFromConfig(next);
    window.dispatchEvent(new CustomEvent(DOCS_AI_CONFIG_EVENT));
    syncAuditAndSessions();
    return next;
  };

  const handleSave = async () => {
    if (saving) return;
    const input = buildConfigInput();
    if (!input) return;
    const pickedModel = input.model;
    setSaving(true);
    setFeedback(null);
    try {
      const next = await persistCurrentForm(input);
      setFeedback({
        kind: 'ok',
        message: next.hasApiKey
          ? pickedModel
            ? '已保存配置，API Key 已安全存储'
            : '已保存配置，API Key 已安全存储（模型 ID 可稍后拉取选择）'
          : '已保存配置（尚未设置 API Key）',
      });
    } catch (err) {
      const parsed = parseGatewayError(err);
      const label = AI_ERROR_LABELS[parsed.code] || parsed.code;
      setFeedback({ kind: 'error', message: `${label}：${parsed.message}` });
    } finally {
      setSaving(false);
    }
  };

  const handleClearApiKey = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const next = await saveAiConfig({ clearApiKey: true });
      setApiKey('');
      persistFieldFromConfig(next);
      window.dispatchEvent(new CustomEvent(DOCS_AI_CONFIG_EVENT));
      setFeedback({ kind: 'ok', message: '已清除已保存的 API Key' });
    } catch (err) {
      const parsed = parseGatewayError(err);
      setFeedback({ kind: 'error', message: parsed.message });
    } finally {
      setSaving(false);
    }
  };

  const handleFetchModels = async () => {
    if (fetchingModels) return;
    const input = buildConfigInput();
    if (!input) return;
    setFetchingModels(true);
    setFeedback(null);
    try {
      await persistCurrentForm(input);
      const list = await listAiModels();
      setModels(list);
      setFeedback(
        list.length > 0
          ? { kind: 'ok', message: `已拉取 ${list.length} 个模型，点击模型 ID 快速填入` }
          : { kind: 'info', message: '模型列表为空，请手动填写模型 ID' }
      );
    } catch (err) {
      const parsed = parseGatewayError(err);
      const label = AI_ERROR_LABELS[parsed.code] || parsed.code;
      setFeedback({ kind: 'error', message: `${label}：${parsed.message}` });
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    if (testing) return;
    const input = buildConfigInput();
    if (!input) return;
    setTesting(true);
    setFeedback(null);
    try {
      await persistCurrentForm(input);
      const result = await testAiConnection();
      if (result.ok) {
        setFeedback({
          kind: 'ok',
          message: `连接成功 · ${result.latencyMs}ms · ${result.modelCount} 个模型`,
        });
      } else {
        const label = result.errorCode ? AI_ERROR_LABELS[result.errorCode] || result.errorCode : '连接失败';
        setFeedback({
          kind: 'error',
          message: `${label}${result.message ? `：${result.message}` : ''}`,
        });
      }
    } catch (err) {
      const label = err instanceof DocsAiGatewayError ? AI_ERROR_LABELS[err.code] || err.code : '连接失败';
      const message = err instanceof DocsAiGatewayError ? err.message : String(err);
      setFeedback({ kind: 'error', message: `${label}：${message}` });
    } finally {
      setTesting(false);
    }
  };

  const handleClearAudit = () => {
    clearAiAudit();
    setAudit([]);
    setFeedback({ kind: 'ok', message: '已清空 AI 操作记录' });
  };

  const handleClearSessions = () => {
    clearAiSessions();
    setSessionCount(0);
    setFeedback({ kind: 'ok', message: '已清空 AI 历史会话' });
  };

  const handleApplySkillTemplate = () => {
    const tpl = resolveSkillTemplate(skillTemplateId);
    if (!tpl) {
      setFeedback({ kind: 'info', message: '请先选择技能模板' });
      return;
    }
    const merged = sanitizeCustomInstructions(
      customInstructions ? `${customInstructions}\n\n${tpl.prompt}` : tpl.prompt
    );
    setCustomInstructions(merged);
    setFeedback({ kind: 'ok', message: `已填入技能模板「${tpl.name}」，保存配置后生效` });
  };

  return (
    <div data-testid="ai-settings-section" data-settings-section="ai" className="space-y-4">
      {feedback && (
        <div
          data-testid="ai-settings-status"
          className={`px-3 py-2 rounded-panel text-ui-sm border ${
            feedback.kind === 'ok'
              ? 'bg-intent-success-bg border-intent-success-border text-intent-success-fg'
              : feedback.kind === 'error'
                ? 'bg-intent-danger-bg border-intent-danger-border text-intent-danger-fg'
                : 'bg-brand-subtle border-brand-border text-fg-secondary'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* 模型与连接 */}
      <section className={CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles size={14} className="text-brand-sky shrink-0" />
            <h3 className="text-ui font-medium text-fg-primary truncate">模型与连接</h3>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-ui-2xs font-mono shrink-0 border ${
              config?.hasApiKey
                ? 'bg-intent-success-bg border-intent-success-border text-intent-success-fg'
                : 'bg-canvas-elevated border-border-default text-fg-muted'
            }`}
            data-testid="ai-settings-key-status"
          >
            {loading ? '读取中' : config?.hasApiKey ? '已保存 API Key' : '未设置 API Key'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {DOCS_AI_PROVIDERS.map((preset) => {
            const active = providerPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`ai-settings-preset-${preset.id}`}
                onClick={() => handleSelectPreset(preset.id)}
                title={preset.description}
                className={`px-2.5 py-2 rounded-panel border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-brand-subtle border-brand-border text-fg-primary'
                    : 'bg-canvas-default/70 border-border-subtle text-fg-secondary hover:border-border-emphasis hover:text-fg-primary'
                }`}
              >
                <div className="text-ui-sm font-medium truncate">{preset.label}</div>
                <div className="text-ui-2xs text-fg-muted truncate mt-0.5">{preset.description}</div>
              </button>
            );
          })}
        </div>

        <label className="block space-y-1">
          <span className="text-ui-xs text-fg-secondary">Base URL</span>
          <input
            data-testid="ai-settings-base-url"
            type="text"
            value={baseUrl}
            spellCheck={false}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://opencode.ai/zen/go/v1"
            className={INPUT_CLASS}
          />
        </label>

        <label className="block space-y-1">
          <span className="text-ui-xs text-fg-secondary flex items-center gap-1.5">
            <KeyRound size={11} className="text-fg-muted" />
            API Key
          </span>
          <div className="flex items-center gap-1.5">
            <input
              data-testid="ai-settings-api-key"
              type="password"
              value={apiKey}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={config?.hasApiKey ? '已保存，留空保持不变' : '输入 API Key'}
              className={INPUT_CLASS}
            />
            {config?.hasApiKey && (
              <button
                type="button"
                data-testid="ai-settings-clear-key"
                disabled={saving}
                onClick={() => void handleClearApiKey()}
                className="h-8 px-2.5 rounded-control vk-btn text-ui-xs shrink-0 cursor-pointer disabled:opacity-50"
              >
                清除
              </button>
            )}
          </div>
          <span className="block text-ui-2xs text-fg-muted">
            密钥仅保存在本机凭据存储，不写入页面存储或日志。
          </span>
        </label>

        <label className="block space-y-1">
          <span className="text-ui-xs text-fg-secondary">模型 ID</span>
          <div className="flex items-center gap-1.5">
            <input
              data-testid="ai-settings-model"
              type="text"
              value={model}
              spellCheck={false}
              onChange={(e) => setModel(e.target.value)}
              placeholder={resolveProviderPreset(providerPreset).placeholderModel}
              className={INPUT_CLASS}
            />
            <button
              type="button"
              data-testid="ai-settings-fetch-models"
              disabled={fetchingModels}
              onClick={() => void handleFetchModels()}
              className="h-8 px-2.5 rounded-control vk-btn text-ui-xs flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={11} className={fetchingModels ? 'animate-spin' : ''} />
              <span>拉取模型</span>
            </button>
          </div>
          <span className="block text-ui-2xs text-fg-muted">
            模型 ID 可稍后填写：直接点拉取模型也可以，拉取/测试会自动保存当前填写的 API Key 与 Base URL。
          </span>
        </label>

        {(() => {
          const hint = resolveModelHint(providerPreset);
          return (
            <div
              data-testid="ai-settings-model-hints"
              className="rounded-control border border-border-subtle bg-canvas-default/60 px-2.5 py-2 space-y-1.5"
            >
              <div className="text-ui-2xs text-fg-muted leading-relaxed">{hint.note}</div>
              <div className="flex flex-wrap items-center gap-1">
                {hint.recommended && (
                  <button
                    type="button"
                    data-testid="ai-settings-model-hint-recommended"
                    onClick={() => {
                      setModel(hint.recommended);
                      setFeedback(null);
                    }}
                    className="px-1.5 py-0.5 rounded-micro border border-brand-border bg-brand-subtle text-ui-2xs font-mono text-fg-primary hover:border-border-emphasis cursor-pointer"
                  >
                    推荐：{hint.recommended}
                  </button>
                )}
                {hint.examples
                  .filter((ex) => ex !== hint.recommended)
                  .map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      data-testid="ai-settings-model-hint-example"
                      data-model={ex}
                      onClick={() => {
                        setModel(ex);
                        setFeedback(null);
                      }}
                      className="px-1.5 py-0.5 rounded-micro border border-border-subtle bg-canvas-inset text-ui-2xs font-mono text-fg-secondary hover:text-fg-primary hover:border-border-emphasis cursor-pointer"
                    >
                      {ex}
                    </button>
                  ))}
              </div>
            </div>
          );
        })()}

        {models.length > 0 && (
          <div className="space-y-1" data-testid="ai-settings-model-list">
            <div className="text-ui-2xs text-fg-muted">可选模型（{models.length}）</div>
            <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1">
              {models.slice(0, 40).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid="ai-model-option"
                  onClick={() => {
                    setModel(m.id);
                    setFeedback(null);
                  }}
                  className={`px-1.5 py-0.5 rounded-micro border text-ui-2xs font-mono transition-colors cursor-pointer ${
                    model === m.id
                      ? 'bg-brand-subtle border-brand-border text-fg-primary'
                      : 'bg-canvas-default/70 border-border-subtle text-fg-secondary hover:text-fg-primary'
                  }`}
                >
                  {m.id}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          <button
            type="button"
            data-testid="ai-settings-save"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-3 h-8 rounded-control vk-btn-primary text-ui-sm font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
            <span>保存配置</span>
          </button>
          <button
            type="button"
            data-testid="ai-settings-test"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="px-2.5 h-8 rounded-control vk-btn text-ui-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Wifi size={12} className={testing ? 'animate-pulse' : ''} />
            <span>测试连接</span>
          </button>
        </div>
      </section>

      {/* 确认与风险策略 */}
      <section className={CARD_CLASS}>
        <div className="flex items-center gap-2">
          <ShieldCheck size={14} className="text-intent-success shrink-0" />
          <h3 className="text-ui font-medium text-fg-primary">确认与安全策略</h3>
        </div>

        <div className="flex items-start gap-2.5">
          <input
            data-testid="ai-settings-auto-apply"
            type="checkbox"
            checked={autoApplyLowRisk}
            onChange={(e) => setAutoApplyLowRisk(e.target.checked)}
            className="mt-0.5 accent-sky-500 cursor-pointer"
          />
          <span className="space-y-0.5">
            <span className="block text-ui-sm text-fg-primary">低风险修改自动应用</span>
            <span className="block text-ui-2xs text-fg-muted leading-relaxed">
              仅自动应用低风险提案（保留撤回与审计）；中、高风险操作仍需确认。
            </span>
          </span>
        </div>
        <div
          data-testid="ai-settings-auto-apply-warning"
          className="px-2.5 py-2 rounded-control border border-border-subtle bg-canvas-default/60 text-ui-2xs text-fg-muted leading-relaxed"
        >
          {DOCS_AI_AUTO_APPLY_OPT_IN_NOTE}
        </div>

        <details className="pt-2 border-t border-border-subtle">
          <summary className="text-ui-xs text-fg-secondary cursor-pointer select-none">高级参数</summary>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            <label className="space-y-1">
              <span className="text-ui-2xs text-fg-muted">Temperature</span>
              <input
                data-testid="ai-settings-temperature"
                type="number"
                step="0.1"
                min="0"
                max="2"
                value={temperature}
                onChange={(e) => setTemperature(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-ui-2xs text-fg-muted">最大 Tokens</span>
              <input
                data-testid="ai-settings-max-tokens"
                type="number"
                step="128"
                min="128"
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-ui-2xs text-fg-muted">超时 (ms)</span>
              <input
                data-testid="ai-settings-timeout"
                type="number"
                step="1000"
                min="5000"
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
          </div>
        </details>
      </section>

      {/* AI 行为与技能模板 */}
      <section className={CARD_CLASS}>
        <h3 className="text-ui font-medium text-fg-primary">AI 行为与技能模板</h3>
        <label className="block space-y-1">
          <span className="text-ui-xs text-fg-secondary flex items-center justify-between gap-2">
            <span>自定义指令（附加到系统提示）</span>
            <span className="font-mono text-ui-2xs text-fg-muted tabular-nums">
              {customInstructions.length}/{DOCS_AI_MAX_CUSTOM_INSTRUCTIONS_CHARS}
            </span>
          </span>
          <textarea
            data-testid="ai-settings-custom-instructions"
            rows={3}
            maxLength={DOCS_AI_MAX_CUSTOM_INSTRUCTIONS_CHARS}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="例如：回答尽量简洁；涉及科研记录时保留原始数据编号…"
            className="w-full resize-y vk-input rounded-panel px-2.5 py-2 text-ui-sm text-fg-primary placeholder-fg-muted outline-none"
          />
          <span className="block text-ui-2xs text-fg-muted">
            仅随请求发送给已配置的模型服务，不会写入日志或会话存储。
          </span>
        </label>
        <div className="space-y-1">
          <span className="text-ui-xs text-fg-secondary">技能模板</span>
          <div className="flex items-center gap-1.5">
            <select
              data-testid="ai-settings-skill-template"
              value={skillTemplateId}
              onChange={(e) => setSkillTemplateId(e.target.value)}
              className="flex-1 min-w-0 h-8 vk-input rounded-control px-2 text-ui-sm text-fg-primary outline-none"
            >
              <option value="">选择技能模板…</option>
              {DOCS_AI_SKILL_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} — {tpl.description}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="ai-settings-apply-template"
              disabled={!skillTemplateId}
              onClick={handleApplySkillTemplate}
              className="h-8 px-2.5 rounded-control vk-btn text-ui-xs shrink-0 cursor-pointer disabled:opacity-40"
            >
              填入指令
            </button>
          </div>
          <span className="block text-ui-2xs text-fg-muted">
            将模板内容追加到自定义指令，可继续编辑；点击“保存配置”后生效。
          </span>
        </div>
      </section>

      {/* 最近 AI 操作记录与历史数据 */}
      <section className={CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-ui font-medium text-fg-primary">最近 AI 操作记录</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="ai-settings-clear-sessions"
              onClick={handleClearSessions}
              className="px-2 py-1 rounded-control vk-btn text-ui-2xs flex items-center gap-1 cursor-pointer"
              title="清空本机保存的 AI 会话历史"
            >
              <Trash2 size={10} />
              <span>清空会话（{sessionCount}）</span>
            </button>
            <button
              type="button"
              data-testid="ai-settings-clear-audit"
              onClick={handleClearAudit}
              className="px-2 py-1 rounded-control vk-btn text-ui-2xs flex items-center gap-1 cursor-pointer"
              title="清空 AI 操作审计记录"
            >
              <Trash2 size={10} />
              <span>清空记录</span>
            </button>
          </div>
        </div>

        {audit.length === 0 ? (
          <div className="text-ui-xs text-fg-muted py-3 text-center">暂无 AI 操作记录</div>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto" data-testid="ai-settings-audit-list">
            {audit.slice(0, 12).map((entry) => (
              <div
                key={entry.id}
                className="px-2.5 py-1.5 rounded-control bg-canvas-default/70 border border-border-subtle flex items-center justify-between gap-2 text-ui-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-ui-2xs text-intent-info-fg shrink-0">{entry.action}</span>
                    <span className="text-fg-secondary truncate">{entry.summary}</span>
                  </div>
                  <div className="text-ui-2xs text-fg-muted truncate">
                    {entry.actor}
                    {entry.risk ? ` · ${entry.risk}` : ''}
                  </div>
                </div>
                <span className="text-ui-2xs font-mono tabular-nums text-fg-muted shrink-0">
                  {formatTime(entry.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
