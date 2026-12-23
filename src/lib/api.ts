import type {
  ChatMessage,
  ChatThread,
  DocumentChunk,
  DocumentRecord,
  DocumentSummary,
  DocumentUnit,
  LLMProviderId,
  ProviderHealth,
  RAGSettings,
  SettingsResponse,
  SummaryMode,
} from '../../shared/types.ts';

const WORKSPACE_STORAGE_KEY = 'folio-rag-workspace-id';

function getWorkspaceId(): string {
  try {
    let id = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!id || id.length < 8) {
      id = `ws_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      localStorage.setItem(WORKSPACE_STORAGE_KEY, id);
    }
    return id;
  } catch {
    return 'default-workspace';
  }
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('x-workspace-id', getWorkspaceId());
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export interface ChatListItem {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export const api = {
  // Documents
  listDocuments: () => apiFetch<{ documents: DocumentRecord[] }>('/api/documents'),

  getDocument: (id: string) =>
    apiFetch<{ document: DocumentRecord; units: DocumentUnit[] }>(`/api/documents/${encodeURIComponent(id)}`),

  getChunk: (docId: string, chunkId: string) =>
    apiFetch<{ chunk: DocumentChunk }>(
      `/api/documents/${encodeURIComponent(docId)}/chunks/${encodeURIComponent(chunkId)}`
    ),

  uploadDocuments: (
    files: File[],
    onProgress?: (percent: number) => void
  ): Promise<{ uploaded: DocumentRecord[]; duplicates: string[] }> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      for (const file of files) {
        formData.append('files', file);
      }

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/documents/upload');
      xhr.setRequestHeader('x-workspace-id', getWorkspaceId());

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data);
          } else {
            reject(new Error(data.error || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading files.'));
      xhr.send(formData);
    });
  },

  reindexDocument: (id: string) =>
    apiFetch<{ document: DocumentRecord }>(`/api/documents/${encodeURIComponent(id)}/reindex`, {
      method: 'POST',
    }),

  summarizeDocument: (id: string, mode: SummaryMode) =>
    apiFetch<{ summary: DocumentSummary }>(`/api/documents/${encodeURIComponent(id)}/summarize`, {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  deleteDocument: (id: string) =>
    apiFetch<{ deleted: boolean; id: string }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Chats
  listChats: () => apiFetch<{ chats: ChatListItem[] }>('/api/chats'),

  createChat: (title?: string) =>
    apiFetch<{ chat: ChatThread }>('/api/chats', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),

  getChat: (id: string) => apiFetch<{ chat: ChatThread }>(`/api/chats/${encodeURIComponent(id)}`),

  sendMessage: (
    chatId: string,
    payload: { question: string; documentIds?: string[]; responseStyle?: 'concise' | 'detailed' }
  ) =>
    apiFetch<{ userMessage: ChatMessage; assistantMessage: ChatMessage; chat: ChatThread }>(
      `/api/chats/${encodeURIComponent(chatId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  clearChat: (chatId: string) =>
    apiFetch<{ chat: ChatThread }>(`/api/chats/${encodeURIComponent(chatId)}/clear`, {
      method: 'POST',
    }),

  deleteChat: (chatId: string) =>
    apiFetch<{ deleted: boolean; id: string }>(`/api/chats/${encodeURIComponent(chatId)}`, {
      method: 'DELETE',
    }),

  // Settings & Providers
  getSettings: () => apiFetch<SettingsResponse>('/api/settings'),

  updateSettings: (patch: Partial<RAGSettings>) =>
    apiFetch<SettingsResponse>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  testProvider: (providerId: LLMProviderId, model?: string) =>
    apiFetch<{
      result: { ok: boolean; latencyMs: number; message: string; model: string };
      providers: ProviderHealth[];
    }>(`/api/settings/providers/${encodeURIComponent(providerId)}/test`, {
      method: 'POST',
      body: JSON.stringify({ model }),
    }),
};
