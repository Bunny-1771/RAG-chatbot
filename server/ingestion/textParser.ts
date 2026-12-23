import { v4 as uuidv4 } from 'uuid';
import type { DocumentUnit } from '../../shared/types.ts';

export function parseTextOrMarkdown(buffer: Buffer, isMarkdown: boolean): DocumentUnit[] {
  const raw = buffer.toString('utf8').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').trim();
  if (!raw) return [];

  if (!isMarkdown) {
    // Group plain text into logical sections (~3500 chars) separated at paragraph boundaries
    const paragraphs = raw.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    const units: DocumentUnit[] = [];
    let buf: string[] = [];
    let bufLen = 0;

    const flush = () => {
      if (buf.length === 0) return;
      const idx = units.length + 1;
      units.push({
        id: uuidv4(),
        index: units.length,
        label: `Section ${idx}`,
        kind: 'section',
        sectionTitle: `Section ${idx}`,
        text: buf.join('\n\n'),
      });
      buf = [];
      bufLen = 0;
    };

    for (const para of paragraphs) {
      if (bufLen + para.length > 3500 && buf.length > 0) {
        flush();
      }
      buf.push(para);
      bufLen += para.length + 2;
    }
    flush();
    return units;
  }

  // Markdown: split on headings (# through ####)
  const lines = raw.split('\n');
  const units: DocumentUnit[] = [];
  let currentTitle = 'Introduction';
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
    const match = line.match(/^(#{1,4})\s+(.+)$/);
    if (match) {
      if (currentLines.some((l) => l.trim().length > 0)) {
        flush();
        currentLines = [];
      }
      currentTitle = match[2].trim().slice(0, 80);
      currentLines.push(line);
    } else {
      currentLines.push(line);
    }
  }
  flush();

  return units;
}
