import path from 'path';
import type { DocumentFormat, LLMProviderId, ProviderModelOption, RAGSettings } from '../shared/types.ts';

export const DATA_DIR = process.env.FOLIO_DATA_DIR
  ? path.resolve(process.env.FOLIO_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const STORE_FILE = path.join(DATA_DIR, 'store.json');
export const VECTORS_FILE = path.join(DATA_DIR, 'vectors.json');

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB per file
export const MAX_FILES_PER_UPLOAD = 10;

export const ALLOWED_EXTENSIONS: Record<string, DocumentFormat> = {
  '.pdf': 'pdf',
  '.docx': 'docx',
  '.doc': 'doc',
  '.xlsx': 'xlsx',
  '.xls': 'xls',
  '.csv': 'csv',
  '.txt': 'txt',
  '.md': 'md',
};

export const EMBEDDING_MODEL = 'gemini-embedding-2';
export const DEFAULT_WORKSPACE_ID = 'default-workspace';

export const PROVIDER_CATALOG: Record<
  LLMProviderId,
  {
    name: string;
    envVarName: string;
    defaultModel: string;
    models: ProviderModelOption[];
  }
> = {
  gemini: {
    name: 'Google Gemini',
    envVarName: 'GEMINI_API_KEY',
    defaultModel: 'gemini-helium',
    models: [
      { id: 'gemini-helium', label: 'Gemini Helium', contextNote: 'Balanced speed & quality (default)' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', contextNote: 'Ultra-fast lightweight Q&A' },
    ],
  },
  groq: {
    name: 'Groq',
    envVarName: 'GROQ_API_KEY',
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile', contextNote: 'High-speed reasoning' },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant', contextNote: 'Low-latency summaries' },
    ],
  },
  openrouter: {
    name: 'OpenRouter',
    envVarName: 'OPENROUTER_API_KEY',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    models: [
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (Free)', contextNote: 'Free-tier routed model' },
      { id: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B IT (Free)', contextNote: 'Open-weight free tier' },
    ],
  },
  huggingface: {
    name: 'Hugging Face',
    envVarName: 'HF_API_KEY',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    models: [
      { id: 'Qwen/Qwen2.5-72B-Instruct', label: 'Qwen 2.5 72B Instruct', contextNote: 'Strong multilingual & tables' },
      { id: 'meta-llama/Llama-3.1-8B-Instruct', label: 'Llama 3.1 8B Instruct', contextNote: 'Fast open-source model' },
    ],
  },
};

export const DEFAULT_SETTINGS: RAGSettings = {
  preferredProvider: 'gemini',
  selectedModels: {
    gemini: PROVIDER_CATALOG.gemini.defaultModel,
    groq: PROVIDER_CATALOG.groq.defaultModel,
    openrouter: PROVIDER_CATALOG.openrouter.defaultModel,
    huggingface: PROVIDER_CATALOG.huggingface.defaultModel,
  },
  fallbackOrder: ['gemini', 'groq', 'openrouter', 'huggingface'],
  topK: 6,
  similarityThreshold: 0.25,
  hybridWeightVector: 0.65,
  chunkSize: 1200,
  chunkOverlap: 200,
  responseStyle: 'concise',
};

export function resolveSafeWorkspaceId(raw?: string | string[] | null): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || typeof value !== 'string') return DEFAULT_WORKSPACE_ID;
  const cleaned = value.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length >= 4 && cleaned.length <= 64 ? cleaned : DEFAULT_WORKSPACE_ID;
}
