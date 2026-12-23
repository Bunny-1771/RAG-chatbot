import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSpreadsheet,
  FileText,
  Loader2,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import type { ChatMessage, Citation, DocumentRecord } from '../../shared/types.ts';
import { MarkdownContent } from './MarkdownContent.tsx';

interface ChatViewProps {
  messages: ChatMessage[];
  isSending: boolean;
  onCitationClick: (citation: Citation) => void;
}

function AssistantMessageFooter({
  message,
  onCitationClick,
}: {
  message: ChatMessage;
  onCitationClick: (citation: Citation) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(true);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const citations = message.citations ?? [];

  return (
    <div className="mt-3 space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>

        {citations.length > 0 && (
          <button
            type="button"
            onClick={() => setSourcesOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            <span>
              {citations.length} {citations.length === 1 ? 'source' : 'sources'}
            </span>
            {sourcesOpen ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}

        {message.providerUsed && message.providerUsed !== 'none' && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {message.providerUsed}
              {message.modelUsed && message.modelUsed !== 'none' ? ` / ${message.modelUsed}` : ''}
            </span>
          </>
        )}

        {message.retrievalMode && message.providerUsed !== 'none' && (
          <>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{message.retrievalMode} search</span>
          </>
        )}
      </div>

      {/* Clickable source citations list */}
      {sourcesOpen && citations.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {citations.map((c) => (
            <button
              key={`${message.id}-${c.chunkId}`}
              type="button"
              onClick={() => onCitationClick(c)}
              className="text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-700 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-100">
                <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400 shrink-0">
                  [{c.index}]
                </span>
                {c.format === 'xlsx' || c.format === 'xls' || c.format === 'csv' ? (
                  <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span className="truncate">{c.documentName}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {c.unitLabel} · score {(c.score * 100).toFixed(0)}%
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Verified deterministic spreadsheet calculations */}
      {message.calculations && message.calculations.length > 0 && (
        <div className="pt-1 space-y-2">
          {message.calculations.map((calc, i) => (
            <details
              key={`${calc.documentId}-${calc.sheetName}-${i}`}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60"
            >
              <summary className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                Verified calculation table · {calc.documentName} ({calc.sheetName})
              </summary>
              <div className="px-3 pb-3 border-t border-slate-200 dark:border-slate-800">
                <MarkdownContent content={calc.tableMarkdown} />
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChatView({ messages, isSending, onCitationClick }: ChatViewProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-6 py-6">
      <div className="max-w-3xl mx-auto space-y-8">
        {messages.map((msg) => (
          <div key={msg.id} className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            {msg.role === 'user' ? (
              <div className="max-w-[85%] md:max-w-[75%] px-4 py-2.5 rounded-2xl rounded-tr-sm bg-slate-900 dark:bg-blue-600 text-white text-[15px] leading-relaxed whitespace-pre-wrap">
                {msg.content}
              </div>
            ) : (
              <div className="w-full min-w-0">
                {msg.error ? (
                  <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
                    {msg.content}
                  </div>
                ) : (
                  <>
                    <MarkdownContent
                      content={msg.content}
                      citations={msg.citations}
                      onCitationClick={onCitationClick}
                    />
                    <AssistantMessageFooter message={msg} onCitationClick={onCitationClick} />
                  </>
                )}
              </div>
            )}
          </div>
        ))}

        {isSending && (
          <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
            <span>Searching documents and composing grounded answer...</span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  );
}

interface ChatComposerProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  onAttachClick: () => void;
  isSending: boolean;
  documents: DocumentRecord[];
  selectedDocIds: string[];
  onClearScope: () => void;
  responseStyle: 'concise' | 'detailed';
  onToggleResponseStyle: () => void;
}

export function ChatComposer({
  value,
  onChange,
  onSubmit,
  onAttachClick,
  isSending,
  documents,
  selectedDocIds,
  onClearScope,
  responseStyle,
  onToggleResponseStyle,
}: ChatComposerProps) {
  const readyDocs = documents.filter((d) => d.status === 'ready');
  const scopedDocs =
    selectedDocIds.length > 0
      ? readyDocs.filter((d) => selectedDocIds.includes(d.id))
      : readyDocs;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (value.trim() && !isSending) onSubmit();
    }
  };

  return (
    <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 md:px-6 py-3">
      <div className="max-w-3xl mx-auto space-y-2">
        {/* Scope & response-style row */}
        <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate">
              {readyDocs.length === 0
                ? 'No documents indexed yet'
                : selectedDocIds.length === 0
                  ? `Searching all ${readyDocs.length} ${readyDocs.length === 1 ? 'document' : 'documents'}`
                  : `Scoped to ${scopedDocs.length}: ${scopedDocs.map((d) => d.filename).join(', ')}`}
            </span>
            {selectedDocIds.length > 0 && (
              <button
                type="button"
                onClick={onClearScope}
                className="inline-flex items-center gap-0.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 shrink-0 cursor-pointer"
                title="Search all documents"
              >
                <X className="w-3.5 h-3.5" />
                <span>All</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleResponseStyle}
            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Switch answer length"
          >
            Mode: {responseStyle === 'concise' ? 'Concise' : 'Detailed'}
          </button>
        </div>

        {/* Input box */}
        <div className="flex items-end gap-2 p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus-within:border-blue-500 dark:focus-within:border-blue-500 transition-colors">
          <button
            type="button"
            onClick={onAttachClick}
            aria-label="Upload documents"
            title="Upload documents"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <textarea
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              readyDocs.length > 0
                ? 'Ask a question about your documents...'
                : 'Upload a document first, or paste a question...'
            }
            className="flex-1 resize-none bg-transparent text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none py-1.5 max-h-36 leading-relaxed"
          />

          <button
            type="button"
            disabled={!value.trim() || isSending}
            onClick={onSubmit}
            aria-label="Send message"
            className="p-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white disabled:text-slate-500 dark:disabled:text-slate-400 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
