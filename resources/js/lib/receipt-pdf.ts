import type { Sale, SaleItem, Customer, Store, PaymentSplit } from '@/types';

export interface ReceiptPdfData {
  sale: Sale;
  items: (SaleItem & { batch_number?: string | null; expiry_date?: string | null; unit_name?: string | null })[];
  customer: Customer | null;
  store: Store;
  cashierName: string;
  formatCurrency: (amount: number) => string;
  paymentMethod?: string;
  paymentSplits?: PaymentSplit[];
}

function pdfText(raw: string): string {
  const normalized = (raw || '')
    .replace(/\u2022/g, '-')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ');
  return normalized
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxWidthPt: number, fontSize: number, avgCharFactor = 0.52): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  const maxChars = Math.max(8, Math.floor(maxWidthPt / (fontSize * avgCharFactor)));
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generate a clean A4 PDF matching the A4 invoice/receipt print layout.
 */
export function generateReceiptPdfBytes(data: ReceiptPdfData): Uint8Array {
  const { sale, items, customer, store, cashierName, formatCurrency, paymentMethod, paymentSplits } = data;
  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 42;
  const contentW = pageW - margin * 2;
  const ops: string[] = [];

  const drawText = (
    x: number,
    yTop: number,
    text: string,
    opts: { font?: 'F1' | 'F2' | 'F3'; size?: number; color?: [number, number, number]; align?: 'left' | 'right' | 'center' } = {}
  ) => {
    const font = opts.font || 'F1';
    const size = opts.size || 10;
    const [r, g, b] = opts.color || [0.18, 0.21, 0.25];
    const yPdf = pageH - yTop;
    const escaped = pdfText(text);
    let drawX = x;
    const estWidth = escaped.length * size * (font === 'F2' ? 0.54 : 0.5);
    if (opts.align === 'right') drawX = x - estWidth;
    else if (opts.align === 'center') drawX = x - estWidth / 2;
    ops.push(`BT /${font} ${size} Tf ${r} ${g} ${b} rg 1 0 0 1 ${drawX.toFixed(2)} ${yPdf.toFixed(2)} Tm (${escaped}) Tj ET`);
  };

  const drawLine = (x1: number, y1Top: number, x2: number, y2Top: number, width = 0.75, color: [number, number, number] = [0.85, 0.87, 0.9]) => {
    const [r, g, b] = color;
    ops.push(`${width} w ${r} ${g} ${b} RG ${x1.toFixed(2)} ${(pageH - y1Top).toFixed(2)} m ${x2.toFixed(2)} ${(pageH - y2Top).toFixed(2)} l S`);
  };

  const drawRect = (
    x: number,
    yTop: number,
    w: number,
    h: number,
    opts: { fill?: [number, number, number]; stroke?: [number, number, number]; lineWidth?: number } = {}
  ) => {
    const yBottom = pageH - (yTop + h);
    if (opts.fill && opts.stroke) {
      ops.push(`${opts.lineWidth ?? 0.75} w ${opts.fill.join(' ')} rg ${opts.stroke.join(' ')} RG ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B`);
    } else if (opts.fill) {
      ops.push(`${opts.fill.join(' ')} rg ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    } else if (opts.stroke) {
      ops.push(`${opts.lineWidth ?? 0.75} w ${opts.stroke.join(' ')} RG ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    }
  };

  let y = margin;

  // 1. Header (Store Info left, INVOICE / Receipt # right)
  drawText(margin, y + 14, store?.store_name || 'Store', { font: 'F2', size: 17, color: [0.18, 0.49, 0.27] });
  let leftY = y + 29;
  if (store?.location) {
    drawText(margin, leftY, store.location, { font: 'F1', size: 9.5, color: [0.4, 0.4, 0.4] });
    leftY += 13;
  }
  if (store?.phone) {
    drawText(margin, leftY, `Tel: ${store.phone}`, { font: 'F1', size: 9.5, color: [0.4, 0.4, 0.4] });
    leftY += 13;
  }
  if (store?.store_code) {
    drawText(margin, leftY, `Store ID: ${store.store_code}`, { font: 'F1', size: 8.5, color: [0.55, 0.55, 0.55] });
    leftY += 12;
  }

  const soldDate = sale.sold_at ? new Date(sale.sold_at) : new Date();
  drawText(pageW - margin, y + 14, 'INVOICE', { font: 'F2', size: 15, align: 'right', color: [0.2, 0.2, 0.2] });
  drawText(pageW - margin, y + 29, `#${sale.receipt_no || 'RECEIPT'}`, { font: 'F2', size: 10, align: 'right', color: [0.35, 0.35, 0.35] });
  drawText(pageW - margin, y + 42, soldDate.toLocaleDateString(), { font: 'F1', size: 9.5, align: 'right', color: [0.4, 0.4, 0.4] });
  drawText(pageW - margin, y + 54, soldDate.toLocaleTimeString(), { font: 'F1', size: 9.5, align: 'right', color: [0.4, 0.4, 0.4] });

  y = Math.max(leftY, y + 62) + 12;

  // 2. Customer / Cashier Box
  const boxH = 54;
  drawRect(margin, y, contentW, boxH, { fill: [0.97, 0.98, 0.98] });
  drawText(margin + 12, y + 15, 'BILL TO', { font: 'F2', size: 8, color: [0.55, 0.55, 0.55] });
  drawText(margin + 12, y + 29, customer?.name || 'Walk-in Customer', { font: 'F2', size: 10.5, color: [0.15, 0.15, 0.15] });
  const custSub = [customer?.phone || '', customer?.address || ''].filter(Boolean).join('  |  ');
  if (custSub) {
    drawText(margin + 12, y + 42, custSub, { font: 'F1', size: 9, color: [0.4, 0.4, 0.4] });
  }

  const resolvedMethod = (paymentMethod || sale.sale_type || 'Cash').toUpperCase();
  drawText(pageW - margin - 12, y + 15, 'SERVED BY', { font: 'F2', size: 8, align: 'right', color: [0.55, 0.55, 0.55] });
  drawText(pageW - margin - 12, y + 29, cashierName || 'Staff', { font: 'F2', size: 10.5, align: 'right', color: [0.15, 0.15, 0.15] });
  drawText(pageW - margin - 12, y + 42, `Payment: ${resolvedMethod}`, { font: 'F1', size: 9, align: 'right', color: [0.4, 0.4, 0.4] });

  y += boxH + 16;

  if (sale.status === 'returned') {
    drawRect(margin, y, contentW, 24, { fill: [1, 0.93, 0.93], stroke: [0.95, 0.75, 0.75] });
    drawText(margin + contentW / 2, y + 15, 'RETURNED / REFUNDED', { font: 'F2', size: 10, align: 'center', color: [0.8, 0, 0] });
    y += 34;
  }

  // 3. Items Table
  const cIdx = margin + 10;
  const cItem = margin + 32;
  const cQty = margin + 315;
  const cPrice = margin + 405;
  const cTotal = pageW - margin - 10;

  drawRect(margin, y, contentW, 24, { fill: [0.94, 0.94, 0.94] });
  drawText(cIdx, y + 15, '#', { font: 'F2', size: 8.5, color: [0.4, 0.4, 0.4] });
  drawText(cItem, y + 15, 'ITEM', { font: 'F2', size: 8.5, color: [0.4, 0.4, 0.4] });
  drawText(cQty, y + 15, 'QTY', { font: 'F2', size: 8.5, align: 'center', color: [0.4, 0.4, 0.4] });
  drawText(cPrice, y + 15, 'UNIT PRICE', { font: 'F2', size: 8.5, align: 'right', color: [0.4, 0.4, 0.4] });
  drawText(cTotal, y + 15, 'TOTAL', { font: 'F2', size: 8.5, align: 'right', color: [0.4, 0.4, 0.4] });
  y += 24;

  if (items.length === 0) {
    drawText(margin + contentW / 2, y + 20, 'No line items recorded.', { font: 'F3', size: 9.5, align: 'center', color: [0.5, 0.5, 0.5] });
    y += 34;
  } else {
    items.forEach((item, idx) => {
      const nameLines = wrapText(item.item_name || 'Item', 245, 9.5);
      const lotInfo = [
        item.batch_number && item.batch_number !== 'N/A' ? `Lot: ${item.batch_number}` : '',
        item.expiry_date ? `Exp: ${item.expiry_date}` : '',
      ].filter(Boolean).join('  ');
      const lotLines = lotInfo ? [lotInfo] : [];
      const rowH = Math.max(28, (nameLines.length + lotLines.length) * 12 + 12);

      drawText(cIdx, y + 16, String(idx + 1), { font: 'F1', size: 9, color: [0.4, 0.4, 0.4] });
      let textY = y + 16;
      for (const l of nameLines) {
        drawText(cItem, textY, l, { font: 'F2', size: 9.5, color: [0.15, 0.15, 0.15] });
        textY += 12;
      }
      for (const l of lotLines) {
        drawText(cItem, textY, l, { font: 'F1', size: 8, color: [0.45, 0.45, 0.45] });
        textY += 11;
      }

      drawText(cQty, y + 16, String(item.quantity), { font: 'F1', size: 9.5, align: 'center', color: [0.2, 0.2, 0.2] });
      drawText(cPrice, y + 16, formatCurrency(Number(item.sell_price || 0)), { font: 'F1', size: 9.5, align: 'right', color: [0.2, 0.2, 0.2] });
      drawText(cTotal, y + 16, formatCurrency(Number(item.line_total || 0)), { font: 'F2', size: 9.5, align: 'right', color: [0.15, 0.15, 0.15] });

      y += rowH;
      drawLine(margin, y, pageW - margin, y, 0.5, [0.92, 0.92, 0.92]);
    });
  }

  y += 18;

  // 4. Totals Block (right-aligned 220pt wide)
  const totXLeft = pageW - margin - 220;
  const totXRight = pageW - margin;

  if (Number(sale.discount || 0) > 0 || Number(sale.tax || 0) > 0) {
    drawText(totXLeft, y, 'Subtotal', { font: 'F1', size: 9.5, color: [0.4, 0.4, 0.4] });
    drawText(totXRight, y, formatCurrency(Number(sale.subtotal || 0)), { font: 'F1', size: 9.5, align: 'right' });
    y += 16;
  }
  if (Number(sale.discount || 0) > 0) {
    drawText(totXLeft, y, 'Discount', { font: 'F1', size: 9.5, color: [0.4, 0.4, 0.4] });
    drawText(totXRight, y, `-${formatCurrency(Number(sale.discount))}`, { font: 'F1', size: 9.5, align: 'right', color: [0.8, 0, 0] });
    y += 16;
  }
  if (Number(sale.tax || 0) > 0) {
    drawText(totXLeft, y, `Tax${sale.tax_rate ? ` (${sale.tax_rate}%)` : ''}`, { font: 'F1', size: 9.5, color: [0.4, 0.4, 0.4] });
    drawText(totXRight, y, formatCurrency(Number(sale.tax)), { font: 'F1', size: 9.5, align: 'right' });
    y += 16;
  }

  drawLine(totXLeft, y - 4, totXRight, y - 4, 1.25, [0.2, 0.2, 0.2]);
  y += 12;
  drawText(totXLeft, y, 'TOTAL', { font: 'F2', size: 12, color: [0.15, 0.15, 0.15] });
  drawText(totXRight, y, formatCurrency(Number(sale.total || 0)), { font: 'F2', size: 12, align: 'right', color: [0.18, 0.49, 0.27] });
  y += 18;

  drawText(totXLeft, y, 'Amount Paid', { font: 'F1', size: 9.5, color: [0.4, 0.4, 0.4] });
  drawText(totXRight, y, formatCurrency(Number(sale.paid_amount || 0)), { font: 'F2', size: 9.5, align: 'right' });
  y += 15;

  if (paymentSplits && paymentSplits.length > 1) {
    for (const sp of paymentSplits) {
      drawText(totXLeft + 10, y, `- ${sp.account_name || sp.method}`, { font: 'F1', size: 8.5, color: [0.45, 0.45, 0.45] });
      drawText(totXRight, y, formatCurrency(Number(sp.amount || 0)), { font: 'F1', size: 8.5, align: 'right', color: [0.35, 0.35, 0.35] });
      y += 13;
    }
  }

  if (Number(sale.outstanding_amount || 0) > 0) {
    drawText(totXLeft, y, 'Credit Balance', { font: 'F2', size: 9.5, color: [0.8, 0, 0] });
    drawText(totXRight, y, formatCurrency(Number(sale.outstanding_amount)), { font: 'F2', size: 9.5, align: 'right', color: [0.8, 0, 0] });
    y += 15;
  } else if (Number(sale.paid_amount || 0) > Number(sale.total || 0)) {
    drawText(totXLeft, y, 'Change', { font: 'F1', size: 9.5, color: [0.4, 0.4, 0.4] });
    drawText(totXRight, y, formatCurrency(Number(sale.paid_amount) - Number(sale.total)), { font: 'F1', size: 9.5, align: 'right' });
    y += 15;
  }

  // 5. Footer
  const footerY = Math.max(y + 30, pageH - 80);
  drawLine(margin, footerY, pageW - margin, footerY, 0.6, [0.88, 0.88, 0.88]);
  const thankYou = store?.receipt_thank_you_message || 'Thank you for your purchase!';
  drawText(pageW / 2, footerY + 18, thankYou, { font: 'F1', size: 9.5, align: 'center', color: [0.35, 0.35, 0.35] });
  if (store?.receipt_footer_text) {
    drawText(pageW / 2, footerY + 31, store.receipt_footer_text, { font: 'F1', size: 8.5, align: 'center', color: [0.5, 0.5, 0.5] });
  }
  drawText(pageW / 2, footerY + 46, 'Powered by Maaldhis', { font: 'F3', size: 8, align: 'center', color: [0.6, 0.6, 0.6] });

  const stream = ops.join('\n');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>\nendobj\n',
    `7 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

