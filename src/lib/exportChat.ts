import { jsPDF } from 'jspdf';
import type { ChatThread } from '../../shared/types.ts';

function sanitizeFilename(title: string): string {
  const clean = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return clean || 'folio-conversation';
}

export function downloadChatAsTxt(chat: ChatThread) {
  const lines: string[] = [
    `Folio RAG — ${chat.title}`,
    `Exported: ${new Date().toLocaleString()}`,
    '='.repeat(60),
    '',
  ];

  for (const msg of chat.messages) {
    const speaker = msg.role === 'user' ? 'YOU' : 'FOLIO RAG';
    const time = new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    lines.push(`${speaker} (${time}):`);
    lines.push(msg.content);

    if (msg.citations && msg.citations.length > 0) {
      lines.push('');
      lines.push('Sources:');
      for (const c of msg.citations) {
        lines.push(`  [${c.index}] ${c.documentName} — ${c.unitLabel}`);
      }
    }

    lines.push('');
    lines.push('-'.repeat(40));
    lines.push('');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(chat.title)}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadChatAsPdf(chat: ChatThread) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const marginX = 48;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxWidth = pageWidth - marginX * 2;
  let y = 56;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 52) {
      doc.addPage();
      y = 52;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(chat.title || 'Folio RAG Conversation', maxWidth);
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 20 + 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Exported from Folio RAG on ${new Date().toLocaleString()}`, marginX, y);
  y += 18;

  doc.setDrawColor(226, 232, 240);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 20;

  for (const msg of chat.messages) {
    ensureSpace(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(msg.role === 'user' ? 37 : 15, msg.role === 'user' ? 99 : 23, msg.role === 'user' ? 235 : 42);
    const label = msg.role === 'user' ? 'Question' : 'Answer';
    doc.text(label, marginX, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(30, 41, 59);
    const wrapped = doc.splitTextToSize(msg.content.replace(/[`#*]/g, ''), maxWidth);
    for (const line of wrapped) {
      ensureSpace(15);
      doc.text(line, marginX, y);
      y += 14.5;
    }

    if (msg.citations && msg.citations.length > 0) {
      y += 4;
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      for (const c of msg.citations) {
        ensureSpace(14);
        const citeLine = `[${c.index}] ${c.documentName} — ${c.unitLabel}`;
        const citeWrapped = doc.splitTextToSize(citeLine, maxWidth - 12);
        doc.text(citeWrapped, marginX + 12, y);
        y += citeWrapped.length * 11.5;
      }
    }

    y += 12;
    doc.setDrawColor(241, 245, 249);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 14;
  }

  doc.save(`${sanitizeFilename(chat.title)}.pdf`);
}
