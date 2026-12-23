import { Router } from 'express';
import { z } from 'zod';
import { EMBEDDING_MODEL, PROVIDER_CATALOG, resolveSafeWorkspaceId } from '../config.ts';
import { isGeminiConfigured } from '../geminiClient.ts';
import { db } from '../store/persistence.ts';
import { getProvidersHealth, testProviderConnectivity } from '../llm/providerManager.ts';
import type { LLMProviderId, SettingsResponse } from '../../shared/types.ts';

const providerEnum = z.enum(['gemini', 'groq', 'openrouter', 'huggingface']);

const updateSettingsSchema = z.object({
  preferredProvider: providerEnum.optional(),
  selectedModels: z.record(z.string(), z.string()).optional(),
  fallbackOrder: z.array(providerEnum).optional(),
  topK: z.number().int().min(1).max(20).optional(),
  similarityThreshold: z.number().min(0).max(0.95).optional(),
  hybridWeightVector: z.number().min(0).max(1).optional(),
  chunkSize: z.number().int().min(400).max(3000).optional(),
  chunkOverlap: z.number().int().min(0).max(600).optional(),
  responseStyle: z.enum(['concise', 'detailed']).optional(),
});

export const settingsRouter = Router();

function getWorkspace(req: { headers: Record<string, unknown>; query: Record<string, unknown> }) {
  return resolveSafeWorkspaceId(
    (req.headers['x-workspace-id'] as string | undefined) ??
      (req.query.workspaceId as string | undefined)
  );
}

function buildPayload(workspaceId: string): SettingsResponse {
  const indexInfo = db.getVectorIndexInfo();
  const configured = isGeminiConfigured();
  return {
    settings: db.getSettings(workspaceId),
    providers: getProvidersHealth(),
    embeddingInfo: {
      model: EMBEDDING_MODEL,
      configured,
      activeMode: configured && indexInfo.vectorCount > 0 ? 'semantic' : 'lexical',
      indexedChunks: indexInfo.vectorCount,
    },
  };
}

settingsRouter.get('/', (req, res) => {
  res.json(buildPayload(getWorkspace(req)));
});

settingsRouter.put('/', (req, res) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  const workspaceId = getWorkspace(req);
  db.updateSettings(workspaceId, parsed.data as Parameters<typeof db.updateSettings>[1]);
  res.json(buildPayload(workspaceId));
});

settingsRouter.post('/providers/:providerId/test', async (req, res) => {
  const idCheck = providerEnum.safeParse(req.params.providerId);
  if (!idCheck.success) {
    res.status(400).json({ error: 'Unknown provider ID.' });
    return;
  }
  const providerId = idCheck.data as LLMProviderId;
  const workspaceId = getWorkspace(req);
  const settings = db.getSettings(workspaceId);
  const requestedModel =
    typeof req.body?.model === 'string' && req.body.model.trim()
      ? req.body.model.trim()
      : settings.selectedModels[providerId] || PROVIDER_CATALOG[providerId].defaultModel;

  const result = await testProviderConnectivity(providerId, requestedModel);
  res.json({
    result,
    providers: getProvidersHealth(),
  });
});
