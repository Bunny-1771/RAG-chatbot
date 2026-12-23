import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Loader2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  LLMProviderId,
  ProviderHealth,
  RAGSettings,
  SettingsResponse,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSettingsUpdated: (settings: RAGSettings) => void;
}

export function SettingsModal({ isOpen, onClose, onSettingsUpdated }: SettingsModalProps) {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [draft, setDraft] = useState<RAGSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<LLMProviderId | null>(null);
  const [testMessages, setTestMessages] = useState<
    Partial<Record<LLMProviderId, { ok: boolean; message: string }>>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);
    setSavedNotice(false);
    api
      .getSettings()
      .then((res) => {
        setData(res);
        setDraft(res.settings);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load settings.'))
      .finally(() => setLoading(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const moveFallback = (providerId: LLMProviderId, direction: -1 | 1) => {
    if (!draft) return;
    const order = [...draft.fallbackOrder];
    const idx = order.indexOf(providerId);
    if (idx === -1) return;
    const target = idx + direction;
    if (target < 0 || target >= order.length) return;
    [order[idx], order[target]] = [order[target], order[idx]];
    setDraft({ ...draft, fallbackOrder: order });
  };

  const handleTest = async (provider: ProviderHealth) => {
    if (!draft) return;
    setTestingId(provider.id);
    setTestMessages((prev) => ({ ...prev, [provider.id]: undefined }));
    try {
      const model = draft.selectedModels[provider.id] || provider.defaultModel;
      const res = await api.testProvider(provider.id, model);
      setData((prev) => (prev ? { ...prev, providers: res.providers } : prev));
      setTestMessages((prev) => ({
        ...prev,
        [provider.id]: { ok: res.result.ok, message: res.result.message },
      }));
    } catch (err) {
      setTestMessages((prev) => ({
        ...prev,
        [provider.id]: {
          ok: false,
          message: err instanceof Error ? err.message : 'Test failed.',
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const res = await api.updateSettings(draft);
      setData(res);
      setDraft(res.settings);
      onSettingsUpdated(res.settings);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
              Providers & Retrieval Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage LLM fallback order, connectivity checks, and RAG retrieval thresholds.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {loading || !data || !draft ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading configuration...</span>
            </div>
          ) : (
            <>
              {/* Embedding Status */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Embedding Index
                </h3>
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-medium text-slate-800 dark:text-slate-100">
                      {data.embeddingInfo.model}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                      Mode: {data.embeddingInfo.activeMode === 'semantic' ? 'Hybrid (Vector + BM25)' : 'BM25 Lexical'} ·{' '}
                      {data.embeddingInfo.indexedChunks} vectorized chunks
                    </div>
                  </div>
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    {data.embeddingInfo.configured ? 'Configured via server environment' : 'Server key not set'}
                  </span>
                </div>
              </section>

              {/* Multi-provider LLM manager */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    LLM Providers & Fallback Order
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Keys are configured in server environment variables
                  </span>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {draft.fallbackOrder.map((providerId, idx) => {
                    const provider = data.providers.find((p) => p.id === providerId);
                    if (!provider) return null;
                    const isPreferred = draft.preferredProvider === provider.id;
                    const testState = testMessages[provider.id];

                    return (
                      <div
                        key={provider.id}
                        className="p-3.5 bg-white dark:bg-slate-900 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="radio"
                              name="preferredProvider"
                              checked={isPreferred}
                              onChange={() =>
                                setDraft({ ...draft, preferredProvider: provider.id })
                              }
                              aria-label={`Set ${provider.name} as preferred provider`}
                              className="accent-blue-600 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                                <span>{provider.name}</span>
                                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 font-mono">
                                  {provider.envVarName}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {provider.configured ? 'Configured' : 'Not configured'} ·{' '}
                                {provider.requests} requests · {provider.errors} errors
                                {provider.cooldownUntil ? ' · Rate-limit cooldown active' : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveFallback(provider.id, -1)}
                              aria-label="Move up in fallback order"
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draft.fallbackOrder.length - 1}
                              onClick={() => moveFallback(provider.id, 1)}
                              aria-label="Move down in fallback order"
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={testingId === provider.id || !provider.configured}
                              onClick={() => handleTest(provider)}
                              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {testingId === provider.id ? 'Testing...' : 'Test'}
                            </button>
                          </div>
                        </div>

                        <div className="pl-6 flex flex-wrap items-center gap-2">
                          <label className="text-xs text-slate-500 dark:text-slate-400">
                            Model
                          </label>
                          <select
                            value={draft.selectedModels[provider.id] || provider.defaultModel}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                selectedModels: {
                                  ...draft.selectedModels,
                                  [provider.id]: e.target.value,
                                },
                              })
                            }
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                          >
                            {provider.models.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label} — {m.contextNote}
                              </option>
                            ))}
                          </select>
                        </div>

                        {testState && (
                          <div
                            className={`ml-6 flex items-start gap-1.5 text-xs ${
                              testState.ok
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {testState.ok ? (
                              <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            )}
                            <span>{testState.message}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* RAG Retrieval parameters */}
              <section className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Retrieval & Chunking Parameters
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="space-y-1 text-xs">
                    <span className="flex justify-between text-slate-700 dark:text-slate-300">
                      <span>Retrieved chunks (Top-K)</span>
                      <span className="font-mono tabular-nums">{draft.topK}</span>
                    </span>
                    <input
                      type="range"
                      min={2}
                      max={15}
                      value={draft.topK}
                      onChange={(e) => setDraft({ ...draft, topK: Number(e.target.value) })}
                      className="w-full accent-blue-600"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="flex justify-between text-slate-700 dark:text-slate-300">
                      <span>Similarity threshold</span>
                      <span className="font-mono tabular-nums">
                        {draft.similarityThreshold.toFixed(2)}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.8}
                      step={0.05}
                      value={draft.similarityThreshold}
                      onChange={(e) =>
                        setDraft({ ...draft, similarityThreshold: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="flex justify-between text-slate-700 dark:text-slate-300">
                      <span>Vector vs. Keyword weight</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(draft.hybridWeightVector * 100)}% /{' '}
                        {Math.round((1 - draft.hybridWeightVector) * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={draft.hybridWeightVector}
                      onChange={(e) =>
                        setDraft({ ...draft, hybridWeightVector: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="flex justify-between text-slate-700 dark:text-slate-300">
                      <span>Default answer style</span>
                    </span>
                    <select
                      value={draft.responseStyle}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          responseStyle: e.target.value as 'concise' | 'detailed',
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100"
                    >
                      <option value="concise">Concise (default)</option>
                      <option value="detailed">Detailed with quotes</option>
                    </select>
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="flex justify-between text-slate-700 dark:text-slate-300">
                      <span>Chunk size (chars, re-index to apply)</span>
                      <span className="font-mono tabular-nums">{draft.chunkSize}</span>
                    </span>
                    <input
                      type="range"
                      min={500}
                      max={2400}
                      step={100}
                      value={draft.chunkSize}
                      onChange={(e) => setDraft({ ...draft, chunkSize: Number(e.target.value) })}
                      className="w-full accent-blue-600"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="flex justify-between text-slate-700 dark:text-slate-300">
                      <span>Chunk overlap (chars)</span>
                      <span className="font-mono tabular-nums">{draft.chunkOverlap}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={500}
                      step={50}
                      value={draft.chunkOverlap}
                      onChange={(e) => setDraft({ ...draft, chunkOverlap: Number(e.target.value) })}
                      className="w-full accent-blue-600"
                    />
                  </label>
                </div>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 shrink-0">
          <span className="text-xs text-emerald-700 dark:text-emerald-400">
            {savedNotice ? 'Settings saved.' : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={saving || !draft}
              onClick={handleSave}
              className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
