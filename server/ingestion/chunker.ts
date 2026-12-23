import { v4 as uuidv4 } from 'uuid';
import type { DocumentChunk, DocumentFormat, DocumentUnit } from '../../shared/types.ts';

export interface ChunkOptions {
  chunkSize: number;
  chunkOverlap: number;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function chunkSpreadsheetUnit(
  documentId: string,
  documentName: string,
  format: DocumentFormat,
  unit: DocumentUnit,
  startIndex: number,
  chunkSize: number
): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  const headerLine = unit.headers ? `Sheet: ${unit.sheetName} | Columns: ${unit.headers.join(' | ')}` : `Sheet: ${unit.sheetName}`;
  const rowLines = unit.text
    .split('\n')
    .filter((l) => l.startsWith('Row '));

  if (rowLines.length === 0) {
    chunks.push({
      id: uuidv4(),
      documentId,
      documentName,
      format,
      chunkIndex: startIndex,
      text: unit.text.slice(0, chunkSize * 2),
      tokenEstimate: estimateTokens(unit.text),
      sheetName: unit.sheetName,
      unitLabel: unit.label,
    });
    return chunks;
  }

  let currentLines: string[] = [];
  let currentLen = headerLine.length + 2;
  let firstRowLabel = '';
  let lastRowLabel = '';

  const extractRowNum = (line: string) => {
    const m = line.match(/^Row\s+(\d+)/);
    return m ? m[1] : '';
  };

  const flush = () => {
    if (currentLines.length === 0) return;
    const rowRange =
      firstRowLabel && lastRowLabel
        ? firstRowLabel === lastRowLabel
          ? `Row ${firstRowLabel}`
          : `Rows ${firstRowLabel}-${lastRowLabel}`
        : undefined;
    const text = [headerLine, ...currentLines].join('\n');
    chunks.push({
      id: uuidv4(),
      documentId,
      documentName,
      format,
      chunkIndex: startIndex + chunks.length,
      text,
      tokenEstimate: estimateTokens(text),
      sheetName: unit.sheetName,
      rowRange,
      unitLabel: rowRange ? `Sheet: ${unit.sheetName} · ${rowRange}` : unit.label,
    });
    // Retain last 2 rows as overlap for continuity
    const overlapRows = currentLines.slice(-2);
    currentLines = overlapRows;
    firstRowLabel = overlapRows.length > 0 ? extractRowNum(overlapRows[0]) : '';
    lastRowLabel = overlapRows.length > 0 ? extractRowNum(overlapRows[overlapRows.length - 1]) : '';
    currentLen = headerLine.length + overlapRows.reduce((s, l) => s + l.length + 1, 0);
  };

  for (const line of rowLines) {
    const rNum = extractRowNum(line);
    if (currentLen + line.length + 1 > chunkSize && currentLines.length >= 3) {
      flush();
    }
    if (currentLines.length === 0) firstRowLabel = rNum;
    currentLines.push(line);
    lastRowLabel = rNum;
    currentLen += line.length + 1;
  }
  if (currentLines.length > 0 && !(chunks.length > 0 && currentLines.length <= 2)) {
    const rowRange =
      firstRowLabel && lastRowLabel
        ? firstRowLabel === lastRowLabel
          ? `Row ${firstRowLabel}`
          : `Rows ${firstRowLabel}-${lastRowLabel}`
        : undefined;
    const text = [headerLine, ...currentLines].join('\n');
    chunks.push({
      id: uuidv4(),
      documentId,
      documentName,
      format,
      chunkIndex: startIndex + chunks.length,
      text,
      tokenEstimate: estimateTokens(text),
      sheetName: unit.sheetName,
      rowRange,
      unitLabel: rowRange ? `Sheet: ${unit.sheetName} · ${rowRange}` : unit.label,
    });
  }

  return chunks;
}

function splitLongText(text: string, chunkSize: number, chunkOverlap: number): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const pieces: string[] = [];
  let start = 0;
  const safeOverlap = Math.min(chunkOverlap, Math.floor(chunkSize * 0.4));

  while (start < clean.length) {
    let end = Math.min(start + chunkSize, clean.length);
    if (end < clean.length) {
      // Prefer breaking on paragraph, sentence, or whitespace boundaries
      const slice = clean.slice(start, end);
      const minBreak = Math.floor(chunkSize * 0.55);
      const paraBreak = slice.lastIndexOf('\n\n');
      const lineBreak = slice.lastIndexOf('\n');
      const sentenceBreak = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
      const spaceBreak = slice.lastIndexOf(' ');

      if (paraBreak >= minBreak) {
        end = start + paraBreak;
      } else if (sentenceBreak >= minBreak) {
        end = start + sentenceBreak + 1;
      } else if (lineBreak >= minBreak) {
        end = start + lineBreak;
      } else if (spaceBreak >= minBreak) {
        end = start + spaceBreak;
      }
    }

    const piece = clean.slice(start, end).trim();
    if (piece.length > 0) {
      pieces.push(piece);
    }
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - safeOverlap);
  }

  return pieces;
}

export function chunkDocumentUnits(
  documentId: string,
  documentName: string,
  format: DocumentFormat,
  units: DocumentUnit[],
  options: ChunkOptions
): DocumentChunk[] {
  const chunkSize = Math.max(400, Math.min(3000, options.chunkSize || 1200));
  const chunkOverlap = Math.max(0, Math.min(600, options.chunkOverlap || 200));
  const allChunks: DocumentChunk[] = [];

  for (const unit of units) {
    if (unit.kind === 'sheet') {
      const sheetChunks = chunkSpreadsheetUnit(
        documentId,
        documentName,
        format,
        unit,
        allChunks.length,
        chunkSize
      );
      allChunks.push(...sheetChunks);
    } else {
      const textParts = splitLongText(unit.text, chunkSize, chunkOverlap);
      for (const part of textParts) {
        allChunks.push({
          id: uuidv4(),
          documentId,
          documentName,
          format,
          chunkIndex: allChunks.length,
          text: part,
          tokenEstimate: estimateTokens(part),
          pageNumber: unit.pageNumber,
          sectionTitle: unit.sectionTitle,
          unitLabel: unit.label,
        });
      }
    }
  }

  return allChunks;
}
