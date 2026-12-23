export type DocumentFormat = 'pdf' | 'docx' | 'doc' | 'xlsx' | 'xls' | 'csv' | 'txt' | 'md';

export type DocumentStatus =
  | 'uploading'
  | 'extracting'
  | 'chunking'
  | 'embedding'
  | 'ready'
  | 'error';

export type SummaryMode =
  | 'complete'
  | 'chapters'
  | 'key_points'
  | 'definitions'
  | 'action_items';

export type LLMProviderId =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'huggingface';

export interface DocumentUnit {
  id: string;
  index: number;
  label: string; // e.g., "Page 3", "Sheet: Budget", "Section: Overview"
  kind: 'page' | 'sheet' | 'section';
  pageNumber?: number;
  sheetName?: string;
  sectionTitle?: string;
  text: string;
  usedOcr?: boolean;
  // Structured spreadsheet metadata (only for Excel/CSV sheets)
  headers?: string[];
  rows?: Array<Array<string | number | boolean | null>>;
  rowCount?: number;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentName: string;
  format: DocumentFormat;
  chunkIndex: number;
  text: string;
  tokenEstimate: number;
  pageNumber?: number;
  sheetName?: string;
  rowRange?: string;
  sectionTitle?: string;
  unitLabel: string;
  embeddingModel?: string;
  embeddingDim?: number;
}

export interface DocumentSummary {
  mode: SummaryMode;
  content: string;
  generatedAt: string;
  providerUsed: string;
  modelUsed: string;
}

export interface DocumentRecord {
  id: string;
  workspaceId: string;
  filename: string;
  format: DocumentFormat;
  sizeBytes: number;
  sha256: string;
  uploadedAt: string;
  updatedAt: string;
  status: DocumentStatus;
  statusMessage?: string;
  error?: string;
  unitCount: number; // pages, sheets, or sections
  chunkCount: number;
  wordCount: number;
  embeddingModel?: string;
  embeddingDim?: number;
  embeddingMode: 'semantic' | 'lexical';
  usedOcrPages?: number[];
  suggestedQuestions: string[];
  summaries: Partial<Record<SummaryMode, DocumentSummary>>;
}

export interface Citation {
  index: number; // 1-based inline reference [1], [2], ...
  chunkId: string;
  documentId: string;
  documentName: string;
  format: DocumentFormat;
  unitLabel: string;
  pageNumber?: number;
  sheetName?: string;
  rowRange?: string;
  sectionTitle?: string;
  excerpt: string;
  score: number;
  matchType: 'hybrid' | 'semantic' | 'lexical' | 'calculation';
}

export interface ExcelCalculationResult {
  documentId: string;
  documentName: string;
  sheetName: string;
  summary: string;
  tableMarkdown: string;
  metrics: Array<{
    column: string;
    count: number;
    sum: number;
    average: number;
    min: number;
    max: number;
    median: number;
    stdDev: number;
  }>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  citations?: Citation[];
  calculations?: ExcelCalculationResult[];
  providerUsed?: string;
  modelUsed?: string;
  retrievalMode?: 'hybrid' | 'semantic' | 'lexical';
  documentScopeIds?: string[];
  grounded?: boolean;
  error?: string;
}

export interface ChatThread {
  id: string;
  workspaceId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ProviderModelOption {
  id: string;
  label: string;
  contextNote: string;
}

export interface ProviderHealth {
  id: LLMProviderId;
  name: string;
  configured: boolean;
  envVarName: string;
  defaultModel: string;
  models: ProviderModelOption[];
  requests: number;
  errors: number;
  lastError?: string;
  cooldownUntil?: string;
  lastTestedAt?: string;
  lastTestOk?: boolean;
  lastTestLatencyMs?: number;
}

export interface RAGSettings {
  preferredProvider: LLMProviderId;
  selectedModels: Record<LLMProviderId, string>;
  fallbackOrder: LLMProviderId[];
  topK: number;
  similarityThreshold: number;
  hybridWeightVector: number; // 0..1 weight for semantic vs lexical
  chunkSize: number; // chars target
  chunkOverlap: number; // chars overlap
  responseStyle: 'concise' | 'detailed';
}

export interface SettingsResponse {
  settings: RAGSettings;
  providers: ProviderHealth[];
  embeddingInfo: {
    model: string;
    configured: boolean;
    activeMode: 'semantic' | 'lexical';
    indexedChunks: number;
  };
}
