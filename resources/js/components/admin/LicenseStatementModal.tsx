import { useEffect, useState } from 'react';
import { X, Printer, Download, FileText, CreditCard, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { useSystemBranding } from '@/hooks/usePlatformName';

interface StatementLicense {
  id: string;
  license_key: string;
  status: string;
  effective_status: string;
  issued_at: string;
  expiry_date?: string | null;
  max_stores: number;
  store_name: string;
  business_type: string;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  plan_name: string;
  plan_price: number;
  billing_cycle: string;
}

interface StatementSummary {
  total_billed: number;
  total_paid: number;
  remaining_balance: number;
  payments_count: number;
  extensions_count: number;
}

interface StatementBillingItem {
  id: string;
  reference: string;
  date: string;
  action_type: string;
  billing_status: string;
  amount: number;
  paid_amount: number;
  remaining_balance: number;
  duration_label: string;
  old_expiry_date?: string | null;
  new_expiry_date?: string | null;
  payment_account_name?: string | null;
  payment_reference?: string | null;
  settled_at?: string | null;
  notes?: string | null;
}

interface StatementPayment {
  id: string;
  reference: string;
  date: string;
  amount: number;
  status: string;
  payment_method: string;
  account_name: string;
  account_type?: string | null;
  notes?: string | null;
}

interface StatementResponse {
  license: StatementLicense;
  summary: StatementSummary;
  billing_items: StatementBillingItem[];
  payments: StatementPayment[];
}

interface LicenseStatementModalProps {
  licenseId: string | null;
  onClose: () => void;
}

export default function LicenseStatementModal({ licenseId, onClose }: LicenseStatementModalProps) {
  const [data, setData] = useState<StatementResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { systemName } = useSystemBranding();

  useEffect(() => {
    if (!licenseId) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/admin/licenses/${licenseId}/statement`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load license statement');
        return res.json();
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Error loading statement');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [licenseId]);

  if (!licenseId) return null;

  const exportCsv = () => {
    if (!data) return;
    const rows: string[] = [];
    rows.push(['Section', 'Date', 'Reference', 'Description', 'Status', 'Account', 'Billed ($)', 'Paid ($)', 'Balance ($)', 'Notes'].map((h) => JSON.stringify(h)).join(','));

    data.billing_items.forEach((b) => {
      rows.push([
        'Billing/Extension',
        String(b.date).replace('T', ' ').substring(0, 16),
        b.reference,
        `${b.action_type} (${b.duration_label})`,
        b.billing_status.toUpperCase(),
        b.payment_account_name || '—',
        Number(b.amount || 0).toFixed(2),
        Number(b.paid_amount || 0).toFixed(2),
        Number(b.remaining_balance || 0).toFixed(2),
        b.notes || '',
      ].map((v) => JSON.stringify(v)).join(','));
    });

    data.payments.forEach((p) => {
      rows.push([
        'Payment Received',
        String(p.date).replace('T', ' ').substring(0, 16),
        p.reference,
        p.payment_method,
        p.status.toUpperCase(),
        p.account_name || '—',
        '0.00',
        Number(p.amount || 0).toFixed(2),
        '0.00',
        p.notes || '',
      ].map((v) => JSON.stringify(v)).join(','));
    });

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `license-statement-${data.license.license_key}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    if (!data) return;
    const lic = data.license;
    const sum = data.summary;
    const printWin = window.open('', '_blank', 'width=900,height=750');
    if (!printWin) {
      window.print();
      return;
    }

    const billingRowsHtml = data.billing_items.length === 0
      ? '<tr><td colspan="7" style="text-align:center;padding:14px;color:#64748b;">No billing or extension records found.</td></tr>'
      : data.billing_items.map((b) => `
          <tr>
            <td>${String(b.date).replace('T', ' ').substring(0, 16)}</td>
            <td style="font-family:monospace;font-weight:700;">${b.reference}</td>
            <td>${b.action_type} · ${b.duration_label}${b.new_expiry_date ? ` (Exp: ${b.new_expiry_date})` : ''}</td>
            <td style="text-transform:uppercase;font-weight:700;">${b.billing_status}</td>
            <td style="text-align:right;">$${Number(b.amount).toFixed(2)}</td>
            <td style="text-align:right;">$${Number(b.paid_amount).toFixed(2)}</td>
            <td style="text-align:right;font-weight:700;">$${Number(b.remaining_balance).toFixed(2)}</td>
          </tr>
        `).join('');

    const paymentRowsHtml = data.payments.length === 0
      ? '<tr><td colspan="5" style="text-align:center;padding:14px;color:#64748b;">No payments recorded yet.</td></tr>'
      : data.payments.map((p) => `
          <tr>
            <td>${String(p.date).replace('T', ' ').substring(0, 16)}</td>
            <td style="font-family:monospace;font-weight:700;">${p.reference}</td>
            <td>${p.account_name}</td>
            <td>${p.notes || p.payment_method}</td>
            <td style="text-align:right;font-weight:700;">$${Number(p.amount).toFixed(2)}</td>
          </tr>
        `).join('');

    printWin.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>License Statement - ${lic.license_key}</title>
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
              <h1 class="title">${systemName || 'Maaldhis'}</h1>
              <div class="subtitle">Official License Billing &amp; Payment Statement</div>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:700;font-family:monospace;font-size:13px;">${lic.license_key}</div>
              <div class="subtitle">Generated: ${new Date().toISOString().split('T')[0]}</div>
            </div>
          </div>

          <div class="meta-grid">
            <div><div class="meta-label">Store / Organization</div><div class="meta-val">${lic.store_name}</div></div>
            <div><div class="meta-label">Owner</div><div class="meta-val">${lic.owner_name} (${lic.owner_email})</div></div>
            <div><div class="meta-label">Plan &amp; Status</div><div class="meta-val">${lic.plan_name} · ${lic.effective_status.toUpperCase()}</div></div>
            <div><div class="meta-label">Issued Date</div><div class="meta-val">${String(lic.issued_at).substring(0, 10)}</div></div>
            <div><div class="meta-label">Current Expiry</div><div class="meta-val">${lic.expiry_date || '—'}</div></div>
            <div><div class="meta-label">Business Model</div><div class="meta-val">${lic.business_type}</div></div>
          </div>

          <div class="summary-grid">
            <div class="summary-card"><div class="meta-label">Total Billed</div><div class="meta-val" style="font-size:16px;">$${Number(sum.total_billed).toFixed(2)}</div></div>
            <div class="summary-card"><div class="meta-label">Total Paid</div><div class="meta-val" style="font-size:16px;color:#059669;">$${Number(sum.total_paid).toFixed(2)}</div></div>
            <div class="summary-card"><div class="meta-label">Remaining Balance</div><div class="meta-val" style="font-size:16px;color:${sum.remaining_balance > 0 ? '#d97706' : '#0f172a'};">$${Number(sum.remaining_balance).toFixed(2)}</div></div>
          </div>

          <h3>Billing &amp; Extension History</h3>
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Reference</th><th>Details</th><th>Status</th><th style="text-align:right;">Billed</th><th style="text-align:right;">Paid</th><th style="text-align:right;">Balance</th>
              </tr>
            </thead>
            <tbody>${billingRowsHtml}</tbody>
          </table>

          <h3>Payments Received</h3>
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Reference</th><th>Payment Account</th><th>Notes / Method</th><th style="text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody>${paymentRowsHtml}</tbody>
          </table>

          <div class="footer">Powered by Maaldhis</div>
        </body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 250);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-card border border-border rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/20">
          <div className="flex items-center gap-2.5">
            <FileText size={18} className="text-primary" />
            <div>
              <h2 className="text-lg font-bold text-foreground">License Statement</h2>
              {data?.license && (
                <p className="text-xs text-muted-foreground font-mono">
                  {data.license.license_key} · {data.license.store_name}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {data && (
              <>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-bold hover:bg-muted"
                >
                  <Download size={13} />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90"
                >
                  <Printer size={13} />
                  <span>Print</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="py-16 text-center text-sm text-muted-foreground">Loading license statement...</div>
          ) : error ? (
            <div className="py-16 text-center text-sm text-destructive">{error}</div>
          ) : data ? (
            <>
              {/* License Meta */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-muted/30 border border-border rounded-xl p-4 text-xs">
                <div>
                  <span className="text-muted-foreground uppercase font-bold block text-[10px]">Store &amp; Business Model</span>
                  <span className="font-bold text-foreground">{data.license.store_name}</span>
                  <span className="text-muted-foreground block">{data.license.business_type}</span>
                </div>
                <div>
                  <span className="text-muted-foreground uppercase font-bold block text-[10px]">Owner</span>
                  <span className="font-bold text-foreground">{data.license.owner_name}</span>
                  <span className="text-muted-foreground block">{data.license.owner_email}</span>
                </div>
                <div>
                  <span className="text-muted-foreground uppercase font-bold block text-[10px]">Plan &amp; Expiry</span>
                  <span className="font-bold text-foreground">{data.license.plan_name} ({data.license.effective_status.toUpperCase()})</span>
                  <span className="text-muted-foreground block">
                    Issued {String(data.license.issued_at).substring(0, 10)} · Exp {data.license.expiry_date || '—'}
                  </span>
                </div>
              </div>

              {/* Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-background border border-border rounded-xl p-4">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">Total Billed</span>
                  <div className="text-2xl font-bold mt-1">${Number(data.summary.total_billed).toFixed(2)}</div>
                </div>
                <div className="bg-background border border-border rounded-xl p-4">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">Total Paid</span>
                  <div className="text-2xl font-bold text-emerald-500 mt-1">${Number(data.summary.total_paid).toFixed(2)}</div>
                </div>
                <div className="bg-background border border-border rounded-xl p-4">
                  <span className="text-[11px] font-bold text-muted-foreground uppercase">Remaining Balance</span>
                  <div className={`text-2xl font-bold mt-1 ${data.summary.remaining_balance > 0 ? 'text-amber-500' : 'text-foreground'}`}>
                    ${Number(data.summary.remaining_balance).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Billing & Extension History */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Initial Issue &amp; Extension Billing Items ({data.billing_items.length})
                </h3>
                <div className="border border-border rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Reference</th>
                        <th className="py-2.5 px-3">Details</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Billed</th>
                        <th className="py-2.5 px-3 text-right">Paid</th>
                        <th className="py-2.5 px-3 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.billing_items.length === 0 ? (
                        <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">No billing or extension items yet.</td></tr>
                      ) : (
                        data.billing_items.map((item) => (
                          <tr key={item.id}>
                            <td className="py-2.5 px-3 font-mono whitespace-nowrap">{String(item.date).replace('T', ' ').substring(0, 16)}</td>
                            <td className="py-2.5 px-3 font-mono font-bold">{item.reference}</td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold capitalize">{item.action_type} · {item.duration_label}</div>
                              {item.new_expiry_date && <div className="text-[11px] text-muted-foreground">Expiry → {item.new_expiry_date}</div>}
                              {item.notes && <div className="text-[11px] text-muted-foreground whitespace-pre-line">{item.notes}</div>}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                item.billing_status === 'paid'
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : item.billing_status === 'credit'
                                    ? 'bg-amber-500/15 text-amber-500'
                                    : 'bg-rose-500/15 text-rose-500'
                              }`}>
                                {item.billing_status === 'paid' ? <CheckCircle2 size={10} /> : item.billing_status === 'credit' ? <Clock size={10} /> : <AlertTriangle size={10} />}
                                {item.billing_status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">${Number(item.amount).toFixed(2)}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-emerald-500">${Number(item.paid_amount).toFixed(2)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">${Number(item.remaining_balance).toFixed(2)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payments Received */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <CreditCard size={13} />
                  <span>Payments Received ({data.payments.length})</span>
                </h3>
                <div className="border border-border rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Reference</th>
                        <th className="py-2.5 px-3">Receiving Payment Account</th>
                        <th className="py-2.5 px-3">Notes / Method</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.payments.length === 0 ? (
                        <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">No payments recorded yet.</td></tr>
                      ) : (
                        data.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 px-3 font-mono whitespace-nowrap">{String(p.date).replace('T', ' ').substring(0, 16)}</td>
                            <td className="py-2.5 px-3 font-mono font-bold">{p.reference}</td>
                            <td className="py-2.5 px-3 font-semibold text-foreground">{p.account_name}</td>
                            <td className="py-2.5 px-3 text-muted-foreground">{p.notes || p.payment_method}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-500">${Number(p.amount).toFixed(2)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="text-center text-[11px] text-muted-foreground pt-2 border-t border-border">
                Powered by Maaldhis
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

