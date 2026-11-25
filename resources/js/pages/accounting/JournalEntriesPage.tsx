import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus, Search, ChevronDown, ChevronRight, RotateCcw, Trash2, CheckCircle2, AlertTriangle, BookOpen, X
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import AccountingSubNav from '@/components/accounting/AccountingSubNav';
import { useApp } from '@/context/AppContext';
import {
  accountingFetch, CoaAccount, JournalEntryRecord, getTodayIso
} from '@/lib/accountingApi';

interface ManualLineDraft {
  account_id: string;
  debit: string;
  credit: string;
  description: string;
}

export default function JournalEntriesPage() {
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;

  const [entries, setEntries] = useState<JournalEntryRecord[]>([]);
  const [accounts, setAccounts] = useState<CoaAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0, total_debit: 0, total_credit: 0 });

  // Filters
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [isManualFilter, setIsManualFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // New Manual Journal modal
  const [manualOpen, setManualOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(getTodayIso());
  const [memo, setMemo] = useState('');
  const [lines, setLines] = useState<ManualLineDraft[]>([
    { account_id: '', debit: '', credit: '', description: '' },
    { account_id: '', debit: '', credit: '', description: '' },
  ]);
  const [submittingManual, setSubmittingManual] = useState(false);

  // Reverse modal
  const [reverseTarget, setReverseTarget] = useState<JournalEntryRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [submittingReverse, setSubmittingReverse] = useState(false);

  const loadCoa = useCallback(async () => {
    if (!storeId) return;
    try {
      const res = await accountingFetch<{ accounts: CoaAccount[] }>(`/api/accounting/coa?store_id=${encodeURIComponent(storeId)}`);
      const activeAccs = (res.accounts || []).filter((a) => a.is_active);
      setAccounts(activeAccs);
    } catch {
      // handled on journals load if needed
    }
  }, [storeId]);

  const loadJournals = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        store_id: storeId,
        page: String(page),
        per_page: '25',
      });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      if (isManualFilter) params.set('is_manual', isManualFilter);
      if (from) params.set('from', from);
      if (to) params.set('to', to);

      const res = await accountingFetch<{
        data: JournalEntryRecord[];
        meta: typeof meta;
      }>(`/api/accounting/journals?${params.toString()}`);

      setEntries(res.data || []);
      setMeta(res.meta || { current_page: 1, last_page: 1, total: 0, total_debit: 0, total_credit: 0 });
    } catch (err: any) {
      toast.error(err.message || 'Failed to load journal entries');
    } finally {
      setLoading(false);
    }
  }, [storeId, page, search, status, isManualFilter, from, to]);

  useEffect(() => {
    loadCoa();
  }, [loadCoa]);

  useEffect(() => {
    loadJournals();
  }, [loadJournals]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Manual Entry Math
  const manualTotals = useMemo(() => {
    let debits = 0;
    let credits = 0;
    let validLines = 0;
    for (const l of lines) {
      const d = Math.max(0, Number(l.debit) || 0);
      const c = Math.max(0, Number(l.credit) || 0);
      debits += d;
      credits += c;
      if (l.account_id && (d >= 0.005 || c >= 0.005) && !(d >= 0.005 && c >= 0.005)) {
        validLines++;
      }
    }
    const diff = Number((debits - credits).toFixed(2));
    const isBalanced = Math.abs(diff) < 0.01 && debits >= 0.01 && validLines >= 2;
    return {
      debits: Number(debits.toFixed(2)),
      credits: Number(credits.toFixed(2)),
      diff,
      isBalanced,
    };
  }, [lines]);

  const handleOpenManualModal = () => {
    setEntryDate(getTodayIso());
    setMemo('');
    setLines([
      { account_id: accounts[0]?.id || '', debit: '', credit: '', description: '' },
      { account_id: accounts[1]?.id || accounts[0]?.id || '', debit: '', credit: '', description: '' },
    ]);
    setManualOpen(true);
  };

  const updateLine = (index: number, patch: Partial<ManualLineDraft>) => {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !manualTotals.isBalanced || !memo.trim()) return;
    setSubmittingManual(true);
    try {
      const preparedLines = lines
        .filter((l) => l.account_id && ((Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0))
        .map((l) => ({
          account_id: l.account_id,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
          description: l.description.trim() || undefined,
        }));

      const res = await accountingFetch<{ message: string }>(`/api/accounting/journals`, {
        method: 'POST',
        body: JSON.stringify({
          store_id: storeId,
          entry_date: entryDate,
          memo: memo.trim(),
          lines: preparedLines,
        }),
      });
      toast.success(res.message || 'Manual journal entry posted');
      setManualOpen(false);
      setPage(1);
      await loadJournals();
    } catch (err: any) {
      toast.error(err.message || 'Failed to post manual journal');
    } finally {
      setSubmittingManual(false);
    }
  };

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !reverseTarget) return;
    setSubmittingReverse(true);
    try {
      const res = await accountingFetch<{ message: string }>(
        `/api/accounting/journals/${reverseTarget.id}/reverse`,
        {
          method: 'POST',
          body: JSON.stringify({
            store_id: storeId,
            reason: reverseReason.trim() || undefined,
          }),
        }
      );
      toast.success(res.message || 'Journal entry reversed');
      setReverseTarget(null);
      setReverseReason('');
      await loadJournals();
    } catch (err: any) {
      toast.error(err.message || 'Failed to reverse journal entry');
    } finally {
      setSubmittingReverse(false);
    }
  };

  return (
    <div className="min-h-screen pb-16">
      <PageHeader
        title="Journal Entries"
        rightAction={
          <button
            type="button"
            onClick={handleOpenManualModal}
            className="no-print inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md hover:opacity-95 transition-all"
          >
            <Plus size={16} />
            <span>New Manual Entry</span>
          </button>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        <AccountingSubNav onPrint={() => window.print()} />

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Matching Journals</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{meta.total}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Debits</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(meta.total_debit)}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Credits</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(meta.total_credit)}</p>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="no-print bg-card border border-border rounded-2xl p-4 shadow-sm grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-muted-foreground mb-1">Search Entry / Memo</label>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="JE-..., memo, description..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-background border border-border text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-muted-foreground mb-1">From</label>
            <input
              type="date"
              value={from}
              onChange={(e) => { setFrom(e.target.value); setPage(1); }}
              className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-muted-foreground mb-1">To</label>
            <input
              type="date"
              value={to}
              onChange={(e) => { setTo(e.target.value); setPage(1); }}
              className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-muted-foreground mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
              className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm font-bold"
            >
              <option value="">All Statuses</option>
              <option value="posted">Posted</option>
              <option value="voided">Voided</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-muted-foreground mb-1">Origin</label>
            <select
              value={isManualFilter}
              onChange={(e) => { setIsManualFilter(e.target.value); setPage(1); }}
              className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm font-bold"
            >
              <option value="">All Origins</option>
              <option value="true">Manual Entries</option>
              <option value="false">Auto-Posted</option>
            </select>
          </div>
        </div>

        {/* Journal Table */}
        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm font-bold text-muted-foreground">Loading Journal Entries...</div>
          ) : entries.length === 0 ? (
            <div className="p-12 text-center">
              <BookOpen size={32} className="mx-auto text-muted-foreground/50 mb-3" />
              <p className="font-bold text-foreground">No journal entries found</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {entries.map((je) => {
                const isExpanded = !!expandedIds[je.id];
                const entryDebit = je.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
                const entryCredit = je.lines.reduce((s, l) => s + Number(l.credit || 0), 0);
                return (
                  <div key={je.id} className={je.status === 'voided' ? 'bg-rose-500/5' : ''}>
                    <div
                      onClick={() => toggleExpand(je.id)}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-muted-foreground shrink-0">
                          {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-sm text-foreground">{je.entry_number}</span>
                            <span className="text-xs font-bold text-muted-foreground">{je.entry_date}</span>
                            <span className="px-2 py-0.5 rounded-md bg-muted text-[10px] font-bold uppercase text-muted-foreground">
                              {je.is_manual ? 'Manual' : je.reference_type.replace(/_/g, ' ')}
                            </span>
                            {je.reversed_entry && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 text-[10px] font-bold">
                                Reverses {je.reversed_entry.entry_number}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${je.status === 'voided'
                                ? 'bg-rose-500/15 text-rose-600'
                                : 'bg-emerald-500/10 text-emerald-600'
                                }`}
                            >
                              {je.status}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-foreground truncate mt-0.5">
                            {je.memo || 'Journal Entry'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right">
                          <p className="text-xs font-bold text-muted-foreground">Amount</p>
                          <p className="text-sm font-mono font-black text-foreground tabular-nums">
                            {formatCurrency(Math.max(entryDebit, entryCredit))}
                          </p>
                        </div>
                        {je.status === 'posted' && !je.reversed_entry_id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReverseTarget(je);
                              setReverseReason('');
                            }}
                            className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 text-xs font-bold hover:bg-rose-500/20"
                          >
                            <RotateCcw size={13} />
                            <span>Void / Reverse</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-10 pb-4 pt-1 bg-muted/20 border-t border-border/50 overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-muted-foreground font-bold border-b border-border/60">
                              <th className="text-left py-2">Account</th>
                              <th className="text-left py-2">Line Description</th>
                              <th className="text-right py-2">Debit</th>
                              <th className="text-right py-2">Credit</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/40">
                            {je.lines.map((line) => (
                              <tr key={line.id}>
                                <td className="py-2 font-bold text-foreground">
                                  <span className="font-mono text-muted-foreground mr-2">{line.account?.code}</span>
                                  {line.account?.name || line.account_id}
                                </td>
                                <td className="py-2 text-muted-foreground">{line.description || '—'}</td>
                                <td className="py-2 text-right font-mono font-bold tabular-nums text-foreground">
                                  {Number(line.debit) > 0 ? formatCurrency(Number(line.debit)) : '—'}
                                </td>
                                <td className="py-2 text-right font-mono font-bold tabular-nums text-foreground">
                                  {Number(line.credit) > 0 ? formatCurrency(Number(line.credit)) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {meta.last_page > 1 && (
            <div className="no-print px-5 py-3.5 border-t border-border flex items-center justify-between bg-muted/20">
              <span className="text-xs font-bold text-muted-foreground">
                Page {meta.current_page} of {meta.last_page} ({meta.total} entries)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={meta.current_page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-bold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={meta.current_page >= meta.last_page}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-bold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Manual Entry Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-lg font-black text-foreground">New Manual Journal Entry</h2>
                <p className="text-xs font-medium text-muted-foreground">Total debits must equal total credits before posting.</p>
              </div>
              <button type="button" onClick={() => setManualOpen(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitManual} className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Entry Date *</label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Memo / Narrative *</label>
                  <input
                    type="text"
                    required
                    maxLength={500}
                    placeholder="e.g. Owner capital injection or month-end accrual adjustment"
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Journal Lines</span>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => [...prev, { account_id: accounts[0]?.id || '', debit: '', credit: '', description: '' }])}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-muted text-xs font-bold hover:bg-muted/80"
                  >
                    <Plus size={14} /> Add Line
                  </button>
                </div>

                {lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-muted/20 p-3 rounded-xl border border-border/60">
                    <div className="sm:col-span-4">
                      <select
                        required
                        value={line.account_id}
                        onChange={(e) => updateLine(idx, { account_id: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-background border border-border text-xs font-bold"
                      >
                        <option value="">Select Account...</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        placeholder="Line description"
                        value={line.description}
                        onChange={(e) => updateLine(idx, { description: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-background border border-border text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Debit"
                        value={line.debit}
                        onChange={(e) => updateLine(idx, { debit: e.target.value, credit: e.target.value ? '' : line.credit })}
                        className="w-full px-3 py-2 rounded-lg bg-background border border-border text-xs font-mono font-bold text-right"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Credit"
                        value={line.credit}
                        onChange={(e) => updateLine(idx, { credit: e.target.value, debit: e.target.value ? '' : line.debit })}
                        className="w-full px-3 py-2 rounded-lg bg-background border border-border text-xs font-mono font-bold text-right"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      {lines.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Balance Verification Footer */}
              <div className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${manualTotals.isBalanced
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400'
                }`}>
                <div className="flex items-center gap-2 text-sm font-black">
                  {manualTotals.isBalanced ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                  <span>
                    {manualTotals.isBalanced
                      ? 'Balanced & Ready to Post'
                      : `Out of Balance (Diff: ${formatCurrency(Math.abs(manualTotals.diff))})`}
                  </span>
                </div>
                <div className="flex items-center gap-5 text-xs font-mono font-black">
                  <span>Debits: {formatCurrency(manualTotals.debits)}</span>
                  <span>Credits: {formatCurrency(manualTotals.credits)}</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!manualTotals.isBalanced || !memo.trim() || submittingManual}
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md hover:opacity-95 disabled:opacity-40"
                >
                  {submittingManual ? 'Posting...' : 'Post Journal Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Void / Reverse Modal */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-black text-foreground">Reverse {reverseTarget.entry_number}</h2>
              <button type="button" onClick={() => setReverseTarget(null)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleConfirmReverse} className="p-6 space-y-4">
              <p className="text-sm text-muted-foreground">
                Posted journals are immutable. Reversing this entry marks <span className="font-mono font-bold text-foreground">{reverseTarget.entry_number}</span> as voided and posts an equal and opposite counter-entry to preserve the audit trail.
              </p>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Reversal Reason</label>
                <input
                  type="text"
                  maxLength={500}
                  placeholder="Optional reason for audit log..."
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReverseTarget(null)}
                  className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReverse}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold shadow-md hover:bg-rose-700 disabled:opacity-50"
                >
                  {submittingReverse ? 'Reversing...' : 'Confirm Void & Reverse'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
