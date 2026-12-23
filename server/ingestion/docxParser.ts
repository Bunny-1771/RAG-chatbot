import mammoth from 'mammoth';
import { v4 as uuidv4 } from 'uuid';
import type { DocumentUnit } from '../../shared/types.ts';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function htmlTableToMarkdown(tableHtml: string): string {
  const rowMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  const rows: string[][] = [];
  for (const rowHtml of rowMatches) {
    const cellMatches = rowHtml.match(/<(td|th)[\s\S]*?<\/(td|th)>/gi) ?? [];
    const cells = cellMatches.map((cell) =>
      decodeHtmlEntities(cell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    );
    if (cells.length > 0) rows.push(cells);
  }
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const padded = rows.map((r) => [...r, ...Array(colCount - r.length).fill('')]);
  const header = `| ${padded[0].join(' | ')} |`;
  const sep = `| ${padded[0].map(() => '---').join(' | ')} |`;
  const body = padded.slice(1).map((r) => `| ${r.join(' | ')} |`);
  return [header, sep, ...body].join('\n');
}

function htmlToStructuredText(html: string): string {
  // Replace tables with markdown tables first
  let out = html.replace(/<table[\s\S]*?<\/table>/gi, (tbl) => `\n\n${htmlTableToMarkdown(tbl)}\n\n`);
  // Convert headings to markdown headings
  out = out.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) => {
    const hashes = '#'.repeat(Number(level));
    const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '').trim());
    return `\n\n${hashes} ${clean}\n\n`;
  });
  // List items & paragraphs
  out = out.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => {
    const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    return `\n- ${clean}`;
  });
  out = out.replace(/<\/p>/gi, '\n\n');
  out = out.replace(/<br\s*\/?>/gi, '\n');
  out = out.replace(/<[^>]+>/g, '');
  out = decodeHtmlEntities(out);
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function parseDocxDocument(buffer: Buffer): Promise<DocumentUnit[]> {
  let structured = '';
  try {
    const htmlResult = await mammoth.convertToHtml({ buffer });
    structured = htmlToStructuredText(htmlResult.value || '');
  } catch {
    // Fallback to raw text extraction for legacy or unusual .doc files
    try {
      const rawResult = await mammoth.extractRawText({ buffer });
      structured = (rawResult.value || '').trim();
    } catch {
      // Final fallback: extract printable UTF-8/ASCII segments from legacy binary .doc
      const decoded = buffer.toString('utf8').replace(/[^\x20-\x7E\n\r\t]/g, ' ');
      structured = decoded
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
  }

  if (!structured) return [];

  // Split into sections by Markdown headings
  const lines = structured.split('\n');
  const units: DocumentUnit[] = [];
  let currentTitle = 'Document Body';
  let currentLines: string[] = [];

  const flush = () => {
    const text = currentLines.join('\n').trim();
    if (!text) return;
    units.push({
      id: uuidv4(),
      index: units.length,
      label: `Section: ${currentTitle}`,
      kind: 'section',
      sectionTitle: currentTitle,
      text,
    });
  };

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      if (currentLines.some((l) => l.trim().length > 0)) {
        flush();
        currentLines = [];
      }
      currentTitle = headingMatch[2].trim().slice(0, 80);
      currentLines.push(line);
    } else {
      currentLines.push(line);
    }
  }
  flush();

  return units;
}
