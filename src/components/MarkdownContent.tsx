import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';
import type { Citation } from '../../shared/types.ts';

interface MarkdownContentProps {
  content: string;
  citations?: Citation[];
  onCitationClick?: (citation: Citation) => void;
}

function CodeBlock({ language, code }: { language?: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 bg-slate-900 text-xs text-slate-400">
        <span className="font-mono">{language || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderTextWithCitations(
  text: string,
  citations: Citation[] | undefined,
  onCitationClick?: (citation: Citation) => void
): ReactNode {
  if (!citations || citations.length === 0 || !onCitationClick) {
    return text;
  }

  const citeMap = new Map<number, Citation>();
  for (const c of citations) {
    citeMap.set(c.index, c);
  }

  const parts = text.split(/(\[\d+\])/g);
  if (parts.length === 1) return text;

  return parts.map((part, idx) => {
    const match = part.match(/^\[(\d+)\]$/);
    if (!match) return part;
    const num = parseInt(match[1], 10);
    const citation = citeMap.get(num);
    if (!citation) return part;

    return (
      <button
        key={`${idx}-${num}`}
        type="button"
        onClick={() => onCitationClick(citation)}
        title={`${citation.documentName} — ${citation.unitLabel}`}
        className="inline-flex items-center justify-center align-super ml-0.5 mr-0.5 px-1 py-0 text-[10px] font-mono font-semibold leading-tight rounded text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/70 hover:bg-blue-100 dark:hover:bg-blue-900/70 transition-colors cursor-pointer"
      >
        {num}
      </button>
    );
  });
}

function processChildren(
  children: ReactNode,
  citations?: Citation[],
  onCitationClick?: (citation: Citation) => void
): ReactNode {
  if (typeof children === 'string') {
    return renderTextWithCitations(children, citations, onCitationClick);
  }
  if (Array.isArray(children)) {
    return children.map((child, i) =>
      typeof child === 'string' ? (
        <span key={i}>{renderTextWithCitations(child, citations, onCitationClick)}</span>
      ) : (
        child
      )
    );
  }
  return children;
}

export function MarkdownContent({
  content,
  citations,
  onCitationClick,
}: MarkdownContentProps) {
  return (
    <div className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200 space-y-3 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50 mt-4 mb-2">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50 mt-4 mb-1.5">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mt-3 mb-1">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="my-1.5 leading-[1.65]">
              {processChildren(children, citations, onCitationClick)}
            </p>
          ),
          ul: ({ children }) => <ul className="my-2 pl-5 list-disc space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="my-2 pl-5 list-decimal space-y-1">{children}</ol>,
          li: ({ children }) => (
            <li className="leading-[1.6]">
              {processChildren(children, citations, onCitationClick)}
            </li>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-slate-900 dark:text-slate-50">{children}</strong>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-2.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 text-sm">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => {
            const safeHref =
              href && /^(https?:\/\/|mailto:)/i.test(href) ? href : undefined;
            if (!safeHref) return <span>{children}</span>;
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-blue-400 underline underline-offset-2 hover:text-blue-700 dark:hover:text-blue-300"
              >
                {children}
              </a>
            );
          },
          code: ({ className, children }) => {
            const match = /language-(\w+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            if (match || text.includes('\n')) {
              return <CodeBlock language={match?.[1]} code={text} />;
            }
            return (
              <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[13px]">
                {children}
              </code>
            );
          },
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full text-sm border-collapse">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-200 tabular-nums">
              {processChildren(children, citations, onCitationClick)}
            </td>
          ),
          hr: () => <hr className="my-4 border-slate-200 dark:border-slate-800" />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
