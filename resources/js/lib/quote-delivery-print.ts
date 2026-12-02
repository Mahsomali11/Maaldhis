export interface PrintableDocLine {
  item_name: string;
  quantity: number;
  unit_type?: string;
  unit_name?: string;
  conversion_factor?: number;
  base_unit?: string;
  unit_price?: number;
  line_total?: number;
}

export function printQuoteOrDeliveryDocument(params: {
  title: string;
  docNumber: string;
  isDeliveryNote: boolean;
  dateStr?: string;
  storeName?: string;
  storeAddress?: string | null;
  storePhone?: string | null;
  customerLabel: string;
  lines: PrintableDocLine[];
  subtotal?: number;
  taxAmount?: number;
  total?: number;
  formatCurrency: (v: number) => string;
}): boolean {
  const {
    title,
    docNumber,
    isDeliveryNote,
    dateStr,
    storeName,
    storeAddress,
    storePhone,
    customerLabel,
    lines,
    subtotal = 0,
    taxAmount = 0,
    total = 0,
    formatCurrency,
  } = params;

  const rowsHtml = lines
    .map((c, idx) => {
      const factor = c.unit_type === 'wholesale' ? Math.max(1, Number(c.conversion_factor || 1)) : 1;
      const baseQty = Number((Number(c.quantity || 0) * factor).toFixed(3));
      const unitName = c.unit_name || 'Unit';
      const baseUnit = c.base_unit || 'Base';
      return `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${idx + 1}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;"><strong>${c.item_name}</strong>${
            c.unit_type === 'wholesale' && factor > 1
              ? `<br><small style="color:#6b7280;">1 ${unitName} = ${factor} ${baseUnit}</small>`
              : ''
          }</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">${c.quantity} ${unitName}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">${baseQty} ${baseUnit}</td>
          ${
            isDeliveryNote
              ? ''
              : `<td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">${formatCurrency(Number(c.unit_price ?? 0))}</td><td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">${formatCurrency(Number(c.line_total ?? 0))}</td>`
          }
        </tr>`;
    })
    .join('');

  const html = `<!doctype html><html><head><title>${title} ${docNumber}</title></head>
    <body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#111827;max-width:820px;margin:0 auto;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111827;padding-bottom:16px;margin-bottom:20px;">
        <div>
          <h1 style="margin:0;font-size:22px;">${storeName || 'Store'}</h1>
          ${storeAddress ? `<p style="margin:4px 0 0;color:#4b5563;font-size:12px;">${storeAddress}</p>` : ''}
          ${storePhone ? `<p style="margin:2px 0 0;color:#4b5563;font-size:12px;">Tel: ${storePhone}</p>` : ''}
        </div>
        <div style="text-align:right;">
          <h2 style="margin:0;font-size:18px;text-transform:uppercase;letter-spacing:0.06em;">${title}</h2>
          <p style="margin:4px 0 0;font-size:13px;font-weight:700;">${docNumber}</p>
          <p style="margin:2px 0 0;font-size:12px;color:#4b5563;">Date: ${dateStr ? new Date(dateStr).toLocaleDateString() : new Date().toLocaleDateString()}</p>
        </div>
      </div>
      <div style="margin-bottom:18px;font-size:13px;">
        <strong>Customer:</strong> ${customerLabel}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f3f4f6;text-align:left;">
            <th style="padding:8px;">#</th>
            <th style="padding:8px;">Item</th>
            <th style="padding:8px;text-align:right;">Pack / Sold Qty</th>
            <th style="padding:8px;text-align:right;">Base Qty</th>
            ${isDeliveryNote ? '' : '<th style="padding:8px;text-align:right;">Unit Price</th><th style="padding:8px;text-align:right;">Line Total</th>'}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${
        isDeliveryNote
          ? `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:24px;margin-top:48px;font-size:12px;">
          <div style="border-top:1px solid #9ca3af;padding-top:8px;">Prepared By</div>
          <div style="border-top:1px solid #9ca3af;padding-top:8px;">Delivered By</div>
          <div style="border-top:1px solid #9ca3af;padding-top:8px;">Received By (Signature)</div>
        </div>
      `
          : `
        <div style="margin-top:20px;text-align:right;font-size:14px;">
          <div>Subtotal: <strong>${formatCurrency(subtotal)}</strong></div>
          ${taxAmount > 0 ? `<div>Tax: <strong>${formatCurrency(taxAmount)}</strong></div>` : ''}
          <div style="font-size:18px;margin-top:6px;">Estimated Total: <strong>${formatCurrency(total)}</strong></div>
          <p style="font-size:11px;color:#6b7280;margin-top:8px;">Quotation only — stock is not reserved and no payment or ledger entry has been posted.</p>
        </div>
      `
      }
      <div style="margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;text-align:center;font-size:11px;color:#6b7280;">
        Powered by Maaldhis
      </div>
      <script>window.onload = function() { window.print(); };</script>
    </body></html>`;

  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

