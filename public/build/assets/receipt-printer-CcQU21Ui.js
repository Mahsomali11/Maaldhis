function J(c){return(c||"").replace(/\u2022/g,"-").replace(/\u2014|\u2013/g,"-").replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[^\x20-\x7E]/g," ").replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)")}function tt(c,e,l,g=.52){const i=c.trim();if(!i)return[];const r=Math.max(8,Math.floor(e/(l*g))),d=i.split(/\s+/),x=[];let m="";for(const p of d)m?m.length+1+p.length<=r?m+=" "+p:(x.push(m),m=p):m=p;return m&&x.push(m),x}function et(c){const{sale:e,items:l,customer:g,store:i,cashierName:r,formatCurrency:d,paymentMethod:x,paymentSplits:m}=c,p=595.28,u=841.89,a=42,h=p-a*2,b=[],o=(s,R,_,y={})=>{const f=y.font||"F1",z=y.size||10,[w,C,k]=y.color||[.18,.21,.25],Z=u-R,q=J(_);let I=s;const G=q.length*z*(f==="F2"?.54:.5);y.align==="right"?I=s-G:y.align==="center"&&(I=s-G/2),b.push(`BT /${f} ${z} Tf ${w} ${C} ${k} rg 1 0 0 1 ${I.toFixed(2)} ${Z.toFixed(2)} Tm (${q}) Tj ET`)},$=(s,R,_,y,f=.75,z=[.85,.87,.9])=>{const[w,C,k]=z;b.push(`${f} w ${w} ${C} ${k} RG ${s.toFixed(2)} ${(u-R).toFixed(2)} m ${_.toFixed(2)} ${(u-y).toFixed(2)} l S`)},j=(s,R,_,y,f={})=>{const z=u-(R+y);f.fill&&f.stroke?b.push(`${f.lineWidth??.75} w ${f.fill.join(" ")} rg ${f.stroke.join(" ")} RG ${s.toFixed(2)} ${z.toFixed(2)} ${_.toFixed(2)} ${y.toFixed(2)} re B`):f.fill?b.push(`${f.fill.join(" ")} rg ${s.toFixed(2)} ${z.toFixed(2)} ${_.toFixed(2)} ${y.toFixed(2)} re f`):f.stroke&&b.push(`${f.lineWidth??.75} w ${f.stroke.join(" ")} RG ${s.toFixed(2)} ${z.toFixed(2)} ${_.toFixed(2)} ${y.toFixed(2)} re S`)};let t=a;o(a,t+14,(i==null?void 0:i.store_name)||"Store",{font:"F2",size:17,color:[.18,.49,.27]});let S=t+29;i!=null&&i.location&&(o(a,S,i.location,{font:"F1",size:9.5,color:[.4,.4,.4]}),S+=13),i!=null&&i.phone&&(o(a,S,`Tel: ${i.phone}`,{font:"F1",size:9.5,color:[.4,.4,.4]}),S+=13),i!=null&&i.store_code&&(o(a,S,`Store ID: ${i.store_code}`,{font:"F1",size:8.5,color:[.55,.55,.55]}),S+=12);const P=e.sold_at?new Date(e.sold_at):new Date;o(p-a,t+14,"INVOICE",{font:"F2",size:15,align:"right",color:[.2,.2,.2]}),o(p-a,t+29,`#${e.receipt_no||"RECEIPT"}`,{font:"F2",size:10,align:"right",color:[.35,.35,.35]}),o(p-a,t+42,P.toLocaleDateString(),{font:"F1",size:9.5,align:"right",color:[.4,.4,.4]}),o(p-a,t+54,P.toLocaleTimeString(),{font:"F1",size:9.5,align:"right",color:[.4,.4,.4]}),t=Math.max(S,t+62)+12;const B=54;j(a,t,h,B,{fill:[.97,.98,.98]}),o(a+12,t+15,"BILL TO",{font:"F2",size:8,color:[.55,.55,.55]}),o(a+12,t+29,(g==null?void 0:g.name)||"Walk-in Customer",{font:"F2",size:10.5,color:[.15,.15,.15]});const A=[(g==null?void 0:g.phone)||"",(g==null?void 0:g.address)||""].filter(Boolean).join("  |  ");A&&o(a+12,t+42,A,{font:"F1",size:9,color:[.4,.4,.4]});const V=(x||e.sale_type||"Cash").toUpperCase();o(p-a-12,t+15,"SERVED BY",{font:"F2",size:8,align:"right",color:[.55,.55,.55]}),o(p-a-12,t+29,r||"Staff",{font:"F2",size:10.5,align:"right",color:[.15,.15,.15]}),o(p-a-12,t+42,`Payment: ${V}`,{font:"F1",size:9,align:"right",color:[.4,.4,.4]}),t+=B+16,e.status==="returned"&&(j(a,t,h,24,{fill:[1,.93,.93],stroke:[.95,.75,.75]}),o(a+h/2,t+15,"RETURNED / REFUNDED",{font:"F2",size:10,align:"center",color:[.8,0,0]}),t+=34);const M=a+10,D=a+32,O=a+315,U=a+405,H=p-a-10;j(a,t,h,24,{fill:[.94,.94,.94]}),o(M,t+15,"#",{font:"F2",size:8.5,color:[.4,.4,.4]}),o(D,t+15,"ITEM",{font:"F2",size:8.5,color:[.4,.4,.4]}),o(O,t+15,"QTY",{font:"F2",size:8.5,align:"center",color:[.4,.4,.4]}),o(U,t+15,"UNIT PRICE",{font:"F2",size:8.5,align:"right",color:[.4,.4,.4]}),o(H,t+15,"TOTAL",{font:"F2",size:8.5,align:"right",color:[.4,.4,.4]}),t+=24,l.length===0?(o(a+h/2,t+20,"No line items recorded.",{font:"F3",size:9.5,align:"center",color:[.5,.5,.5]}),t+=34):l.forEach((s,R)=>{const _=tt(s.item_name||"Item",245,9.5),y=[s.batch_number&&s.batch_number!=="N/A"?`Lot: ${s.batch_number}`:"",s.expiry_date?`Exp: ${s.expiry_date}`:""].filter(Boolean).join("  "),f=y?[y]:[],z=Math.max(28,(_.length+f.length)*12+12);o(M,t+16,String(R+1),{font:"F1",size:9,color:[.4,.4,.4]});let w=t+16;for(const C of _)o(D,w,C,{font:"F2",size:9.5,color:[.15,.15,.15]}),w+=12;for(const C of f)o(D,w,C,{font:"F1",size:8,color:[.45,.45,.45]}),w+=11;o(O,t+16,String(s.quantity),{font:"F1",size:9.5,align:"center",color:[.2,.2,.2]}),o(U,t+16,d(Number(s.sell_price||0)),{font:"F1",size:9.5,align:"right",color:[.2,.2,.2]}),o(H,t+16,d(Number(s.line_total||0)),{font:"F2",size:9.5,align:"right",color:[.15,.15,.15]}),t+=z,$(a,t,p-a,t,.5,[.92,.92,.92])}),t+=18;const F=p-a-220,T=p-a;if((Number(e.discount||0)>0||Number(e.tax||0)>0)&&(o(F,t,"Subtotal",{font:"F1",size:9.5,color:[.4,.4,.4]}),o(T,t,d(Number(e.subtotal||0)),{font:"F1",size:9.5,align:"right"}),t+=16),Number(e.discount||0)>0&&(o(F,t,"Discount",{font:"F1",size:9.5,color:[.4,.4,.4]}),o(T,t,`-${d(Number(e.discount))}`,{font:"F1",size:9.5,align:"right",color:[.8,0,0]}),t+=16),Number(e.tax||0)>0&&(o(F,t,`Tax${e.tax_rate?` (${e.tax_rate}%)`:""}`,{font:"F1",size:9.5,color:[.4,.4,.4]}),o(T,t,d(Number(e.tax)),{font:"F1",size:9.5,align:"right"}),t+=16),$(F,t-4,T,t-4,1.25,[.2,.2,.2]),t+=12,o(F,t,"TOTAL",{font:"F2",size:12,color:[.15,.15,.15]}),o(T,t,d(Number(e.total||0)),{font:"F2",size:12,align:"right",color:[.18,.49,.27]}),t+=18,o(F,t,"Amount Paid",{font:"F1",size:9.5,color:[.4,.4,.4]}),o(T,t,d(Number(e.paid_amount||0)),{font:"F2",size:9.5,align:"right"}),t+=15,m&&m.length>1)for(const s of m)o(F+10,t,`- ${s.account_name||s.method}`,{font:"F1",size:8.5,color:[.45,.45,.45]}),o(T,t,d(Number(s.amount||0)),{font:"F1",size:8.5,align:"right",color:[.35,.35,.35]}),t+=13;Number(e.outstanding_amount||0)>0?(o(F,t,"Credit Balance",{font:"F2",size:9.5,color:[.8,0,0]}),o(T,t,d(Number(e.outstanding_amount)),{font:"F2",size:9.5,align:"right",color:[.8,0,0]}),t+=15):Number(e.paid_amount||0)>Number(e.total||0)&&(o(F,t,"Change",{font:"F1",size:9.5,color:[.4,.4,.4]}),o(T,t,d(Number(e.paid_amount)-Number(e.total)),{font:"F1",size:9.5,align:"right"}),t+=15);const N=Math.max(t+30,u-80);$(a,N,p-a,N,.6,[.88,.88,.88]);const X=(i==null?void 0:i.receipt_thank_you_message)||"Thank you for your purchase!";o(p/2,N+18,X,{font:"F1",size:9.5,align:"center",color:[.35,.35,.35]}),i!=null&&i.receipt_footer_text&&o(p/2,N+31,i.receipt_footer_text,{font:"F1",size:8.5,align:"center",color:[.5,.5,.5]}),o(p/2,N+46,"Powered by Maaldhis",{font:"F3",size:8,align:"center",color:[.6,.6,.6]});const Y=b.join(`
`),E=[`1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
`,`2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
`,`3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p} ${u}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>
endobj
`,`4 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
`,`5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>
endobj
`,`6 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>
endobj
`,`7 0 obj
<< /Length ${Y.length} >>
stream
${Y}
endstream
endobj
`];let v=`%PDF-1.4
`;const L=[0];for(const s of E)L.push(v.length),v+=s;const K=v.length;v+=`xref
0 ${E.length+1}
`,v+=`0000000000 65535 f 
`;for(let s=1;s<L.length;s++)v+=`${String(L[s]).padStart(10,"0")} 00000 n 
`;v+=`trailer
<< /Size ${E.length+1} /Root 1 0 R >>
startxref
${K}
%%EOF
`;const W=new Uint8Array(v.length);for(let s=0;s<v.length;s++)W[s]=v.charCodeAt(s)&255;return W}function n(c){return c.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}function ot(c,e){return c.logo_url?`<div class="center" style="margin-bottom:6px"><img src="${n(c.logo_url)}" alt="${n(c.store_name)}" style="width:${e}px;height:${e}px;object-fit:contain;border-radius:8px" /></div>`:""}const Q="Powered by Maaldhis";function it(c,e="80mm"){const{sale:l,items:g,customer:i,store:r,cashierName:d,formatCurrency:x,paymentMethod:m}=c,p=r.receipt_thank_you_message||"Thank you for your purchase!",u=r.receipt_footer_text||"",a=e==="58mm"?"48mm":"72mm",h=e==="58mm"?"10px":"12px",b=e==="58mm"?50:60,o=g.map($=>`
    <tr>
      <td style="text-align:left;padding:1px 0">${n($.item_name||"")} x${$.quantity}</td>
      <td style="text-align:right;padding:1px 0">${x($.line_total)}</td>
    </tr>
    <tr><td colspan="2" style="font-size:9px;color:#666;padding:0 0 2px 0">@ ${x($.sell_price)} each</td></tr>
  `).join("");return`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Receipt #${l.receipt_no}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Courier New', 'Lucida Console', monospace;
      width: ${a};
      margin: 0 auto;
      padding: 8px;
      font-size: ${h};
      color: #000;
      line-height: 1.4;
    }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .dashed { border-top: 1px dashed #333; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; }
    .total-row { font-size: 14px; font-weight: bold; }
    .small { font-size: 9px; color: #555; }
    .footer { margin-top: 12px; text-align: center; font-size: 9px; color: #555; }
    .platform { margin-top: 4px; text-align: center; font-size: 8px; color: #888; font-style: italic; }
    @media print {
      body { width: ${a}; padding: 2mm; }
      @page { size: ${e} auto; margin: 0; }
    }
    @media screen {
      body { border: 1px solid #ccc; margin: 20px auto; padding: 16px; background: #fff; }
    }
  </style>
</head>
<body>
  ${ot(r,b)}
  ${!r.receipt_template||r.receipt_template==="classic"?`
  <table style="margin-bottom:4px;">
    <tr>
      <td style="text-align:left; vertical-align:top; width:50%;">
        <div class="bold" style="font-size:14px;margin-bottom:2px">${n(r.store_name)}</div>
        ${r.location?`<div class="small">${n(r.location)}</div>`:""}
        ${r.phone?`<div class="small">Tel: ${n(r.phone)}</div>`:""}
        <div class="small">Store ID: ${n(r.store_code)}</div>
      </td>
      <td style="text-align:right; vertical-align:top; width:50%;">
        <div class="bold" style="font-size:12px;margin-bottom:2px">RECEIPT</div>
        <div class="small">#${n(l.receipt_no)}</div>
        <div class="small">${new Date(l.sold_at).toLocaleString()}</div>
        <div class="small">Cashier: ${n(d)}</div>
      </td>
    </tr>
  </table>
  `:r.receipt_template==="modern"?`
  <div class="center bold" style="font-size:16px;margin-bottom:2px">${n(r.store_name)}</div>
  ${r.location?`<div class="center small">${n(r.location)}</div>`:""}
  ${r.phone?`<div class="center small">Tel: ${n(r.phone)}</div>`:""}
  <div class="center small">Store ID: ${n(r.store_code)}</div>
  <div class="dashed" style="width:30px; margin: 4px auto; border-top: 1px solid #333;"></div>
  <div class="center small">${new Date(l.sold_at).toLocaleString()}</div>
  <div class="center small">Cashier: ${n(d)}</div>
  `:`
  <div class="bold" style="font-size:14px;margin-bottom:2px">${n(r.store_name)}</div>
  <div class="small">${r.location?n(r.location):""}${r.location&&r.phone?" | ":""}${r.phone?`Tel: ${n(r.phone)}`:""}</div>
  <div class="small">Store ID: ${n(r.store_code)}</div>
  <div class="small" style="margin-top:4px;">Date: ${new Date(l.sold_at).toLocaleString()}</div>
  <div class="small">Cashier: ${n(d)}</div>
  `}

  ${i?`
    <div class="dashed"></div>
    <div class="center small">Customer: ${n(i.name)}</div>
    ${i.phone?`<div class="center small">Phone: ${n(i.phone)}</div>`:""}
  `:""}

  <div class="dashed"></div>

  <table>
    <tr class="bold">
      <td style="text-align:left;padding-bottom:2px">Item</td>
      <td style="text-align:right;padding-bottom:2px">Amount</td>
    </tr>
  </table>
  <div class="dashed"></div>
  <table>${o}</table>

  <div class="dashed"></div>

  <table>
    ${l.discount>0||l.tax>0?`
    <tr>
      <td>Subtotal</td>
      <td style="text-align:right">${x(l.subtotal)}</td>
    </tr>`:""}
    ${l.discount>0?`
    <tr>
      <td>Discount</td>
      <td style="text-align:right">-${x(l.discount)}</td>
    </tr>`:""}
    ${l.tax>0?`
    <tr>
      <td>Tax ${l.tax_rate?`(${l.tax_rate}%)`:""}</td>
      <td style="text-align:right">${x(l.tax)}</td>
    </tr>`:""}
    <tr class="total-row">
      <td>TOTAL</td>
      <td style="text-align:right">${x(l.total)}</td>
    </tr>
    <tr>
      <td>Paid</td>
      <td style="text-align:right">${x(l.paid_amount)}</td>
    </tr>
    ${c.paymentSplits&&c.paymentSplits.length>1?c.paymentSplits.map($=>`
    <tr>
      <td class="small" style="padding-left:8px">&bull; ${n($.account_name||$.method)}</td>
      <td class="small" style="text-align:right">${x(Number($.amount))}</td>
    </tr>`).join(""):""}
    ${l.outstanding_amount>0?`
    <tr>
      <td>Credit Balance</td>
      <td style="text-align:right">${x(l.outstanding_amount)}</td>
    </tr>`:""}
    ${l.paid_amount>l.total&&l.outstanding_amount<=0?`
    <tr>
      <td>Change</td>
      <td style="text-align:right">${x(l.paid_amount-l.total)}</td>
    </tr>`:""}
    <tr>
      <td>Payment</td>
      <td style="text-align:right">${(m||l.sale_type).toUpperCase()}</td>
    </tr>
  </table>

  ${l.status==="returned"?`
  <div class="dashed"></div>
  <div class="center bold" style="color:red">*** RETURNED ***</div>
  `:""}

  <div class="dashed"></div>
  <div class="footer">${n(p)}</div>
  ${u?`<div class="footer" style="margin-top:2px">${n(u)}</div>`:""}
  <div class="platform">${n(Q)}</div>
</body>
</html>`}function nt(c){const{sale:e,items:l,customer:g,store:i,cashierName:r,formatCurrency:d,paymentMethod:x}=c,m=i.receipt_thank_you_message||"Thank you for your purchase!",p=i.receipt_footer_text||"",u=l.map((h,b)=>`
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #eee">${b+1}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee">${n(h.item_name||"")}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:center">${h.quantity}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:right">${d(h.sell_price)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:right">${d(h.line_total)}</td>
    </tr>
  `).join(""),a=i.logo_url?`<img src="${n(i.logo_url)}" alt="${n(i.store_name)}" style="width:80px;height:80px;object-fit:contain;border-radius:8px;margin-bottom:8px" />`:"";return`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Invoice #${e.receipt_no}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #333; padding: 40px; max-width: 800px; margin: 0 auto; line-height: 1.5; }
    table { width: 100%; border-collapse: collapse; }
    @media print { body { padding: 20px; } @page { size: A4; margin: 15mm; } }
    @media screen { body { border: 1px solid #ddd; margin: 20px auto; background: #fff; } }
  </style>
</head>
<body>
  <!-- Header -->
  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:30px">
    <div>
      ${a}
      <h1 style="font-size:24px;color:#2d7d46;margin-bottom:4px">${n(i.store_name)}</h1>
      ${i.location?`<div style="font-size:13px;color:#666">${n(i.location)}</div>`:""}
      ${i.phone?`<div style="font-size:13px;color:#666">Tel: ${n(i.phone)}</div>`:""}
      <div style="font-size:12px;color:#999">Store ID: ${n(i.store_code)}</div>
    </div>
    <div style="text-align:right">
      <h2 style="font-size:20px;color:#333;margin-bottom:4px">INVOICE</h2>
      <div style="font-size:13px;color:#666">#${n(e.receipt_no)}</div>
      <div style="font-size:13px;color:#666">${new Date(e.sold_at).toLocaleDateString()}</div>
      <div style="font-size:13px;color:#666">${new Date(e.sold_at).toLocaleTimeString()}</div>
    </div>
  </div>

  <!-- Customer / Cashier -->
  <div style="display:flex;justify-content:space-between;margin-bottom:24px;padding:12px 16px;background:#f8f9fa;border-radius:8px">
    <div>
      <div style="font-size:11px;color:#999;text-transform:;font-weight:600;margin-bottom:4px">Bill To</div>
      ${g?`
        <div style="font-weight:600">${n(g.name)}</div>
        ${g.phone?`<div style="font-size:13px;color:#666">${n(g.phone)}</div>`:""}
        ${g.address?`<div style="font-size:13px;color:#666">${n(g.address)}</div>`:""}
      `:'<div style="color:#999">Walk-in Customer</div>'}
    </div>
    <div style="text-align:right">
      <div style="font-size:11px;color:#999;text-transform:;font-weight:600;margin-bottom:4px">Served By</div>
      <div>${n(r)}</div>
      <div style="font-size:13px;color:#666">Payment: ${(x||e.sale_type).toUpperCase()}</div>
    </div>
  </div>

  ${e.status==="returned"?`
  <div style="background:#fee;border:1px solid #fcc;border-radius:8px;padding:8px 16px;margin-bottom:16px;text-align:center;font-weight:bold;color:#c00">
    RETURNED / REFUNDED
  </div>`:""}

  <!-- Items -->
  <table style="margin-bottom:24px">
    <thead>
      <tr style="background:#f0f0f0">
        <th style="padding:10px 12px;text-align:left;font-size:12px;color:#666;text-transform:">#</th>
        <th style="padding:10px 12px;text-align:left;font-size:12px;color:#666;text-transform:">Item</th>
        <th style="padding:10px 12px;text-align:center;font-size:12px;color:#666;text-transform:">Qty</th>
        <th style="padding:10px 12px;text-align:right;font-size:12px;color:#666;text-transform:">Unit Price</th>
        <th style="padding:10px 12px;text-align:right;font-size:12px;color:#666;text-transform:">Total</th>
      </tr>
    </thead>
    <tbody>${u}</tbody>
  </table>

  <!-- Totals -->
  <div style="display:flex;justify-content:flex-end">
    <table style="width:280px">
      ${e.discount>0||e.tax>0?`
      <tr>
        <td style="padding:4px 0;color:#666">Subtotal</td>
        <td style="padding:4px 0;text-align:right">${d(e.subtotal)}</td>
      </tr>`:""}
      ${e.discount>0?`
      <tr>
        <td style="padding:4px 0;color:#666">Discount</td>
        <td style="padding:4px 0;text-align:right;color:#c00">-${d(e.discount)}</td>
      </tr>`:""}
      ${e.tax>0?`
      <tr>
        <td style="padding:4px 0;color:#666">Tax ${e.tax_rate?`(${e.tax_rate}%)`:""}</td>
        <td style="padding:4px 0;text-align:right">${d(e.tax)}</td>
      </tr>`:""}
      <tr style="border-top:2px solid #333">
        <td style="padding:8px 0;font-weight:bold;font-size:16px">TOTAL</td>
        <td style="padding:8px 0;text-align:right;font-weight:bold;font-size:16px;color:#2d7d46">${d(e.total)}</td>
      </tr>
      <tr>
        <td style="padding:4px 0;color:#666">Amount Paid</td>
        <td style="padding:4px 0;text-align:right">${d(e.paid_amount)}</td>
      </tr>
      ${c.paymentSplits&&c.paymentSplits.length>1?c.paymentSplits.map(h=>`
      <tr>
        <td style="padding:2px 0 2px 12px;color:#666;font-size:12px">&bull; ${n(h.account_name||h.method)}</td>
        <td style="padding:2px 0;text-align:right;color:#555;font-size:12px">${d(Number(h.amount))}</td>
      </tr>`).join(""):""}
      ${e.outstanding_amount>0?`
      <tr>
        <td style="padding:4px 0;color:#c00;font-weight:600">Credit Balance</td>
        <td style="padding:4px 0;text-align:right;color:#c00;font-weight:600">${d(e.outstanding_amount)}</td>
      </tr>`:""}
      ${e.paid_amount>e.total&&e.outstanding_amount<=0?`
      <tr>
        <td style="padding:4px 0;color:#666">Change</td>
        <td style="padding:4px 0;text-align:right">${d(e.paid_amount-e.total)}</td>
      </tr>`:""}
    </table>
  </div>

  <!-- Footer -->
  <div style="margin-top:40px;padding-top:16px;border-top:1px solid #eee;text-align:center">
    <div style="font-size:13px;color:#666">${n(m)}</div>
    ${p?`<div style="font-size:12px;color:#888;margin-top:2px">${n(p)}</div>`:""}
    <div style="font-size:11px;color:#aaa;margin-top:6px;font-style:italic">${n(Q)}</div>
  </div>
</body>
</html>`}function lt(c,e="80mm"){const l=e==="a4"?nt(c):it(c,e),g=window.open("","_blank",e==="a4"?"width=850,height=1100":"width=400,height=700");g&&(g.document.write(l),g.document.close(),g.focus(),setTimeout(()=>{g.print()},400))}async function at(c){var p;const e=et(c),l=new Blob([e.buffer],{type:"application/pdf"}),i=`Receipt-${(c.sale.receipt_no||"Receipt").replace(/[^a-zA-Z0-9_-]/g,"-")}.pdf`,r=new File([l],i,{type:"application/pdf"}),d=navigator;if(typeof d.share=="function"&&typeof d.canShare=="function"&&d.canShare({files:[r]}))try{return await d.share({files:[r],title:`Receipt #${c.sale.receipt_no}`,text:`Receipt #${c.sale.receipt_no} from ${((p=c.store)==null?void 0:p.store_name)||"Store"}`}),"shared"}catch(u){if((u==null?void 0:u.name)==="AbortError")return"shared"}const x=URL.createObjectURL(l),m=document.createElement("a");return m.href=x,m.download=i,document.body.appendChild(m),m.click(),document.body.removeChild(m),setTimeout(()=>URL.revokeObjectURL(x),1e3),"downloaded"}export{lt as p,at as s};
