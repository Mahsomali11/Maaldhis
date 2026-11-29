export interface DispensingLabelInput {
  storeName: string;
  storePhone?: string;
  patientName: string;
  medicineName: string;
  directions?: string;
  quantity: number;
  unitName?: string;
  batchNumber?: string | null;
  expiryDate?: string | null;
  dispensedDate?: string;
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function generateDispensingLabelHTML(label: DispensingLabelInput): string {
  const dateStr = label.dispensedDate
    ? new Date(label.dispensedDate).toLocaleDateString()
    : new Date().toLocaleDateString();

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Label - ${escapeHtml(label.medicineName)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      width: 58mm;
      padding: 3mm;
      color: #000;
      font-size: 9px;
      line-height: 1.3;
    }
    .hdr { border-bottom: 1px solid #000; padding-bottom: 2px; margin-bottom: 3px; }
    .store { font-weight: 800; font-size: 10px; text-transform: uppercase; }
    .med { font-weight: 800; font-size: 11px; margin: 2px 0; }
    .sig { font-size: 9.5px; font-weight: 600; background: #f3f4f6; padding: 2px 4px; border-radius: 2px; margin: 3px 0; }
    .meta { display: flex; justify-content: space-between; font-size: 8.5px; margin-top: 2px; }
    .foot { border-top: 1px dashed #666; margin-top: 3px; padding-top: 2px; display: flex; justify-content: space-between; font-size: 8px; }
    @media print {
      @page { size: 62mm auto; margin: 1mm; }
      body { width: 58mm; }
    }
    @media screen {
      body { border: 1px solid #ccc; margin: 20px auto; background: #fff; }
    }
  </style>
</head>
<body>
  <div class="hdr">
    <div class="store">${escapeHtml(label.storeName)}</div>
    ${label.storePhone ? `<div style="font-size:8px">Tel: ${escapeHtml(label.storePhone)}</div>` : ''}
  </div>
  <div class="med">${escapeHtml(label.medicineName)}</div>
  <div class="sig">${escapeHtml(label.directions || 'Take as directed by physician')}</div>
  <div class="meta">
    <span><strong>Qty:</strong> ${label.quantity} ${escapeHtml(label.unitName || '')}</span>
    ${label.batchNumber ? `<span><strong>Lot:</strong> ${escapeHtml(label.batchNumber)}</span>` : ''}
  </div>
  <div class="foot">
    <span><strong>Patient:</strong> ${escapeHtml(label.patientName || 'Walk-in')}</span>
    <span>${label.expiryDate ? `Exp: ${escapeHtml(label.expiryDate)} • ` : ''}${dateStr}</span>
  </div>
</body>
</html>`;
}

export function printDispensingLabel(label: DispensingLabelInput) {
  const win = window.open('', '_blank', 'width=320,height=320');
  if (!win) return;
  win.document.write(generateDispensingLabelHTML(label));
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

