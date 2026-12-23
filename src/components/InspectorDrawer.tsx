import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import type {
  Citation,
  DocumentRecord,
  DocumentUnit,
  SummaryMode,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { MarkdownContent } from './MarkdownContent.tsx';

interface InspectorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  document: DocumentRecord | null;
  activeCitation: Citation | null;
  initialTab: 'passage' | 'preview' | 'summary';
  onDocumentUpdated: (doc: DocumentRecord) => void;
}

const SUMMARY_MODES: Array<{ id: SummaryMode; label: string }> = [
  { id: 'complete', label: 'Complete' },
  { id: 'chapters', label: 'Sections' },
  { id: 'key_points', label: 'Key Points' },
  { id: 'definitions', label: 'Definitions' },
  { id: 'action_items', label: 'Actions' },
];

export function InspectorDrawer({
  isOpen,
  onClose,
  document,
  activeCitation,
  initialTab,
  onDocumentUpdated,
}: InspectorDrawerProps) {
  const [tab, setTab] = useState<'passage' | 'preview' | 'summary'>(initialTab);
  const [units, setUnits] = useState<DocumentUnit[]>([]);
  const [loadingUnits, setLoadingUnits] = useState(false);
  const [unitsError, setUnitsError] = useState<string | null>(null);
  const [unitIndex, setUnitIndex] = useState(0);

  const [summaryMode, setSummaryMode] = useState<SummaryMode>('complete');
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, activeCitation?.chunkId, document?.id]);

  useEffect(() => {
    if (!isOpen || !document) return;
    let cancelled = false;
    setLoadingUnits(true);
    setUnitsError(null);
    api
      .getDocument(document.id)
      .then((res) => {
        if (cancelled) return;
        setUnits(res.units);
        // Jump to the cited page/sheet/section automatically when inspecting a citation
        if (activeCitation && activeCitation.documentId === document.id) {
          const foundIdx = res.units.findIndex(
            (u) =>
              (activeCitation.pageNumber && u.pageNumber === activeCitation.pageNumber) ||
              (activeCitation.sheetName && u.sheetName === activeCitation.sheetName) ||
              (activeCitation.sectionTitle && u.sectionTitle === activeCitation.sectionTitle)
          );
          setUnitIndex(foundIdx >= 0 ? foundIdx : 0);
        } else {
          setUnitIndex(0);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setUnitsError(err instanceof Error ? err.message : 'Failed to load document preview.');
      })
      .finally(() => {
        if (!cancelled) setLoadingUnits(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, document?.id, activeCitation?.chunkId]);

  if (!isOpen || !document) return null;

  const currentUnit = units[unitIndex];
  const existingSummary = document.summaries?.[summaryMode];

  const handleGenerateSummary = async (mode: SummaryMode) => {
    setSummaryMode(mode);
    setSummaryError(null);
    setLoadingSummary(true);
    try {
      const res = await api.summarizeDocument(document.id, mode);
      const updatedDoc: DocumentRecord = {
        ...document,
        summaries: { ...(document.summaries ?? {}), [mode]: res.summary },
      };
      onDocumentUpdated(updatedDoc);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Failed to generate summary.');
    } finally {
      setLoadingSummary(false);
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full max-w-[460px] flex flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg lg:static lg:z-auto lg:w-[420px] xl:w-[460px] lg:shadow-none shrink-0">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {document.format === 'xlsx' || document.format === 'xls' || document.format === 'csv' ? (
              <FileSpreadsheet className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            ) : (
              <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            )}
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
              {document.filename}
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {document.format.toUpperCase()} · {document.unitCount}{' '}
            {document.format === 'pdf'
              ? 'pages'
              : document.format === 'xlsx' || document.format === 'xls' || document.format === 'csv'
                ? 'sheets'
                : 'sections'}{' '}
            · {document.chunkCount} chunks · {document.wordCount.toLocaleString()} words
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-4 pt-3 pb-2 shrink-0">
        <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {activeCitation && activeCitation.documentId === document.id && (
            <button
              type="button"
              onClick={() => setTab('passage')}
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'passage'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Source [{activeCitation.index}]
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('preview')}
            className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'preview'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() => setTab('summary')}
            className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'summary'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Summary
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {tab === 'passage' && activeCitation && (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                Citation [{activeCitation.index}] · {activeCitation.unitLabel}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Match score {(activeCitation.score * 100).toFixed(0)}% · {activeCitation.matchType} retrieval
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
              {activeCitation.excerpt}
            </div>

            <button
              type="button"
              onClick={() => setTab('preview')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Open full {activeCitation.unitLabel} in preview
            </button>
          </div>
        )}

        {tab === 'preview' && (
          <div className="space-y-3">
            {loadingUnits ? (
              <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading document contents...</span>
              </div>
            ) : unitsError ? (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
                {unitsError}
              </div>
            ) : currentUnit ? (
              <>
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate block">
                      {currentUnit.label}
                    </span>
                    {currentUnit.usedOcr && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Extracted via OCR fallback
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={unitIndex <= 0}
                      onClick={() => setUnitIndex((i) => Math.max(0, i - 1))}
                      aria-label="Previous page or section"
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {unitIndex + 1}/{units.length}
                    </span>
                    <button
                      type="button"
                      disabled={unitIndex >= units.length - 1}
                      onClick={() => setUnitIndex((i) => Math.min(units.length - 1, i + 1))}
                      aria-label="Next page or section"
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {currentUnit.kind === 'sheet' && currentUnit.headers && currentUnit.rows ? (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50 dark:bg-slate-800">
                        <tr>
                          <th className="px-2.5 py-2 text-left font-mono text-slate-400 border-b border-slate-200 dark:border-slate-700">
                            #
                          </th>
                          {currentUnit.headers.map((h, i) => (
                            <th
                              key={i}
                              className="px-2.5 py-2 text-left font-semibold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 whitespace-nowrap"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {currentUnit.rows.slice(0, 120).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="px-2.5 py-1.5 font-mono text-slate-400 tabular-nums">
                              {rIdx + 2}
                            </td>
                            {currentUnit.headers!.map((_, cIdx) => {
                              const cell = row[cIdx];
                              const isNum = typeof cell === 'number';
                              return (
                                <td
                                  key={cIdx}
                                  className={`px-2.5 py-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap ${
                                    isNum ? 'text-right font-mono tabular-nums' : 'text-left'
                                  }`}
                                >
                                  {cell === null || cell === undefined ? '' : String(cell)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {currentUnit.rows.length > 120 && (
                      <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700">
                        Showing first 120 of {currentUnit.rowCount ?? currentUnit.rows.length} rows. All rows are indexed for search.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[13.5px] leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
                    {currentUnit.text}
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500">No preview content available.</p>
            )}
          </div>
        )}

        {tab === 'summary' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {SUMMARY_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSummaryMode(m.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    summaryMode === m.id
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {summaryError && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                {summaryError}
              </div>
            )}

            {loadingSummary ? (
              <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>Generating {summaryMode.replace('_', ' ')} summary...</span>
              </div>
            ) : existingSummary ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <span>
                    Generated via {existingSummary.providerUsed} / {existingSummary.modelUsed}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleGenerateSummary(summaryMode)}
                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Regenerate
                  </button>
                </div>
                <MarkdownContent content={existingSummary.content} />
              </div>
            ) : (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Generate a structured {summaryMode.replace('_', ' ')} summary grounded in this document.
                </p>
                <button
                  type="button"
                  onClick={() => handleGenerateSummary(summaryMode)}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  Generate summary
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
