import { useState } from 'react';
import {
  CheckSquare,
  FileSpreadsheet,
  FileText,
  History,
  Library,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Square,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DocumentRecord } from '../../shared/types.ts';
import type { ChatListItem } from '../lib/api.ts';

interface SidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  documents: DocumentRecord[];
  selectedDocIds: string[];
  onToggleDocSelection: (docId: string) => void;
  onSelectAllDocs: () => void;
  onClearDocSelection: () => void;
  onOpenUpload: () => void;
  onInspectDocument: (doc: DocumentRecord, tab: 'preview' | 'summary') => void;
  onReindexDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
  chats: ChatListItem[];
  activeChatId: string | null;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => void;
  onOpenSettings: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  uploadProgress: number | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFormatIcon(format: DocumentRecord['format']) {
  if (format === 'xlsx' || format === 'xls' || format === 'csv') {
    return <FileSpreadsheet className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />;
}

export function Sidebar({
  isOpen,
  onCloseMobile,
  documents,
  selectedDocIds,
  onToggleDocSelection,
  onSelectAllDocs,
  onClearDocSelection,
  onOpenUpload,
  onInspectDocument,
  onReindexDocument,
  onDeleteDocument,
  chats,
  activeChatId,
  onNewChat,
  onSelectChat,
  onDeleteChat,
  onOpenSettings,
  theme,
  onToggleTheme,
  uploadProgress,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<'library' | 'history'>('library');
  const readyCount = documents.filter((d) => d.status === 'ready').length;

  const sidebarContent = (
    <aside className="flex flex-col h-full w-[276px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <span className="font-display text-[17px] font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
          Folio RAG
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary New Chat action */}
      <div className="p-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Segmented switch: Library | History */}
      <div className="px-3 pb-2 shrink-0">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'library'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Library className="w-3.5 h-3.5" />
            <span>Documents</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History</span>
          </button>
        </div>
      </div>

      {/* Scrollable tab panel */}
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {activeTab === 'library' ? (
          <div className="space-y-2">
            {/* Upload button + selection bar */}
            <div className="flex items-center justify-between pt-1 pb-1">
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload files</span>
              </button>
              {readyCount > 0 && (
                <button
                  type="button"
                  onClick={
                    selectedDocIds.length === readyCount ? onClearDocSelection : onSelectAllDocs
                  }
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {selectedDocIds.length === readyCount
                    ? 'Clear scope'
                    : selectedDocIds.length > 0
                      ? 'Select all'
                      : `${readyCount} indexed`}
                </button>
              )}
            </div>

            {uploadProgress !== null && (
              <div className="py-2 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>Uploading...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {documents.length === 0 ? (
              <div className="py-8 px-3 text-center text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                No documents uploaded yet. Upload PDF, Word, Excel, CSV, TXT, or Markdown files to begin.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {documents.map((doc) => {
                  const isReady = doc.status === 'ready';
                  const isError = doc.status === 'error';
                  const isProcessing = !isReady && !isError;
                  const isSelected = selectedDocIds.includes(doc.id);

                  const unitLabel =
                    doc.format === 'pdf'
                      ? `${doc.unitCount}p`
                      : doc.format === 'xlsx' || doc.format === 'xls' || doc.format === 'csv'
                        ? `${doc.unitCount} sht`
                        : `${doc.unitCount} sec`;

                  return (
                    <li key={doc.id} className="py-2.5 first:pt-1 group">
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          disabled={!isReady}
                          onClick={() => onToggleDocSelection(doc.id)}
                          aria-label={isSelected ? `Deselect ${doc.filename}` : `Select ${doc.filename}`}
                          className="mt-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            disabled={!isReady}
                            onClick={() => {
                              onInspectDocument(doc, 'preview');
                              onCloseMobile();
                            }}
                            className="w-full text-left flex items-center gap-1.5 text-[13px] font-medium text-slate-800 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 disabled:hover:text-slate-800 dark:disabled:hover:text-slate-100 transition-colors cursor-pointer"
                            title={doc.filename}
                          >
                            {getFormatIcon(doc.format)}
                            <span className="truncate">{doc.filename}</span>
                          </button>

                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {isProcessing && (
                              <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span className="truncate">{doc.statusMessage || doc.status}</span>
                              </span>
                            )}
                            {isError && (
                              <span className="text-red-600 dark:text-red-400 truncate" title={doc.error}>
                                Error
                              </span>
                            )}
                            {isReady && (
                              <>
                                <span>{doc.format.toUpperCase()}</span>
                                <span aria-hidden="true">·</span>
                                <span>{unitLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span>{doc.chunkCount} chunks</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatBytes(doc.sizeBytes)}</span>
                              </>
                            )}
                          </div>

                          {isError && doc.error && (
                            <p className="mt-1 text-[11px] text-red-600 dark:text-red-400 leading-snug line-clamp-2">
                              {doc.error}
                            </p>
                          )}

                          {/* Quiet inline action links */}
                          <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                            {isReady && (
                              <button
                                type="button"
                                onClick={() => {
                                  onInspectDocument(doc, 'summary');
                                  onCloseMobile();
                                }}
                                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                              >
                                Summarize
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() => onReindexDocument(doc.id)}
                              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Re-index</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteDocument(doc.id)}
                              className="inline-flex items-center gap-1 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-1 pt-1">
            {chats.length === 0 ? (
              <div className="py-8 px-3 text-center text-xs text-slate-500 dark:text-slate-400">
                No conversations yet. Ask a question about your documents to start.
              </div>
            ) : (
              chats.map((chat) => {
                const isActive = chat.id === activeChatId;
                return (
                  <div
                    key={chat.id}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-50'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChat(chat.id);
                        onCloseMobile();
                      }}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="text-[13px] font-medium truncate">{chat.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {chat.messageCount} messages
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteChat(chat.id)}
                      aria-label={`Delete conversation ${chat.title}`}
                      className="p-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Bottom utilities */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <span>Providers & Settings</span>
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {theme === 'light' ? (
            <>
              <Moon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>Dark mode</span>
            </>
          ) : (
            <>
              <Sun className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>Light mode</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:flex h-full shrink-0">{sidebarContent}</div>

      {/* Mobile slide-over drawer */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full shadow-xl">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
