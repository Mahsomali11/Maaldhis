export interface InventoryReconciliationSummary {
  store_id: string;
  inventory_account_id: string;
  inventory_account_code: string;
  inventory_account_name: string;
  gl_inventory_balance: number;
  physical_stock_valuation: number;
  discrepancy: number;
  is_reconciled: boolean;
  active_products_count: number;
}

export interface CoaAccount {
  id: string;
  store_id: string;
  code: string;
  name: string;
  category: 'asset' | 'liability' | 'equity' | 'revenue' | 'cogs' | 'expense';
  sub_type?: string | null;
  normal_balance: 'debit' | 'credit';
  payment_account_id?: string | null;
  is_system: boolean;
  is_active: boolean;
  total_debit: number;
  total_credit: number;
  net_balance: number;
  lines_count: number;
}

export interface JournalLineRecord {
  id: string;
  journal_entry_id: string;
  account_id: string;
  debit: string | number;
  credit: string | number;
  party_type?: string | null;
  party_id?: string | null;
  description?: string | null;
  account?: {
    id: string;
    code: string;
    name: string;
    category: string;
    normal_balance: 'debit' | 'credit';
  };
}

export interface JournalEntryRecord {
  id: string;
  store_id: string;
  entry_number: string;
  entry_date: string;
  reference_type: string;
  reference_id?: string | null;
  event_key?: string | null;
  memo?: string | null;
  status: 'posted' | 'voided';
  reversed_entry_id?: string | null;
  reversed_entry?: { id: string; entry_number: string } | null;
  is_manual: boolean;
  created_by?: string | null;
  creator?: { id: string; full_name?: string; name?: string; email?: string } | null;
  posted_at?: string | null;
  created_at?: string | null;
  lines: JournalLineRecord[];
}

export interface PeriodPreset {
  key: 'this_month' | 'last_month' | 'this_year' | 'all_time';
  label: string;
  from: string;
  to: string;
}

function toIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPeriodPresets(): PeriodPreset[] {
  const now = new Date();
  const today = toIsoDate(now);
  const startOfMonth = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const lastMonthStart = toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const lastMonthEnd = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0));
  const startOfYear = toIsoDate(new Date(now.getFullYear(), 0, 1));

  return [
    { key: 'this_month', label: 'This Month', from: startOfMonth, to: today },
    { key: 'last_month', label: 'Last Month', from: lastMonthStart, to: lastMonthEnd },
    { key: 'this_year', label: 'This Year', from: startOfYear, to: today },
    { key: 'all_time', label: 'All Time', from: '2020-01-01', to: today },
  ];
}

export function getDefaultMonthRange(): { from: string; to: string } {
  const presets = getPeriodPresets();
  return { from: presets[0].from, to: presets[0].to };
}

export function getTodayIso(): string {
  return toIsoDate(new Date());
}

export async function accountingFetch<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const csrfToken = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content || '';
  const headers = new Headers(options.headers || {});
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (csrfToken && !headers.has('X-CSRF-TOKEN')) headers.set('X-CSRF-TOKEN', csrfToken);

  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      payload?.message ||
      payload?.error ||
      (payload?.errors ? Object.values(payload.errors).flat().join(', ') : '') ||
      `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return payload as T;
}

export function exportAccountingCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map(r => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

