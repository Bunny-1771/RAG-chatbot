import { PROVIDER_CATALOG } from '../config.ts';
import { getGeminiClient, isGeminiConfigured } from '../geminiClient.ts';
import type { LLMProviderId, ProviderHealth, RAGSettings } from '../../shared/types.ts';

interface RuntimeStats {
  requests: number;
  errors: number;
  lastError?: string;
  cooldownUntilMs: number;
  lastTestedAt?: string;
  lastTestOk?: boolean;
  lastTestLatencyMs?: number;
}

const statsByProvider: Record<LLMProviderId, RuntimeStats> = {
  gemini: { requests: 0, errors: 0, cooldownUntilMs: 0 },
  groq: { requests: 0, errors: 0, cooldownUntilMs: 0 },
  openrouter: { requests: 0, errors: 0, cooldownUntilMs: 0 },
  huggingface: { requests: 0, errors: 0, cooldownUntilMs: 0 },
};

const OPENAI_COMPAT_ENDPOINTS: Partial<Record<LLMProviderId, string>> = {
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  huggingface: 'https://router.huggingface.co/v1/chat/completions',
};

function getEnvApiKey(providerId: LLMProviderId): string | null {
  if (providerId === 'gemini') {
    return isGeminiConfigured() ? process.env.GEMINI_API_KEY!.trim() : null;
  }
  const envVar = PROVIDER_CATALOG[providerId].envVarName;
  const val = process.env[envVar]?.trim();
  return val && !val.startsWith('MY_') ? val : null;
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(msg);
}

export interface GenerateRequest {
  systemInstruction: string;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  settings: RAGSettings;
  jsonMode?: boolean;
  thinkingLevel?: 'minimal' | 'low' | 'medium';
}

export interface GenerateResponse {
  text: string;
  providerUsed: LLMProviderId;
  providerName: string;
  modelUsed: string;
}

async function callGemini(
  model: string,
  req: GenerateRequest
): Promise<string> {
  const ai = getGeminiClient();

  const historyInput = req.history && req.history.length > 0
    ? [
        ...req.history.slice(-8).map((turn) =>
          turn.role === 'user'
            ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.content }] }
            : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.content }] }
        ),
        { type: 'user_input' as const, content: [{ type: 'text' as const, text: req.prompt }] },
      ]
    : req.prompt;

  const interaction = await ai.interactions.create({
    model,
    input: historyInput,
    system_instruction: req.systemInstruction,
    ...(req.jsonMode
      ? { response_format: { type: 'text' as const, mime_type: 'application/json' as const } }
      : {}),
    ...(req.thinkingLevel && model === 'gemini-helium'
      ? { generation_config: { thinking_level: req.thinkingLevel } }
      : {}),
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Empty response returned from Gemini API.');
  }
  return text;
}

async function callOpenAiCompatible(
  providerId: LLMProviderId,
  model: string,
  apiKey: string,
  req: GenerateRequest
): Promise<string> {
  const endpoint = OPENAI_COMPAT_ENDPOINTS[providerId];
  if (!endpoint) throw new Error(`Unsupported provider endpoint: ${providerId}`);

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: req.systemInstruction },
    ...(req.history ?? []).slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: 'user', content: req.prompt },
  ];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (providerId === 'openrouter') {
      headers['X-Title'] = 'Folio RAG';
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages,
        max_tokens: 2048,
        ...(req.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      throw new Error(`${PROVIDER_CATALOG[providerId].name} HTTP ${res.status}: ${bodyText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error(`Empty response returned from ${PROVIDER_CATALOG[providerId].name}.`);
    }
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateWithFallback(req: GenerateRequest): Promise<GenerateResponse> {
  const orderedIds: LLMProviderId[] = [
    req.settings.preferredProvider,
    ...req.settings.fallbackOrder.filter((id) => id !== req.settings.preferredProvider),
  ];

  const uniqueOrder = Array.from(new Set(orderedIds));
  const now = Date.now();

  // Filter to configured providers, placing non-cooldown ones first
  const configured = uniqueOrder.filter((id) => Boolean(getEnvApiKey(id)));
  if (configured.length === 0) {
    throw new Error(
      'No LLM provider API key is configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const ready = configured.filter((id) => statsByProvider[id].cooldownUntilMs <= now);
  const candidates = ready.length > 0 ? [...ready, ...configured.filter((id) => !ready.includes(id))] : configured;

  const errors: string[] = [];

  for (const providerId of candidates) {
    const apiKey = getEnvApiKey(providerId);
    if (!apiKey) continue;

    const model =
      req.settings.selectedModels[providerId] || PROVIDER_CATALOG[providerId].defaultModel;
    const stats = statsByProvider[providerId];

    // Up to 2 attempts with exponential backoff for transient errors
    for (let attempt = 0; attempt < 2; attempt++) {
      stats.requests++;
      try {
        const text =
          providerId === 'gemini'
            ? await callGemini(model, req)
            : await callOpenAiCompatible(providerId, model, apiKey, req);

        stats.lastError = undefined;
        stats.cooldownUntilMs = 0;
        return {
          text,
          providerUsed: providerId,
          providerName: PROVIDER_CATALOG[providerId].name,
          modelUsed: model,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        stats.errors++;
        stats.lastError = msg.slice(0, 200);

        if (isRateLimitError(err)) {
          // Put provider into a 60-second cooldown and immediately fall back
          stats.cooldownUntilMs = Date.now() + 60_000;
          errors.push(`${PROVIDER_CATALOG[providerId].name} (${model}): rate limit reached`);
          break;
        }

        if (attempt === 0) {
          await sleep(600);
        } else {
          errors.push(`${PROVIDER_CATALOG[providerId].name} (${model}): ${msg.slice(0, 140)}`);
        }
      }
    }
  }

  throw new Error(`All configured LLM providers failed. ${errors.join(' | ')}`);
}

export async function testProviderConnectivity(
  providerId: LLMProviderId,
  model: string
): Promise<{ ok: boolean; latencyMs: number; message: string; model: string }> {
  const apiKey = getEnvApiKey(providerId);
  const stats = statsByProvider[providerId];
  const started = Date.now();

  if (!apiKey) {
    stats.lastTestedAt = new Date().toISOString();
    stats.lastTestOk = false;
    stats.lastTestLatencyMs = 0;
    return {
      ok: false,
      latencyMs: 0,
      model,
      message: `${PROVIDER_CATALOG[providerId].envVarName} is not configured in server environment.`,
    };
  }

  try {
    const req: GenerateRequest = {
      systemInstruction: 'Reply with exactly the single word OK.',
      prompt: 'Health check',
      settings: {
        preferredProvider: providerId,
        selectedModels: {
          gemini: PROVIDER_CATALOG.gemini.defaultModel,
          groq: PROVIDER_CATALOG.groq.defaultModel,
          openrouter: PROVIDER_CATALOG.openrouter.defaultModel,
          huggingface: PROVIDER_CATALOG.huggingface.defaultModel,
          [providerId]: model,
        },
        fallbackOrder: [providerId],
        topK: 4,
        similarityThreshold: 0.25,
        hybridWeightVector: 0.65,
        chunkSize: 1200,
        chunkOverlap: 200,
        responseStyle: 'concise',
      },
      thinkingLevel: 'minimal',
    };

    const reply =
      providerId === 'gemini'
        ? await callGemini(model, req)
        : await callOpenAiCompatible(providerId, model, apiKey, req);

    const latencyMs = Date.now() - started;
    stats.lastTestedAt = new Date().toISOString();
    stats.lastTestOk = true;
    stats.lastTestLatencyMs = latencyMs;
    stats.lastError = undefined;
    stats.cooldownUntilMs = 0;

    return {
      ok: true,
      latencyMs,
      model,
      message: `Connected (${latencyMs} ms). Reply: "${reply.slice(0, 40)}"`,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const msg = err instanceof Error ? err.message : String(err);
    stats.lastTestedAt = new Date().toISOString();
    stats.lastTestOk = false;
    stats.lastTestLatencyMs = latencyMs;
    stats.lastError = msg.slice(0, 200);
    return {
      ok: false,
      latencyMs,
      model,
      message: msg.slice(0, 220),
    };
  }
}

export function getProvidersHealth(): ProviderHealth[] {
  const now = Date.now();
  return (Object.keys(PROVIDER_CATALOG) as LLMProviderId[]).map((id) => {
    const catalog = PROVIDER_CATALOG[id];
    const stats = statsByProvider[id];
    return {
      id,
      name: catalog.name,
      configured: Boolean(getEnvApiKey(id)),
      envVarName: catalog.envVarName,
      defaultModel: catalog.defaultModel,
      models: catalog.models,
      requests: stats.requests,
      errors: stats.errors,
      lastError: stats.lastError,
      cooldownUntil: stats.cooldownUntilMs > now ? new Date(stats.cooldownUntilMs).toISOString() : undefined,
      lastTestedAt: stats.lastTestedAt,
      lastTestOk: stats.lastTestOk,
      lastTestLatencyMs: stats.lastTestLatencyMs,
    };
  });
}
