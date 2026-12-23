import { v4 as uuidv4 } from 'uuid';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { DocumentUnit } from '../../shared/types.ts';
import { getGeminiClient, isGeminiConfigured } from '../geminiClient.ts';

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function runGeminiPdfOcr(buffer: Buffer, totalPages: number): Promise<string | null> {
  if (!isGeminiConfigured() || buffer.length > 10 * 1024 * 1024) {
    return null;
  }
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: buffer.toString('base64'),
        },
        {
          type: 'text',
          text:
            `Extract all visible text from this ${totalPages}-page PDF verbatim, preserving headings, tables (as markdown), and exact page breaks. ` +
            'Separate each page clearly with the exact marker "<<<PAGE N>>>" where N is the 1-based page number. ' +
            'Do not summarize or comment on the content.',
        },
      ],
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    return interaction.output_text?.trim() || null;
  } catch (err) {
    console.warn('PDF OCR fallback failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function parsePdfDocument(
  buffer: Buffer
): Promise<{ units: DocumentUnit[]; usedOcrPages: number[] }> {
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  const pdf = await loadingTask.promise;
  const units: DocumentUnit[] = [];
  const emptyPageIndices: number[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine = '';

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const textItem = item as { str: string; transform: number[]; hasEOL?: boolean };
      const y = Array.isArray(textItem.transform) ? Math.round(textItem.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = textItem.str;
      } else {
        currentLine += (currentLine && textItem.str && !currentLine.endsWith(' ') ? ' ' : '') + textItem.str;
      }
      if (textItem.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
      }
      lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const pageText = normalizeWhitespace(lines.join('\n'));
    if (pageText.length < 20) {
      emptyPageIndices.push(pageNum);
    }

    units.push({
      id: uuidv4(),
      index: pageNum - 1,
      label: `Page ${pageNum}`,
      kind: 'page',
      pageNumber: pageNum,
      text: pageText,
      usedOcr: false,
    });
  }

  const usedOcrPages: number[] = [];

  // OCR fallback when document appears scanned (majority of pages have minimal text)
  if (emptyPageIndices.length > 0 && emptyPageIndices.length >= Math.max(1, Math.floor(pdf.numPages * 0.5))) {
    const ocrText = await runGeminiPdfOcr(buffer, pdf.numPages);
    if (ocrText) {
      const markerRegex = /<<<PAGE\s+(\d+)>>>/gi;
      const sections = ocrText.split(markerRegex);
      if (sections.length > 1) {
        for (let i = 1; i < sections.length; i += 2) {
          const pNum = parseInt(sections[i], 10);
          const contentText = normalizeWhitespace(sections[i + 1] ?? '');
          const unit = units.find((u) => u.pageNumber === pNum);
          if (unit && contentText && contentText.length > unit.text.length) {
            unit.text = contentText;
            unit.usedOcr = true;
            usedOcrPages.push(pNum);
          }
        }
      } else if (units.length === 1 && ocrText.length > units[0].text.length) {
        units[0].text = normalizeWhitespace(ocrText);
        units[0].usedOcr = true;
        usedOcrPages.push(1);
      }
    }
  }

  return {
    units: units.filter((u) => u.text.length > 0),
    usedOcrPages,
  };
}
