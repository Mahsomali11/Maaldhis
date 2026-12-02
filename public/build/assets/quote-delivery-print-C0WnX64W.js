function z(m){const{title:d,docNumber:r,isDeliveryNote:i,dateStr:s,storeName:y,storeAddress:a,storePhone:p,customerLabel:b,lines:h,subtotal:c=0,taxAmount:l=0,total:u=0,formatCurrency:e}=m,f=h.map((t,$)=>{const n=t.unit_type==="wholesale"?Math.max(1,Number(t.conversion_factor||1)):1,w=Number((Number(t.quantity||0)*n).toFixed(3)),g=t.unit_name||"Unit",x=t.base_unit||"Base";return`
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${$+1}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;"><strong>${t.item_name}</strong>${t.unit_type==="wholesale"&&n>1?`<br><small style="color:#6b7280;">1 ${g} = ${n} ${x}</small>`:""}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">${t.quantity} ${g}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">${w} ${x}</td>
          ${i?"":`<td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">${e(Number(t.unit_price??0))}</td><td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;">${e(Number(t.line_total??0))}</td>`}
        </tr>`}).join(""),v=`<!doctype html><html><head><title>${d} ${r}</title></head>
    <body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#111827;max-width:820px;margin:0 auto;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111827;padding-bottom:16px;margin-bottom:20px;">
        <div>
          <h1 style="margin:0;font-size:22px;">${y||"Store"}</h1>
          ${a?`<p style="margin:4px 0 0;color:#4b5563;font-size:12px;">${a}</p>`:""}
          ${p?`<p style="margin:2px 0 0;color:#4b5563;font-size:12px;">Tel: ${p}</p>`:""}
        </div>
        <div style="text-align:right;">
          <h2 style="margin:0;font-size:18px;text-transform:uppercase;letter-spacing:0.06em;">${d}</h2>
          <p style="margin:4px 0 0;font-size:13px;font-weight:700;">${r}</p>
          <p style="margin:2px 0 0;font-size:12px;color:#4b5563;">Date: ${s?new Date(s).toLocaleDateString():new Date().toLocaleDateString()}</p>
        </div>
      </div>
      <div style="margin-bottom:18px;font-size:13px;">
        <strong>Customer:</strong> ${b}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f3f4f6;text-align:left;">
            <th style="padding:8px;">#</th>
            <th style="padding:8px;">Item</th>
            <th style="padding:8px;text-align:right;">Pack / Sold Qty</th>
            <th style="padding:8px;text-align:right;">Base Qty</th>
            ${i?"":'<th style="padding:8px;text-align:right;">Unit Price</th><th style="padding:8px;text-align:right;">Line Total</th>'}
          </tr>
        </thead>
        <tbody>${f}</tbody>
      </table>
      ${i?`
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:24px;margin-top:48px;font-size:12px;">
          <div style="border-top:1px solid #9ca3af;padding-top:8px;">Prepared By</div>
          <div style="border-top:1px solid #9ca3af;padding-top:8px;">Delivered By</div>
          <div style="border-top:1px solid #9ca3af;padding-top:8px;">Received By (Signature)</div>
        </div>
      `:`
        <div style="margin-top:20px;text-align:right;font-size:14px;">
          <div>Subtotal: <strong>${e(c)}</strong></div>
          ${l>0?`<div>Tax: <strong>${e(l)}</strong></div>`:""}
          <div style="font-size:18px;margin-top:6px;">Estimated Total: <strong>${e(u)}</strong></div>
          <p style="font-size:11px;color:#6b7280;margin-top:8px;">Quotation only — stock is not reserved and no payment or ledger entry has been posted.</p>
        </div>
      `}
      <div style="margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;text-align:center;font-size:11px;color:#6b7280;">
        Powered by Maaldhis
      </div>
      <script>window.onload = function() { window.print(); };<\/script>
    </body></html>`,o=window.open("","_blank","width=900,height=700");return o?(o.document.open(),o.document.write(v),o.document.close(),!0):!1}export{z as p};
