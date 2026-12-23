import { useState, type DragEvent } from 'react';
import { ArrowUpRight, UploadCloud } from 'lucide-react';
import type { DocumentRecord } from '../../shared/types.ts';

interface WelcomeViewProps {
  documents: DocumentRecord[];
  onFilesSelected: (files: File[]) => void;
  onAskSuggestion: (question: string) => void;
  onOpenUploadPicker: () => void;
  uploadProgress: number | null;
}

export function WelcomeView({
  documents,
  onFilesSelected,
  onAskSuggestion,
  onOpenUploadPicker,
  uploadProgress,
}: WelcomeViewProps) {
  const [isDragging, setIsDragging] = useState(false);

  const readyDocs = documents.filter((d) => d.status === 'ready');
  const suggestedQuestions = readyDocs
    .flatMap((d) => d.suggestedQuestions.map((q) => ({ docName: d.filename, question: q })))
    .slice(0, 6);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onFilesSelected(files);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-10 md:py-16">
      <div className="max-w-2xl mx-auto space-y-10">
        <div className="text-center space-y-3">
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
            Ask questions grounded in your documents
          </h1>
          <p className="text-[15px] md:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl mx-auto">
            Upload reports, Word files, spreadsheets, or notes. Every answer cites the exact page, sheet, or section it came from.
          </p>
        </div>

        {/* Focal interactive upload zone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-8 md:p-10 text-center transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/70 hover:border-slate-400 dark:hover:border-slate-600'
          }`}
        >
          <div className="flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Drop documents here to index them
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                PDF (with scanned OCR fallback) · Word (DOCX, DOC) · Excel & CSV · TXT · Markdown — up to 20 MB each
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={onOpenUploadPicker}
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Choose files
              </button>
            </div>
            {uploadProgress !== null && (
              <div className="w-full max-w-xs pt-2 space-y-1">
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>Uploading...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Smart suggested questions when documents are ready */}
        {suggestedQuestions.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Suggested questions from your library
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {suggestedQuestions.map((item, idx) => (
                <button
                  key={`${item.docName}-${idx}`}
                  type="button"
                  onClick={() => onAskSuggestion(item.question)}
                  className="group text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-700 transition-colors cursor-pointer flex flex-col justify-between gap-2"
                >
                  <span className="text-[13.5px] font-medium text-slate-800 dark:text-slate-100 leading-snug">
                    {item.question}
                  </span>
                  <span className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate max-w-[85%]">{item.docName}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
