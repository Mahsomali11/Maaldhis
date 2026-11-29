import type { Prescription, PrescriptionItem } from '@/lib/pharmacy';
import type { Store } from '@/types';

export interface PrescriptionPdfInput {
  prescription: Prescription;
  items: PrescriptionItem[];
  store?: Partial<Store> | null;
  patientName: string;
  patientPhone?: string;
  patientCode?: string;
  ageLabel?: string | null;
  genderLabel?: string;
  doctorName: string;
  doctorSpecialty?: string;
  doctorClinic?: string;
  issueDate: string;
}

/** Escape special characters for PDF literal strings and normalize non-Latin1 glyphs. */
function pdfText(raw: string): string {
  const normalized = (raw || '')
    .replace(/\u211E/g, 'Rx')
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

/** Word-wrap text into lines that fit within maxWidthPt at fontSize. */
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
 * Generate a clean, vector A4 PDF matching the International Medical / Pharmacy Prescription (Rx) layout.
 */
export function generatePrescriptionPdfBytes(input: PrescriptionPdfInput): Uint8Array {
  const {
    prescription,
    items,
    store,
    patientName,
    patientPhone,
    patientCode,
    ageLabel,
    genderLabel,
    doctorName,
    doctorSpecialty,
    doctorClinic,
    issueDate,
  } = input;

  const pageW = 595.28; // A4 width in pt
  const pageH = 841.89; // A4 height in pt
  const margin = 42;
  const contentW = pageW - margin * 2;

  const ops: string[] = [];

  const drawText = (
    x: number,
    yTop: number,
    text: string,
    opts: { font?: 'F1' | 'F2' | 'F3' | 'F4'; size?: number; color?: [number, number, number]; align?: 'left' | 'right' | 'center' } = {}
  ) => {
    const font = opts.font || 'F1';
    const size = opts.size || 10;
    const [r, g, b] = opts.color || [0.06, 0.09, 0.16];
    const yPdf = pageH - yTop;
    const escaped = pdfText(text);
    let drawX = x;
    const estWidth = escaped.length * size * (font === 'F2' ? 0.54 : 0.5);
    if (opts.align === 'right') drawX = x - estWidth;
    else if (opts.align === 'center') drawX = x - estWidth / 2;

    ops.push(`BT /${font} ${size} Tf ${r} ${g} ${b} rg 1 0 0 1 ${drawX.toFixed(2)} ${yPdf.toFixed(2)} Tm (${escaped}) Tj ET`);
  };

  const drawLine = (x1: number, y1Top: number, x2: number, y2Top: number, width = 0.75, color: [number, number, number] = [0.8, 0.84, 0.88]) => {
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

  // 1. Header: Rx emblem + Clinic Name + Prescription #
  drawRect(margin, y, 36, 36, { stroke: [0.06, 0.09, 0.16], lineWidth: 1.5 });
  drawText(margin + 18, y + 24, 'Rx', { font: 'F4', size: 17, align: 'center', color: [0.06, 0.09, 0.16] });

  const clinicName = (store?.store_name || 'Medical & Pharmacy Dispensary').toUpperCase();
  drawText(margin + 48, y + 14, clinicName, { font: 'F2', size: 14, color: [0.06, 0.09, 0.16] });
  let headerLeftY = y + 28;
  if (store?.location) {
    drawText(margin + 48, headerLeftY, store.location, { font: 'F1', size: 9, color: [0.39, 0.45, 0.55] });
    headerLeftY += 12;
  }
  if (store?.phone) {
    drawText(margin + 48, headerLeftY, `Tel: ${store.phone}`, { font: 'F1', size: 9, color: [0.39, 0.45, 0.55] });
    headerLeftY += 12;
  }

  // Right-aligned Rx Metadata
  drawText(pageW - margin, y + 10, 'MEDICAL PRESCRIPTION', { font: 'F2', size: 8, align: 'right', color: [0.39, 0.45, 0.55] });
  drawText(pageW - margin, y + 24, prescription.prescription_number, { font: 'F2', size: 11, align: 'right', color: [0.06, 0.09, 0.16] });
  drawText(pageW - margin, y + 37, `Issue Date: ${issueDate}`, { font: 'F1', size: 9, align: 'right', color: [0.39, 0.45, 0.55] });

  y = Math.max(headerLeftY, y + 46) + 10;
  drawLine(margin, y, pageW - margin, y, 1.5, [0.06, 0.09, 0.16]);
  y += 20;

  // 2. Patient & Prescriber Two-Column Block
  const colMid = margin + contentW / 2;
  const colStart = y;

  drawText(margin, y, 'PATIENT INFORMATION', { font: 'F2', size: 8, color: [0.39, 0.45, 0.55] });
  drawText(margin, y + 16, patientName, { font: 'F2', size: 12, color: [0.06, 0.09, 0.16] });
  const patientMeta = [
    patientPhone ? `Tel: ${patientPhone}` : '',
    patientCode ? `ID: ${patientCode}` : '',
    ageLabel || '',
    genderLabel ? genderLabel.charAt(0).toUpperCase() + genderLabel.slice(1) : '',
  ].filter(Boolean).join('  |  ');
  if (patientMeta) {
    drawText(margin, y + 31, patientMeta, { font: 'F1', size: 9, color: [0.35, 0.41, 0.51] });
  }

  const drDisplay = doctorName.startsWith('Dr.') ? doctorName : `Dr. ${doctorName}`;
  drawText(colMid + 16, y, 'PRESCRIBING PHYSICIAN', { font: 'F2', size: 8, color: [0.39, 0.45, 0.55] });
  drawText(colMid + 16, y + 16, drDisplay, { font: 'F2', size: 12, color: [0.06, 0.09, 0.16] });
  let rightMetaY = y + 31;
  const drSub = [doctorSpecialty, doctorClinic].filter(Boolean).join(' - ');
  if (drSub) {
    drawText(colMid + 16, rightMetaY, drSub, { font: 'F1', size: 9, color: [0.35, 0.41, 0.51] });
    rightMetaY += 13;
  }
  drawText(colMid + 16, rightMetaY, `Diagnosis: ${prescription.diagnosis || 'General Clinical Evaluation'}`, {
    font: 'F1',
    size: 9,
    color: [0.2, 0.25, 0.33],
  });

  drawLine(colMid, colStart - 4, colMid, Math.max(colStart + 42, rightMetaY + 6), 0.75, [0.85, 0.88, 0.92]);
  y = Math.max(colStart + 44, rightMetaY + 14);
  drawLine(margin, y, pageW - margin, y, 0.75, [0.85, 0.88, 0.92]);
  y += 22;

  // 3. Medications (Rx) Table
  drawText(margin, y, 'Rx  PRESCRIBED MEDICATIONS', { font: 'F2', size: 9, color: [0.2, 0.25, 0.33] });
  drawText(pageW - margin, y, `${items.length} ${items.length === 1 ? 'item' : 'items'}`, {
    font: 'F1',
    size: 9,
    align: 'right',
    color: [0.39, 0.45, 0.55],
  });
  y += 12;

  // Column geometry
  const cIdx = margin;
  const cMed = margin + 26;
  const cDos = margin + 190;
  const cDir = margin + 325;
  const cQty = pageW - margin - 8;

  // Table header
  drawRect(margin, y, contentW, 24, { fill: [0.97, 0.98, 0.99], stroke: [0.78, 0.82, 0.87], lineWidth: 0.75 });
  drawText(cIdx + 10, y + 15, '#', { font: 'F2', size: 8, color: [0.35, 0.41, 0.51] });
  drawText(cMed, y + 15, 'MEDICATION', { font: 'F2', size: 8, color: [0.35, 0.41, 0.51] });
  drawText(cDos, y + 15, 'DOSAGE & REGIMEN', { font: 'F2', size: 8, color: [0.35, 0.41, 0.51] });
  drawText(cDir, y + 15, 'DIRECTIONS (SIG.)', { font: 'F2', size: 8, color: [0.35, 0.41, 0.51] });
  drawText(cQty, y + 15, 'QTY', { font: 'F2', size: 8, align: 'right', color: [0.35, 0.41, 0.51] });
  y += 24;

  if (items.length === 0) {
    drawRect(margin, y, contentW, 34, { stroke: [0.85, 0.88, 0.92] });
    drawText(margin + contentW / 2, y + 20, 'No medications recorded on this prescription.', {
      font: 'F3',
      size: 9,
      align: 'center',
      color: [0.45, 0.5, 0.58],
    });
    y += 34;
  } else {
    items.forEach((item, idx) => {
      const medLines = wrapText(item.medicine_name || 'Medicine', 152, 10);
      const genLines = item.generic_name ? wrapText(item.generic_name, 152, 8.5) : [];
      const regText = [item.dosage, item.frequency].filter(Boolean).join(' - ') || 'As directed';
      const regLines = wrapText(regText, 125, 9.5);
      const durLines = item.duration ? wrapText(`Duration: ${item.duration}`, 125, 8.5) : [];
      const dirLines = item.instructions ? wrapText(item.instructions, 115, 9) : ['-'];

      const maxLines = Math.max(
        medLines.length + genLines.length,
        regLines.length + durLines.length,
        dirLines.length,
        2
      );
      const rowH = Math.max(36, maxLines * 13 + 14);

      drawRect(margin, y, contentW, rowH, { stroke: [0.85, 0.88, 0.92], lineWidth: 0.6 });
      drawText(cIdx + 10, y + 16, String(idx + 1), { font: 'F1', size: 9, color: [0.45, 0.5, 0.58] });

      let mY = y + 16;
      for (const l of medLines) {
        drawText(cMed, mY, l, { font: 'F2', size: 10, color: [0.06, 0.09, 0.16] });
        mY += 12;
      }
      for (const l of genLines) {
        drawText(cMed, mY, l, { font: 'F3', size: 8.5, color: [0.42, 0.47, 0.55] });
        mY += 11;
      }

      let rY = y + 16;
      for (const l of regLines) {
        drawText(cDos, rY, l, { font: 'F2', size: 9.5, color: [0.15, 0.2, 0.28] });
        rY += 12;
      }
      for (const l of durLines) {
        drawText(cDos, rY, l, { font: 'F1', size: 8.5, color: [0.42, 0.47, 0.55] });
        rY += 11;
      }

      let dY = y + 16;
      for (const l of dirLines) {
        drawText(cDir, dY, l, { font: 'F1', size: 9, color: [0.15, 0.2, 0.28] });
        dY += 12;
      }

      drawText(cQty, y + 16, String(item.quantity ?? 1), { font: 'F2', size: 10, align: 'right', color: [0.06, 0.09, 0.16] });
      if (item.unit_name) {
        drawText(cQty, y + 28, item.unit_name, { font: 'F1', size: 8.5, align: 'right', color: [0.42, 0.47, 0.55] });
      }

      y += rowH;
    });
  }

  y += 18;

  // 4. Clinical Notes (if present)
  if (prescription.notes) {
    const noteLines = wrapText(prescription.notes, contentW - 24, 9);
    const boxH = Math.max(36, noteLines.length * 12 + 22);
    drawRect(margin, y, contentW, boxH, { fill: [0.97, 0.98, 0.99], stroke: [0.85, 0.88, 0.92] });
    drawText(margin + 12, y + 14, 'CLINICAL NOTES', { font: 'F2', size: 8, color: [0.39, 0.45, 0.55] });
    let nY = y + 28;
    for (const l of noteLines) {
      drawText(margin + 12, nY, l, { font: 'F1', size: 9, color: [0.2, 0.25, 0.33] });
      nY += 12;
    }
    y += boxH + 18;
  }

  // 5. Footer: Safety Notice + Prescriber Signature Line
  const footerY = Math.max(y + 12, pageH - 130);
  drawLine(margin, footerY, pageW - margin, footerY, 0.75, [0.85, 0.88, 0.92]);

  drawText(margin, footerY + 20, 'Pharmacy Dispensing & Safety Notice', { font: 'F2', size: 9, color: [0.2, 0.25, 0.33] });
  drawText(margin, footerY + 33, 'Take medications strictly as prescribed. Verify patient identity, allergies,', {
    font: 'F1',
    size: 8.5,
    color: [0.42, 0.47, 0.55],
  });
  drawText(margin, footerY + 44, 'and expiry dates prior to dispensing.', {
    font: 'F1',
    size: 8.5,
    color: [0.42, 0.47, 0.55],
  });
  drawText(margin, footerY + 60, `Status: ${String(prescription.status || 'pending').toUpperCase()}`, {
    font: 'F2',
    size: 8,
    color: [0.35, 0.41, 0.51],
  });

  // Signature block on right
  const sigX1 = pageW - margin - 175;
  const sigX2 = pageW - margin;
  drawLine(sigX1, footerY + 42, sigX2, footerY + 42, 0.8, [0.55, 0.6, 0.68]);
  drawText(sigX2, footerY + 55, drDisplay, { font: 'F2', size: 9.5, align: 'right', color: [0.06, 0.09, 0.16] });
  drawText(sigX2, footerY + 67, 'PRESCRIBER SIGNATURE & STAMP', { font: 'F1', size: 7.5, align: 'right', color: [0.42, 0.47, 0.55] });

  // Assemble PDF 1.4 binary with exact byte offsets
  const stream = ops.join('\n');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >> /Contents 8 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>\nendobj\n',
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>\nendobj\n',
    `8 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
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

export async function shareOrDownloadPrescriptionPdf(
  input: PrescriptionPdfInput
): Promise<'shared' | 'downloaded'> {
  const bytes = generatePrescriptionPdfBytes(input);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const safeRx = (input.prescription.prescription_number || 'RX-Prescription').replace(/[^a-zA-Z0-9_-]/g, '-');
  const fileName = `${safeRx}.pdf`;
  const pdfFile = new File([blob], fileName, { type: 'application/pdf' });

  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [pdfFile] })) {
    try {
      await nav.share({
        files: [pdfFile],
        title: `Prescription ${input.prescription.prescription_number}`,
        text: `Medical Prescription ${input.prescription.prescription_number} for ${input.patientName}`,
      });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'shared';
      }
      // Fall through to clean PDF download on unexpected share error
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

