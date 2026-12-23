import type { ExcelCalculationResult } from '../../shared/types.ts';
import { db } from '../store/persistence.ts';

const NUMERIC_QUERY_PATTERN =
  /\b(sum|total|average|avg|mean|min|minimum|max|maximum|lowest|highest|median|std|deviation|count|how many|compare|comparison|budget|difference|variance|percent|percentage|ratio|rank|top|bottom|calculate|statistics|stats|summary)\b/i;

function parseNumericValue(val: string | number | boolean | null): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return null;
  const cleaned = val.replace(/[$,€£%\s,]/g, '').trim();
  if (!cleaned || cleaned === '-') return null;
  // Handle accounting negatives like (1234.50)
  const negMatch = cleaned.match(/^\(([0-9.]+)\)$/);
  const numStr = negMatch ? `-${negMatch[1]}` : cleaned;
  const num = Number(numStr);
  return Number.isFinite(num) && /^-?\d+(\.\d+)?$/.test(numStr) ? num : null;
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1000) {
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function computeMedian(sorted: number[]): number {
  const len = sorted.length;
  if (len === 0) return 0;
  const mid = Math.floor(len / 2);
  return len % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function computeStdDev(nums: number[], mean: number): number {
  if (nums.length <= 1) return 0;
  const variance = nums.reduce((acc, x) => acc + Math.pow(x - mean, 2), 0) / nums.length;
  return Math.sqrt(variance);
}

export function shouldRunExcelIntelligence(query: string): boolean {
  return NUMERIC_QUERY_PATTERN.test(query);
}

export function runExcelCalculations(
  workspaceId: string,
  query: string,
  documentIds?: string[]
): ExcelCalculationResult[] {
  const docs = db
    .listDocuments(workspaceId)
    .filter((d) => d.status === 'ready' && (d.format === 'xlsx' || d.format === 'xls' || d.format === 'csv'))
    .filter((d) => !documentIds || documentIds.length === 0 || documentIds.includes(d.id));

  if (docs.length === 0) return [];

  const queryLower = query.toLowerCase();
  const results: ExcelCalculationResult[] = [];

  for (const doc of docs) {
    const units = db.getDocumentUnits(workspaceId, doc.id).filter((u) => u.kind === 'sheet');
    for (const unit of units) {
      const headers = unit.headers ?? [];
      const rows = unit.rows ?? [];
      if (headers.length === 0 || rows.length === 0) continue;

      const metrics: ExcelCalculationResult['metrics'] = [];

      for (let colIdx = 0; colIdx < headers.length; colIdx++) {
        const colName = headers[colIdx];
        const nums: number[] = [];
        for (const row of rows) {
          const parsed = parseNumericValue(row[colIdx] ?? null);
          if (parsed !== null) nums.push(parsed);
        }
        // Only treat column as numeric if at least 2 values and >= 40% of non-empty cells parse cleanly
        const nonEmptyCount = rows.filter((r) => r[colIdx] !== null && r[colIdx] !== '').length;
        if (nums.length < 2 || nums.length / Math.max(1, nonEmptyCount) < 0.4) continue;

        // Skip obvious sequential year/ID columns unless user explicitly asks about them
        const isYearLike =
          /^(year|id|index|sno|s\.no|row|no\.?)$/i.test(colName.trim()) &&
          !queryLower.includes(colName.toLowerCase());
        if (isYearLike) continue;

        const sorted = [...nums].sort((a, b) => a - b);
        const sum = nums.reduce((a, b) => a + b, 0);
        const average = sum / nums.length;
        const min = sorted[0];
        const max = sorted[sorted.length - 1];
        const median = computeMedian(sorted);
        const stdDev = computeStdDev(nums, average);

        metrics.push({
          column: colName,
          count: nums.length,
          sum,
          average,
          min,
          max,
          median,
          stdDev,
        });
      }

      if (metrics.length === 0) continue;

      const tableLines = [
        '| Column | Count | Sum | Average | Min | Max | Median | Std Dev |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
        ...metrics.map(
          (m) =>
            `| ${m.column} | ${m.count} | ${fmt(m.sum)} | ${fmt(m.average)} | ${fmt(m.min)} | ${fmt(m.max)} | ${fmt(m.median)} | ${fmt(m.stdDev)} |`
        ),
      ];

      // Also build a quick category breakdown if the first text column looks like labels
      const labelColIdx = headers.findIndex((_, i) => !metrics.some((m) => m.column === headers[i]));
      let summary = `Computed deterministic statistics across ${rows.length} rows (${unit.rowCount ?? rows.length} total) in sheet "${unit.sheetName}" of ${doc.filename}.`;
      if (labelColIdx >= 0 && metrics.length > 0) {
        const primaryMetric =
          metrics.find((m) => queryLower.includes(m.column.toLowerCase())) ?? metrics[0];
        const primaryIdx = headers.indexOf(primaryMetric.column);
        const grouped = new Map<string, number>();
        for (const row of rows) {
          const label = String(row[labelColIdx] ?? '').trim();
          const num = parseNumericValue(row[primaryIdx] ?? null);
          if (!label || num === null) continue;
          grouped.set(label, (grouped.get(label) ?? 0) + num);
        }
        if (grouped.size >= 2 && grouped.size <= 15) {
          const breakdown = Array.from(grouped.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([k, v]) => `${k}: ${fmt(v)}`)
            .join(', ');
          summary += ` Grouped totals for "${primaryMetric.column}" by "${headers[labelColIdx]}": ${breakdown}.`;
        }
      }

      results.push({
        documentId: doc.id,
        documentName: doc.filename,
        sheetName: unit.sheetName ?? unit.label,
        summary,
        tableMarkdown: tableLines.join('\n'),
        metrics,
      });
    }
  }

  return results.slice(0, 8);
}
