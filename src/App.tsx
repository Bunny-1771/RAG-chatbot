import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eraser, Menu, PanelRightOpen } from 'lucide-react';
import type {
  ChatThread,
  Citation,
  DocumentRecord,
  RAGSettings,
} from '../shared/types.ts';
import { api, type ChatListItem } from './lib/api.ts';
import { downloadChatAsPdf, downloadChatAsTxt } from './lib/exportChat.ts';
import { Sidebar } from './components/Sidebar.tsx';
import { WelcomeView } from './components/WelcomeView.tsx';
import { ChatComposer, ChatView } from './components/ChatView.tsx';
import { InspectorDrawer } from './components/InspectorDrawer.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';

const THEME_STORAGE_KEY = 'folio-rag-theme';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage failures
    }
    return 'light';
  });

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [chats, setChats] = useState<ChatListItem[]>([]);
  const [activeChat, setActiveChat] = useState<ChatThread | null>(null);
  const [composerText, setComposerText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [responseStyle, setResponseStyle] = useState<'concise' | 'detailed'>('concise');

  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorDoc, setInspectorDoc] = useState<DocumentRecord | null>(null);
  const [inspectorCitation, setInspectorCitation] = useState<Citation | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'passage' | 'preview' | 'summary'>('preview');

  const [bannerNotice, setBannerNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(
    null
  );
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync Tailwind v4 class-based dark mode
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const showNotice = useCallback((kind: 'info' | 'error', text: string) => {
    setBannerNotice({ kind, text });
    setTimeout(() => {
      setBannerNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  const refreshDocuments = useCallback(async () => {
    const res = await api.listDocuments();
    setDocuments(res.documents);
    return res.documents;
  }, []);

  const refreshChats = useCallback(async () => {
    const res = await api.listChats();
    setChats(res.chats);
    return res.chats;
  }, []);

  // Initial data load
  useEffect(() => {
    Promise.all([refreshDocuments(), refreshChats(), api.getSettings()])
      .then(([, , settingsRes]) => {
        setResponseStyle(settingsRes.settings.responseStyle);
      })
      .catch((err) => {
        showNotice('error', err instanceof Error ? err.message : 'Unable to reach server.');
      });
  }, [refreshDocuments, refreshChats, showNotice]);

  // Poll while any document is processing
  useEffect(() => {
    const hasPending = documents.some((d) => d.status !== 'ready' && d.status !== 'error');
    if (!hasPending) return;
    const timer = setInterval(() => {
      void refreshDocuments();
    }, 1500);
    return () => clearInterval(timer);
  }, [documents, refreshDocuments]);

  // Clean up selectedDocIds if a document was deleted
  useEffect(() => {
    const readyIds = new Set(documents.filter((d) => d.status === 'ready').map((d) => d.id));
    setSelectedDocIds((prev) => prev.filter((id) => readyIds.has(id)));
    if (inspectorDoc) {
      const updated = documents.find((d) => d.id === inspectorDoc.id);
      if (!updated) {
        setInspectorOpen(false);
        setInspectorDoc(null);
      } else if (updated.updatedAt !== inspectorDoc.updatedAt) {
        setInspectorDoc(updated);
      }
    }
  }, [documents, inspectorDoc]);

  const handleFilesSelected = async (files: File[]) => {
    if (files.length === 0) return;
    setUploadProgress(0);
    try {
      const res = await api.uploadDocuments(files, (pct) => setUploadProgress(pct));
      await refreshDocuments();
      if (res.duplicates.length > 0) {
        showNotice(
          'info',
          `Already indexed (skipped duplicate): ${res.duplicates.join(', ')}`
        );
      } else {
        showNotice(
          'info',
          `Uploaded ${res.uploaded.length} ${res.uploaded.length === 1 ? 'file' : 'files'}. Indexing in progress.`
        );
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setTimeout(() => setUploadProgress(null), 500);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleNewChat = async () => {
    setActiveChat(null);
    setComposerText('');
  };

  const handleSelectChat = async (chatId: string) => {
    try {
      const res = await api.getChat(chatId);
      setActiveChat(res.chat);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to load chat.');
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    try {
      await api.deleteChat(chatId);
      if (activeChat?.id === chatId) setActiveChat(null);
      await refreshChats();
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to delete chat.');
    }
  };

  const handleClearChat = async () => {
    if (!activeChat) return;
    try {
      const res = await api.clearChat(activeChat.id);
      setActiveChat(res.chat);
      await refreshChats();
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to clear chat.');
    }
  };

  const submitQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || isSending) return;
    setIsSending(true);
    setComposerText('');

    try {
      let thread = activeChat;
      if (!thread) {
        const created = await api.createChat(question.slice(0, 60));
        thread = created.chat;
        setActiveChat(thread);
      }

      const res = await api.sendMessage(thread.id, {
        question,
        documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        responseStyle,
      });
      setActiveChat(res.chat);
      await refreshChats();
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to answer question.');
    } finally {
      setIsSending(false);
    }
  };

  const handleInspectDocument = (doc: DocumentRecord, tab: 'preview' | 'summary') => {
    setInspectorDoc(doc);
    setInspectorCitation(null);
    setInspectorTab(tab);
    setInspectorOpen(true);
  };

  const handleCitationClick = (citation: Citation) => {
    const doc = documents.find((d) => d.id === citation.documentId);
    if (!doc) {
      showNotice('error', 'The cited document is no longer in your library.');
      return;
    }
    setInspectorDoc(doc);
    setInspectorCitation(citation);
    setInspectorTab('passage');
    setInspectorOpen(true);
  };

  const handleReindex = async (docId: string) => {
    try {
      await api.reindexDocument(docId);
      await refreshDocuments();
      showNotice('info', 'Re-indexing started.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to re-index document.');
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      await api.deleteDocument(docId);
      await refreshDocuments();
      showNotice('info', 'Document removed from library and vector index.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to delete document.');
    }
  };

  const handleToggleResponseStyle = () => {
    const next = responseStyle === 'concise' ? 'detailed' : 'concise';
    setResponseStyle(next);
    void api.updateSettings({ responseStyle: next }).catch(() => {});
  };

  const handleSettingsUpdated = (settings: RAGSettings) => {
    setResponseStyle(settings.responseStyle);
  };

  const hasMessages = Boolean(activeChat && activeChat.messages.length > 0);

  return (
    <div className="h-dvh w-full flex overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Hidden multi-file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.txt,.md"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          void handleFilesSelected(files);
        }}
      />

      <Sidebar
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        documents={documents}
        selectedDocIds={selectedDocIds}
        onToggleDocSelection={(id) =>
          setSelectedDocIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
        onSelectAllDocs={() =>
          setSelectedDocIds(documents.filter((d) => d.status === 'ready').map((d) => d.id))
        }
        onClearDocSelection={() => setSelectedDocIds([])}
        onOpenUpload={() => fileInputRef.current?.click()}
        onInspectDocument={handleInspectDocument}
        onReindexDocument={handleReindex}
        onDeleteDocument={handleDeleteDoc}
        chats={chats}
        activeChatId={activeChat?.id ?? null}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
        onOpenSettings={() => setSettingsOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        uploadProgress={uploadProgress}
      />

      {/* Main chat canvas */}
      <main className="flex-1 min-w-0 flex flex-col h-full">
        {/* Top bar */}
        <header className="h-14 shrink-0 flex items-center justify-between gap-4 px-4 md:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="lg:hidden p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeChat ? activeChat.title : 'Workspace'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasMessages && activeChat && (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setExportMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Export</span>
                  </button>
                  {exportMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setExportMenuOpen(false)}
                      />
                      <div className="absolute right-0 mt-1 z-30 w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1">
                        <button
                          type="button"
                          onClick={() => {
                            downloadChatAsTxt(activeChat);
                            setExportMenuOpen(false);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Download as TXT
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            downloadChatAsPdf(activeChat);
                            setExportMenuOpen(false);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Download as PDF
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleClearChat}
                  title="Clear conversation"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              </>
            )}

            {inspectorDoc && !inspectorOpen && (
              <button
                type="button"
                onClick={() => setInspectorOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer whitespace-nowrap"
              >
                <PanelRightOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Inspector</span>
              </button>
            )}
          </div>
        </header>

        {/* Inline toast banner */}
        {bannerNotice && (
          <div
            className={`px-4 md:px-6 py-2 text-xs border-b shrink-0 ${
              bannerNotice.kind === 'error'
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/60 text-blue-800 dark:text-blue-200'
            }`}
          >
            {bannerNotice.text}
          </div>
        )}

        {/* Main view */}
        {hasMessages && activeChat ? (
          <ChatView
            messages={activeChat.messages}
            isSending={isSending}
            onCitationClick={handleCitationClick}
          />
        ) : (
          <WelcomeView
            documents={documents}
            onFilesSelected={handleFilesSelected}
            onAskSuggestion={(q) => void submitQuestion(q)}
            onOpenUploadPicker={() => fileInputRef.current?.click()}
            uploadProgress={uploadProgress}
          />
        )}

        {/* Bottom composer */}
        <ChatComposer
          value={composerText}
          onChange={setComposerText}
          onSubmit={() => void submitQuestion(composerText)}
          onAttachClick={() => fileInputRef.current?.click()}
          isSending={isSending}
          documents={documents}
          selectedDocIds={selectedDocIds}
          onClearScope={() => setSelectedDocIds([])}
          responseStyle={responseStyle}
          onToggleResponseStyle={handleToggleResponseStyle}
        />
      </main>

      {/* Right-side Source / Preview / Summary inspector */}
      <InspectorDrawer
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        document={inspectorDoc}
        activeCitation={inspectorCitation}
        initialTab={inspectorTab}
        onDocumentUpdated={(updated) => {
          setInspectorDoc(updated);
          setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
        }}
      />

      {/* Multi-provider Settings modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSettingsUpdated={handleSettingsUpdated}
      />
    </div>
  );
}
