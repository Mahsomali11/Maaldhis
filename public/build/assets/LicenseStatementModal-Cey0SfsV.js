import{ac as y,j as e,F as v,X as j,f as N,a6 as _,g as $}from"./app-BOc0me5y.js";import{d as o}from"./vendor-charts-DlqVF7le.js";import{D as w}from"./download-D-bcFQw9.js";import{P as S}from"./printer-h02nxbY9.js";import{C as k}from"./circle-check-PWmHRsXo.js";function R({licenseId:l,onClose:u}){const[s,c]=o.useState(null),[h,x]=o.useState(!1),[m,p]=o.useState(null),{systemName:g}=y();if(o.useEffect(()=>{if(!l){c(null);return}let t=!1;return x(!0),p(null),fetch(`/api/admin/licenses/${l}/statement`,{credentials:"same-origin",headers:{Accept:"application/json"}}).then(async n=>{if(!n.ok)throw new Error("Failed to load license statement");return n.json()}).then(n=>{t||c(n)}).catch(n=>{t||p((n==null?void 0:n.message)||"Error loading statement")}).finally(()=>{t||x(!1)}),()=>{t=!0}},[l]),!l)return null;const b=()=>{if(!s)return;const t=[];t.push(["Section","Date","Reference","Description","Status","Account","Billed ($)","Paid ($)","Balance ($)","Notes"].map(a=>JSON.stringify(a)).join(",")),s.billing_items.forEach(a=>{t.push(["Billing/Extension",String(a.date).replace("T"," ").substring(0,16),a.reference,`${a.action_type} (${a.duration_label})`,a.billing_status.toUpperCase(),a.payment_account_name||"—",Number(a.amount||0).toFixed(2),Number(a.paid_amount||0).toFixed(2),Number(a.remaining_balance||0).toFixed(2),a.notes||""].map(r=>JSON.stringify(r)).join(","))}),s.payments.forEach(a=>{t.push(["Payment Received",String(a.date).replace("T"," ").substring(0,16),a.reference,a.payment_method,a.status.toUpperCase(),a.account_name||"—","0.00",Number(a.amount||0).toFixed(2),"0.00",a.notes||""].map(r=>JSON.stringify(r)).join(","))});const n=new Blob([t.join(`
`)],{type:"text/csv;charset=utf-8;"}),i=URL.createObjectURL(n),d=document.createElement("a");d.href=i,d.download=`license-statement-${s.license.license_key}-${new Date().toISOString().split("T")[0]}.csv`,d.click(),URL.revokeObjectURL(i)},f=()=>{if(!s)return;const t=s.license,n=s.summary,i=window.open("","_blank","width=900,height=750");if(!i){window.print();return}const d=s.billing_items.length===0?'<tr><td colspan="7" style="text-align:center;padding:14px;color:#64748b;">No billing or extension records found.</td></tr>':s.billing_items.map(r=>`
          <tr>
            <td>${String(r.date).replace("T"," ").substring(0,16)}</td>
            <td style="font-family:monospace;font-weight:700;">${r.reference}</td>
            <td>${r.action_type} · ${r.duration_label}${r.new_expiry_date?` (Exp: ${r.new_expiry_date})`:""}</td>
            <td style="text-transform:uppercase;font-weight:700;">${r.billing_status}</td>
            <td style="text-align:right;">$${Number(r.amount).toFixed(2)}</td>
            <td style="text-align:right;">$${Number(r.paid_amount).toFixed(2)}</td>
            <td style="text-align:right;font-weight:700;">$${Number(r.remaining_balance).toFixed(2)}</td>
          </tr>
        `).join(""),a=s.payments.length===0?'<tr><td colspan="5" style="text-align:center;padding:14px;color:#64748b;">No payments recorded yet.</td></tr>':s.payments.map(r=>`
          <tr>
            <td>${String(r.date).replace("T"," ").substring(0,16)}</td>
            <td style="font-family:monospace;font-weight:700;">${r.reference}</td>
            <td>${r.account_name}</td>
            <td>${r.notes||r.payment_method}</td>
            <td style="text-align:right;font-weight:700;">$${Number(r.amount).toFixed(2)}</td>
          </tr>
        `).join("");i.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>License Statement - ${t.license_key}</title>
          <style>
            body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; font-size: 12px; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; }
            .title { font-size: 20px; font-weight: 800; margin: 0; }
            .subtitle { color: #475569; margin-top: 4px; font-size: 12px; }
            .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 18px; }
            .meta-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
            .meta-val { font-size: 12px; font-weight: 700; margin-top: 2px; }
            .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
            .summary-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; }
            h3 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; margin: 18px 0 8px; color: #334155; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
            th, td { border: 1px solid #e2e8f0; padding: 7px 8px; text-align: left; }
            th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; color: #475569; }
            .footer { margin-top: 28px; border-top: 1px solid #cbd5e1; padding-top: 10px; text-align: center; color: #64748b; font-size: 11px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="title">${g||"Maaldhis"}</h1>
              <div class="subtitle">Official License Billing &amp; Payment Statement</div>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:700;font-family:monospace;font-size:13px;">${t.license_key}</div>
              <div class="subtitle">Generated: ${new Date().toISOString().split("T")[0]}</div>
            </div>
          </div>

          <div class="meta-grid">
            <div><div class="meta-label">Store / Organization</div><div class="meta-val">${t.store_name}</div></div>
            <div><div class="meta-label">Owner</div><div class="meta-val">${t.owner_name} (${t.owner_email})</div></div>
            <div><div class="meta-label">Plan &amp; Status</div><div class="meta-val">${t.plan_name} · ${t.effective_status.toUpperCase()}</div></div>
            <div><div class="meta-label">Issued Date</div><div class="meta-val">${String(t.issued_at).substring(0,10)}</div></div>
            <div><div class="meta-label">Current Expiry</div><div class="meta-val">${t.expiry_date||"—"}</div></div>
            <div><div class="meta-label">Business Model</div><div class="meta-val">${t.business_type}</div></div>
          </div>

          <div class="summary-grid">
            <div class="summary-card"><div class="meta-label">Total Billed</div><div class="meta-val" style="font-size:16px;">$${Number(n.total_billed).toFixed(2)}</div></div>
            <div class="summary-card"><div class="meta-label">Total Paid</div><div class="meta-val" style="font-size:16px;color:#059669;">$${Number(n.total_paid).toFixed(2)}</div></div>
            <div class="summary-card"><div class="meta-label">Remaining Balance</div><div class="meta-val" style="font-size:16px;color:${n.remaining_balance>0?"#d97706":"#0f172a"};">$${Number(n.remaining_balance).toFixed(2)}</div></div>
          </div>

          <h3>Billing &amp; Extension History</h3>
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Reference</th><th>Details</th><th>Status</th><th style="text-align:right;">Billed</th><th style="text-align:right;">Paid</th><th style="text-align:right;">Balance</th>
              </tr>
            </thead>
            <tbody>${d}</tbody>
          </table>

          <h3>Payments Received</h3>
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Reference</th><th>Payment Account</th><th>Notes / Method</th><th style="text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody>${a}</tbody>
          </table>

          <div class="footer">Powered by Maaldhis</div>
        </body>
      </html>
    `),i.document.close(),i.focus(),setTimeout(()=>{i.print()},250)};return e.jsx("div",{className:"fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4",children:e.jsxs("div",{className:"w-full max-w-4xl bg-card border border-border rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden",children:[e.jsxs("div",{className:"flex items-center justify-between px-6 py-4 border-b border-border bg-muted/20",children:[e.jsxs("div",{className:"flex items-center gap-2.5",children:[e.jsx(v,{size:18,className:"text-primary"}),e.jsxs("div",{children:[e.jsx("h2",{className:"text-lg font-bold text-foreground",children:"License Statement"}),(s==null?void 0:s.license)&&e.jsxs("p",{className:"text-xs text-muted-foreground font-mono",children:[s.license.license_key," · ",s.license.store_name]})]})]}),e.jsxs("div",{className:"flex items-center gap-2",children:[s&&e.jsxs(e.Fragment,{children:[e.jsxs("button",{type:"button",onClick:b,className:"flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-bold hover:bg-muted",children:[e.jsx(w,{size:13}),e.jsx("span",{children:"Export CSV"})]}),e.jsxs("button",{type:"button",onClick:f,className:"flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90",children:[e.jsx(S,{size:13}),e.jsx("span",{children:"Print"})]})]}),e.jsx("button",{type:"button",onClick:u,className:"p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted",children:e.jsx(j,{size:18})})]})]}),e.jsx("div",{className:"flex-1 overflow-y-auto p-6 space-y-6",children:h?e.jsx("div",{className:"py-16 text-center text-sm text-muted-foreground",children:"Loading license statement..."}):m?e.jsx("div",{className:"py-16 text-center text-sm text-destructive",children:m}):s?e.jsxs(e.Fragment,{children:[e.jsxs("div",{className:"grid grid-cols-1 sm:grid-cols-3 gap-3 bg-muted/30 border border-border rounded-xl p-4 text-xs",children:[e.jsxs("div",{children:[e.jsx("span",{className:"text-muted-foreground uppercase font-bold block text-[10px]",children:"Store & Business Model"}),e.jsx("span",{className:"font-bold text-foreground",children:s.license.store_name}),e.jsx("span",{className:"text-muted-foreground block",children:s.license.business_type})]}),e.jsxs("div",{children:[e.jsx("span",{className:"text-muted-foreground uppercase font-bold block text-[10px]",children:"Owner"}),e.jsx("span",{className:"font-bold text-foreground",children:s.license.owner_name}),e.jsx("span",{className:"text-muted-foreground block",children:s.license.owner_email})]}),e.jsxs("div",{children:[e.jsx("span",{className:"text-muted-foreground uppercase font-bold block text-[10px]",children:"Plan & Expiry"}),e.jsxs("span",{className:"font-bold text-foreground",children:[s.license.plan_name," (",s.license.effective_status.toUpperCase(),")"]}),e.jsxs("span",{className:"text-muted-foreground block",children:["Issued ",String(s.license.issued_at).substring(0,10)," · Exp ",s.license.expiry_date||"—"]})]})]}),e.jsxs("div",{className:"grid grid-cols-1 sm:grid-cols-3 gap-4",children:[e.jsxs("div",{className:"bg-background border border-border rounded-xl p-4",children:[e.jsx("span",{className:"text-[11px] font-bold text-muted-foreground uppercase",children:"Total Billed"}),e.jsxs("div",{className:"text-2xl font-bold mt-1",children:["$",Number(s.summary.total_billed).toFixed(2)]})]}),e.jsxs("div",{className:"bg-background border border-border rounded-xl p-4",children:[e.jsx("span",{className:"text-[11px] font-bold text-muted-foreground uppercase",children:"Total Paid"}),e.jsxs("div",{className:"text-2xl font-bold text-emerald-500 mt-1",children:["$",Number(s.summary.total_paid).toFixed(2)]})]}),e.jsxs("div",{className:"bg-background border border-border rounded-xl p-4",children:[e.jsx("span",{className:"text-[11px] font-bold text-muted-foreground uppercase",children:"Remaining Balance"}),e.jsxs("div",{className:`text-2xl font-bold mt-1 ${s.summary.remaining_balance>0?"text-amber-500":"text-foreground"}`,children:["$",Number(s.summary.remaining_balance).toFixed(2)]})]})]}),e.jsxs("div",{className:"space-y-2",children:[e.jsxs("h3",{className:"text-xs font-bold uppercase tracking-wider text-muted-foreground",children:["Initial Issue & Extension Billing Items (",s.billing_items.length,")"]}),e.jsx("div",{className:"border border-border rounded-xl overflow-hidden",children:e.jsxs("table",{className:"w-full text-left text-xs",children:[e.jsx("thead",{className:"bg-muted/40 border-b border-border text-muted-foreground uppercase",children:e.jsxs("tr",{children:[e.jsx("th",{className:"py-2.5 px-3",children:"Date"}),e.jsx("th",{className:"py-2.5 px-3",children:"Reference"}),e.jsx("th",{className:"py-2.5 px-3",children:"Details"}),e.jsx("th",{className:"py-2.5 px-3",children:"Status"}),e.jsx("th",{className:"py-2.5 px-3 text-right",children:"Billed"}),e.jsx("th",{className:"py-2.5 px-3 text-right",children:"Paid"}),e.jsx("th",{className:"py-2.5 px-3 text-right",children:"Balance"})]})}),e.jsx("tbody",{className:"divide-y divide-border",children:s.billing_items.length===0?e.jsx("tr",{children:e.jsx("td",{colSpan:7,className:"py-6 text-center text-muted-foreground",children:"No billing or extension items yet."})}):s.billing_items.map(t=>e.jsxs("tr",{children:[e.jsx("td",{className:"py-2.5 px-3 font-mono whitespace-nowrap",children:String(t.date).replace("T"," ").substring(0,16)}),e.jsx("td",{className:"py-2.5 px-3 font-mono font-bold",children:t.reference}),e.jsxs("td",{className:"py-2.5 px-3",children:[e.jsxs("div",{className:"font-semibold capitalize",children:[t.action_type," · ",t.duration_label]}),t.new_expiry_date&&e.jsxs("div",{className:"text-[11px] text-muted-foreground",children:["Expiry → ",t.new_expiry_date]}),t.notes&&e.jsx("div",{className:"text-[11px] text-muted-foreground whitespace-pre-line",children:t.notes})]}),e.jsx("td",{className:"py-2.5 px-3",children:e.jsxs("span",{className:`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${t.billing_status==="paid"?"bg-emerald-500/15 text-emerald-500":t.billing_status==="credit"?"bg-amber-500/15 text-amber-500":"bg-rose-500/15 text-rose-500"}`,children:[t.billing_status==="paid"?e.jsx(k,{size:10}):t.billing_status==="credit"?e.jsx(N,{size:10}):e.jsx(_,{size:10}),t.billing_status.replace("_"," ")]})}),e.jsxs("td",{className:"py-2.5 px-3 text-right font-mono",children:["$",Number(t.amount).toFixed(2)]}),e.jsxs("td",{className:"py-2.5 px-3 text-right font-mono text-emerald-500",children:["$",Number(t.paid_amount).toFixed(2)]}),e.jsxs("td",{className:"py-2.5 px-3 text-right font-mono font-bold",children:["$",Number(t.remaining_balance).toFixed(2)]})]},t.id))})]})})]}),e.jsxs("div",{className:"space-y-2",children:[e.jsxs("h3",{className:"text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5",children:[e.jsx($,{size:13}),e.jsxs("span",{children:["Payments Received (",s.payments.length,")"]})]}),e.jsx("div",{className:"border border-border rounded-xl overflow-hidden",children:e.jsxs("table",{className:"w-full text-left text-xs",children:[e.jsx("thead",{className:"bg-muted/40 border-b border-border text-muted-foreground uppercase",children:e.jsxs("tr",{children:[e.jsx("th",{className:"py-2.5 px-3",children:"Date"}),e.jsx("th",{className:"py-2.5 px-3",children:"Reference"}),e.jsx("th",{className:"py-2.5 px-3",children:"Receiving Payment Account"}),e.jsx("th",{className:"py-2.5 px-3",children:"Notes / Method"}),e.jsx("th",{className:"py-2.5 px-3 text-right",children:"Amount"})]})}),e.jsx("tbody",{className:"divide-y divide-border",children:s.payments.length===0?e.jsx("tr",{children:e.jsx("td",{colSpan:5,className:"py-6 text-center text-muted-foreground",children:"No payments recorded yet."})}):s.payments.map(t=>e.jsxs("tr",{children:[e.jsx("td",{className:"py-2.5 px-3 font-mono whitespace-nowrap",children:String(t.date).replace("T"," ").substring(0,16)}),e.jsx("td",{className:"py-2.5 px-3 font-mono font-bold",children:t.reference}),e.jsx("td",{className:"py-2.5 px-3 font-semibold text-foreground",children:t.account_name}),e.jsx("td",{className:"py-2.5 px-3 text-muted-foreground",children:t.notes||t.payment_method}),e.jsxs("td",{className:"py-2.5 px-3 text-right font-mono font-bold text-emerald-500",children:["$",Number(t.amount).toFixed(2)]})]},t.id))})]})})]}),e.jsx("div",{className:"text-center text-[11px] text-muted-foreground pt-2 border-t border-border",children:"Powered by Maaldhis"})]}):null})]})})}export{R as L};
