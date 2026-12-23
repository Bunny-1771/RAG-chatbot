import fs from 'fs';
import path from 'path';
import {
  DATA_DIR,
  DEFAULT_SETTINGS,
  STORE_FILE,
  UPLOADS_DIR,
  VECTORS_FILE,
} from '../config.ts';
import type {
  ChatThread,
  DocumentChunk,
  DocumentRecord,
  DocumentUnit,
  RAGSettings,
} from '../../shared/types.ts';

export interface StoredFileMeta {
  documentId: string;
  storedFilename: string; // UUID-based filename inside UPLOADS_DIR
}

export interface PersistedStore {
  documents: DocumentRecord[];
  storedFiles: Record<string, StoredFileMeta>;
  unitsByDoc: Record<string, DocumentUnit[]>;
  chunks: DocumentChunk[];
  chats: ChatThread[];
  settingsByWorkspace: Record<string, RAGSettings>;
}

export interface PersistedVectors {
  embeddingModel: string;
  embeddingDim: number;
  vectorsByChunkId: Record<string, number[]>;
}

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function atomicWriteJson(filePath: string, data: unknown) {
  ensureDirs();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function createEmptyStore(): PersistedStore {
  return {
    documents: [],
    storedFiles: {},
    unitsByDoc: {},
    chunks: [],
    chats: [],
    settingsByWorkspace: {},
  };
}

function createEmptyVectors(): PersistedVectors {
  return {
    embeddingModel: 'gemini-embedding-2',
    embeddingDim: 0,
    vectorsByChunkId: {},
  };
}

class PersistenceStore {
  private store: PersistedStore;
  private vectors: PersistedVectors;
  private loaded = false;

  constructor() {
    this.store = createEmptyStore();
    this.vectors = createEmptyVectors();
  }

  public init() {
    if (this.loaded) return;
    ensureDirs();
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedStore>;
        this.store = {
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          storedFiles: parsed.storedFiles ?? {},
          unitsByDoc: parsed.unitsByDoc ?? {},
          chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
          chats: Array.isArray(parsed.chats) ? parsed.chats : [],
          settingsByWorkspace: parsed.settingsByWorkspace ?? {},
        };
      }
    } catch {
      this.store = createEmptyStore();
    }

    try {
      if (fs.existsSync(VECTORS_FILE)) {
        const raw = fs.readFileSync(VECTORS_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedVectors>;
        this.vectors = {
          embeddingModel: typeof parsed.embeddingModel === 'string' ? parsed.embeddingModel : 'gemini-embedding-2',
          embeddingDim: typeof parsed.embeddingDim === 'number' ? parsed.embeddingDim : 0,
          vectorsByChunkId: parsed.vectorsByChunkId ?? {},
        };
      }
    } catch {
      this.vectors = createEmptyVectors();
    }

    // Recover any documents left mid-processing after a server restart
    let recovered = false;
    for (const doc of this.store.documents) {
      if (doc.status !== 'ready' && doc.status !== 'error') {
        doc.status = 'error';
        doc.error = 'Processing was interrupted by a server restart. Please re-index this document.';
        recovered = true;
      }
    }
    if (recovered) {
      this.saveStore();
    }

    this.loaded = true;
  }

  public saveStore() {
    atomicWriteJson(STORE_FILE, this.store);
  }

  public saveVectors() {
    atomicWriteJson(VECTORS_FILE, this.vectors);
  }

  public resolveStoredFilePath(documentId: string): string | null {
    const meta = this.store.storedFiles[documentId];
    if (!meta) return null;
    // Strict confinement check against path traversal
    const baseName = path.basename(meta.storedFilename);
    const resolved = path.resolve(UPLOADS_DIR, baseName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      return null;
    }
    return resolved;
  }

  public saveUploadedFile(documentId: string, storedFilename: string, buffer: Buffer): string {
    ensureDirs();
    const baseName = path.basename(storedFilename);
    const resolved = path.resolve(UPLOADS_DIR, baseName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      throw new Error('Invalid upload storage path');
    }
    fs.writeFileSync(resolved, buffer);
    this.store.storedFiles[documentId] = { documentId, storedFilename: baseName };
    this.saveStore();
    return resolved;
  }

  // --- Documents ---
  public listDocuments(workspaceId: string): DocumentRecord[] {
    this.init();
    return this.store.documents
      .filter((d) => d.workspaceId === workspaceId)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }

  public getDocument(workspaceId: string, documentId: string): DocumentRecord | undefined {
    this.init();
    return this.store.documents.find((d) => d.workspaceId === workspaceId && d.id === documentId);
  }

  public findBySha256(workspaceId: string, sha256: string): DocumentRecord | undefined {
    this.init();
    return this.store.documents.find((d) => d.workspaceId === workspaceId && d.sha256 === sha256);
  }

  public upsertDocument(doc: DocumentRecord) {
    this.init();
    const idx = this.store.documents.findIndex((d) => d.id === doc.id);
    if (idx >= 0) {
      this.store.documents[idx] = doc;
    } else {
      this.store.documents.push(doc);
    }
    this.saveStore();
  }

  public deleteDocument(workspaceId: string, documentId: string): boolean {
    this.init();
    const doc = this.getDocument(workspaceId, documentId);
    if (!doc) return false;

    const filePath = this.resolveStoredFilePath(documentId);
    if (filePath && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // Ignore missing or busy file errors
      }
    }
    delete this.store.storedFiles[documentId];
    delete this.store.unitsByDoc[documentId];

    const removedChunkIds = new Set(
      this.store.chunks.filter((c) => c.documentId === documentId).map((c) => c.id)
    );
    this.store.chunks = this.store.chunks.filter((c) => c.documentId !== documentId);
    for (const chunkId of removedChunkIds) {
      delete this.vectors.vectorsByChunkId[chunkId];
    }

    this.store.documents = this.store.documents.filter((d) => d.id !== documentId);
    this.saveStore();
    this.saveVectors();
    return true;
  }

  // --- Units & Chunks ---
  public setDocumentUnits(documentId: string, units: DocumentUnit[]) {
    this.init();
    this.store.unitsByDoc[documentId] = units;
    this.saveStore();
  }

  public getDocumentUnits(workspaceId: string, documentId: string): DocumentUnit[] {
    this.init();
    const doc = this.getDocument(workspaceId, documentId);
    if (!doc) return [];
    return this.store.unitsByDoc[documentId] ?? [];
  }

  public replaceDocumentChunksAndVectors(
    documentId: string,
    newChunks: DocumentChunk[],
    newVectors: Record<string, number[]>,
    embeddingModel: string,
    embeddingDim: number
  ) {
    this.init();
    const oldIds = new Set(
      this.store.chunks.filter((c) => c.documentId === documentId).map((c) => c.id)
    );
    for (const id of oldIds) {
      delete this.vectors.vectorsByChunkId[id];
    }

    this.store.chunks = this.store.chunks.filter((c) => c.documentId !== documentId);
    this.store.chunks.push(...newChunks);

    if (embeddingDim > 0) {
      // Guard dimension consistency across the vector index
      if (this.vectors.embeddingDim > 0 && this.vectors.embeddingDim !== embeddingDim) {
        // Explicit migration reset if model dimension changed
        this.vectors.vectorsByChunkId = {};
      }
      this.vectors.embeddingModel = embeddingModel;
      this.vectors.embeddingDim = embeddingDim;
      for (const [chunkId, vec] of Object.entries(newVectors)) {
        if (vec.length === embeddingDim) {
          this.vectors.vectorsByChunkId[chunkId] = vec;
        }
      }
    }

    this.saveStore();
    this.saveVectors();
  }

  public getWorkspaceChunks(workspaceId: string, documentIds?: string[]): DocumentChunk[] {
    this.init();
    const allowedDocs = new Set(
      this.store.documents
        .filter((d) => d.workspaceId === workspaceId && d.status === 'ready')
        .filter((d) => !documentIds || documentIds.length === 0 || documentIds.includes(d.id))
        .map((d) => d.id)
    );
    return this.store.chunks.filter((c) => allowedDocs.has(c.documentId));
  }

  public getChunkById(workspaceId: string, chunkId: string): DocumentChunk | undefined {
    this.init();
    const chunk = this.store.chunks.find((c) => c.id === chunkId);
    if (!chunk) return undefined;
    const doc = this.getDocument(workspaceId, chunk.documentId);
    return doc ? chunk : undefined;
  }

  public getVector(chunkId: string): number[] | undefined {
    this.init();
    return this.vectors.vectorsByChunkId[chunkId];
  }

  public getVectorIndexInfo() {
    this.init();
    return {
      embeddingModel: this.vectors.embeddingModel,
      embeddingDim: this.vectors.embeddingDim,
      vectorCount: Object.keys(this.vectors.vectorsByChunkId).length,
      totalChunks: this.store.chunks.length,
    };
  }

  // --- Chats ---
  public listChats(workspaceId: string): ChatThread[] {
    this.init();
    return this.store.chats
      .filter((c) => c.workspaceId === workspaceId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getChat(workspaceId: string, chatId: string): ChatThread | undefined {
    this.init();
    return this.store.chats.find((c) => c.workspaceId === workspaceId && c.id === chatId);
  }

  public upsertChat(chat: ChatThread) {
    this.init();
    const idx = this.store.chats.findIndex((c) => c.id === chat.id);
    if (idx >= 0) {
      this.store.chats[idx] = chat;
    } else {
      this.store.chats.push(chat);
    }
    this.saveStore();
  }

  public deleteChat(workspaceId: string, chatId: string): boolean {
    this.init();
    const before = this.store.chats.length;
    this.store.chats = this.store.chats.filter(
      (c) => !(c.workspaceId === workspaceId && c.id === chatId)
    );
    if (this.store.chats.length !== before) {
      this.saveStore();
      return true;
    }
    return false;
  }

  // --- Settings ---
  public getSettings(workspaceId: string): RAGSettings {
    this.init();
    const saved = this.store.settingsByWorkspace[workspaceId];
    if (!saved) {
      return {
        ...DEFAULT_SETTINGS,
        selectedModels: { ...DEFAULT_SETTINGS.selectedModels },
        fallbackOrder: [...DEFAULT_SETTINGS.fallbackOrder],
      };
    }
    const validProviders = new Set(DEFAULT_SETTINGS.fallbackOrder);
    const preferredProvider = validProviders.has(saved.preferredProvider)
      ? saved.preferredProvider
      : DEFAULT_SETTINGS.preferredProvider;
    const savedFallback = Array.isArray(saved.fallbackOrder)
      ? saved.fallbackOrder.filter((id) => validProviders.has(id))
      : [];
    const fallbackOrder = [
      ...savedFallback,
      ...DEFAULT_SETTINGS.fallbackOrder.filter((id) => !savedFallback.includes(id)),
    ];
    const selectedModels = { ...DEFAULT_SETTINGS.selectedModels };
    for (const id of DEFAULT_SETTINGS.fallbackOrder) {
      if (saved.selectedModels?.[id]) {
        selectedModels[id] = saved.selectedModels[id];
      }
    }
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      preferredProvider,
      selectedModels,
      fallbackOrder,
    };
  }

  public updateSettings(workspaceId: string, patch: Partial<RAGSettings>): RAGSettings {
    this.init();
    const current = this.getSettings(workspaceId);
    const updated: RAGSettings = {
      ...current,
      ...patch,
      selectedModels: {
        ...current.selectedModels,
        ...(patch.selectedModels ?? {}),
      },
      fallbackOrder: patch.fallbackOrder ?? current.fallbackOrder,
    };
    this.store.settingsByWorkspace[workspaceId] = updated;
    this.saveStore();
    return updated;
  }
}

export const db = new PersistenceStore();
