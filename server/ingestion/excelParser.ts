import * as XLSX from 'xlsx';
import { v4 as uuidv4 } from 'uuid';
import type { DocumentUnit } from '../../shared/types.ts';

const MAX_PREVIEW_ROWS = 500;

function formatCell(val: unknown): string | number | boolean | null {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'boolean') return val;
  return String(val).trim();
}

export function parseExcelDocument(buffer: Buffer, filename: string): DocumentUnit[] {
  const isCsv = filename.toLowerCase().endsWith('.csv');
  const workbook = isCsv
    ? XLSX.read(buffer.toString('utf8'), { type: 'string', raw: false })
    : XLSX.read(buffer, { type: 'buffer', cellDates: true });

  const units: DocumentUnit[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: null,
      blankrows: false,
    });

    if (rawRows.length === 0) continue;

    // Identify first non-empty row as header
    const headerRowIdx = rawRows.findIndex((row) =>
      Array.isArray(row) && row.some((c) => c !== null && c !== undefined && String(c).trim() !== '')
    );
    if (headerRowIdx === -1) continue;

    const maxCols = Math.max(
      ...rawRows.slice(headerRowIdx, headerRowIdx + 100).map((r) => (Array.isArray(r) ? r.length : 0))
    );
    if (maxCols === 0) continue;

    const rawHeader = rawRows[headerRowIdx] as unknown[];
    const headers: string[] = Array.from({ length: maxCols }, (_, i) => {
      const h = rawHeader[i];
      const text = h !== null && h !== undefined ? String(h).trim() : '';
      return text || `Column ${i + 1}`;
    });

    const dataRows: Array<Array<string | number | boolean | null>> = [];
    for (let r = headerRowIdx + 1; r < rawRows.length; r++) {
      const row = rawRows[r];
      if (!Array.isArray(row)) continue;
      const formatted = Array.from({ length: maxCols }, (_, i) => formatCell(row[i]));
      if (formatted.every((c) => c === null)) continue;
      dataRows.push(formatted);
    }

    // Build readable text representation preserving sheet & row numbers
    const lines: string[] = [
      `Sheet: ${sheetName}`,
      `Columns: ${headers.join(' | ')}`,
      `Total Data Rows: ${dataRows.length}`,
      '',
    ];

    for (let i = 0; i < dataRows.length; i++) {
      const rowNum = headerRowIdx + i + 2; // 1-based Excel row number
      const pairs = headers
        .map((h, colIdx) => {
          const v = dataRows[i][colIdx];
          return v !== null ? `${h}: ${v}` : null;
        })
        .filter(Boolean);
      lines.push(`Row ${rowNum} | ${pairs.join('; ')}`);
    }

    units.push({
      id: uuidv4(),
      index: units.length,
      label: `Sheet: ${sheetName}`,
      kind: 'sheet',
      sheetName,
      text: lines.join('\n'),
      headers,
      rows: dataRows.slice(0, MAX_PREVIEW_ROWS),
      rowCount: dataRows.length,
    });
  }

  return units;
}
