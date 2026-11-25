<?php

namespace App\Http\Controllers;

use App\Models\ChartOfAccount;
use App\Models\JournalEntry;
use App\Models\Store;
use App\Services\AccountingService;
use App\Support\StoreAccessHelper;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class AccountingController extends Controller
{
    public function __construct(protected AccountingService $accounting)
    {
    }

    /**
     * Resolve and verify the active tenant store ID for the request.
     */
    protected function resolveStoreId(Request $request): ?string
    {
        $storeId = $request->query('store_id')
            ?? $request->input('store_id')
            ?? $request->query('eq.store_id')
            ?? $request->input('eq.store_id');

        if (is_string($storeId) && str_starts_with($storeId, 'eq.')) {
            $storeId = substr($storeId, 3);
        }

        if (!$storeId) {
            $store = StoreAccessHelper::resolveActiveStore($request);
            $storeId = $store?->id;
        }

        if (!$storeId) {
            return null;
        }

        if (!Store::where('id', $storeId)->exists()) {
            return null;
        }

        $this->accounting->ensureStoreCoaSeeded((string) $storeId);
        return (string) $storeId;
    }

    /**
     * Normalize balance direction according to an account's normal balance.
     */
    protected static function signedBalance(float $debit, float $credit, string $normalBalance): float
    {
        return $normalBalance === 'credit'
            ? round($credit - $debit, 2)
            : round($debit - $credit, 2);
    }

    /**
     * List Chart of Accounts with live SQL-aggregated balances (no row limit).
     */
    public function indexCoa(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $balancesSub = DB::table('journal_lines')
            ->selectRaw('account_id, COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit, COUNT(*) as lines_count')
            ->where('store_id', $storeId)
            ->groupBy('account_id');

        $accounts = DB::table('chart_of_accounts as coa')
            ->leftJoinSub($balancesSub, 'bal', function ($join) {
                $join->on('bal.account_id', '=', 'coa.id');
            })
            ->where('coa.store_id', $storeId)
            ->orderBy('coa.code', 'asc')
            ->get([
                'coa.id',
                'coa.store_id',
                'coa.code',
                'coa.name',
                'coa.category',
                'coa.sub_type',
                'coa.normal_balance',
                'coa.payment_account_id',
                'coa.is_system',
                'coa.is_active',
                'coa.created_at',
                'coa.updated_at',
                DB::raw('COALESCE(bal.total_debit, 0) as total_debit'),
                DB::raw('COALESCE(bal.total_credit, 0) as total_credit'),
                DB::raw('COALESCE(bal.lines_count, 0) as lines_count'),
            ]);

        $summary = [
            'asset' => 0.0,
            'liability' => 0.0,
            'equity' => 0.0,
            'revenue' => 0.0,
            'cogs' => 0.0,
            'expense' => 0.0,
        ];

        $formatted = $accounts->map(function ($acc) use (&$summary) {
            $debit = round((float) $acc->total_debit, 2);
            $credit = round((float) $acc->total_credit, 2);
            $netBalance = self::signedBalance($debit, $credit, (string) $acc->normal_balance);

            if (array_key_exists($acc->category, $summary)) {
                $catDirection = in_array($acc->category, ['liability', 'equity', 'revenue'], true) ? 'credit' : 'debit';
                $summary[$acc->category] = round(
                    $summary[$acc->category] + self::signedBalance($debit, $credit, $catDirection),
                    2
                );
            }

            return [
                'id' => $acc->id,
                'store_id' => $acc->store_id,
                'code' => $acc->code,
                'name' => $acc->name,
                'category' => $acc->category,
                'sub_type' => $acc->sub_type,
                'normal_balance' => $acc->normal_balance,
                'payment_account_id' => $acc->payment_account_id,
                'is_system' => (bool) $acc->is_system,
                'is_active' => (bool) $acc->is_active,
                'total_debit' => $debit,
                'total_credit' => $credit,
                'net_balance' => $netBalance,
                'lines_count' => (int) $acc->lines_count,
                'created_at' => $acc->created_at,
                'updated_at' => $acc->updated_at,
            ];
        })->values();

        $store = Store::find($storeId);
        $inventoryReconciliation = $store
            ? $this->accounting->getInventoryReconciliationSummary($store)
            : null;

        return response()->json([
            'store_id' => $storeId,
            'accounts' => $formatted,
            'category_totals' => $summary,
            'inventory_reconciliation' => $inventoryReconciliation,
        ]);
    }

    /**
     * Create a new non-system Chart of Account for a store.
     */
    public function storeCoa(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $validated = $request->validate([
            'code' => [
                'required',
                'string',
                'max:20',
                'regex:/^[A-Za-z0-9\-_]+$/',
                Rule::unique('chart_of_accounts', 'code')->where('store_id', $storeId),
            ],
            'name' => ['required', 'string', 'max:120'],
            'category' => ['required', Rule::in(['asset', 'liability', 'equity', 'revenue', 'cogs', 'expense'])],
            'sub_type' => ['nullable', 'string', 'max:60'],
            'normal_balance' => ['nullable', Rule::in(['debit', 'credit'])],
        ]);

        $defaultNormal = in_array($validated['category'], ['liability', 'equity', 'revenue'], true)
            ? 'credit'
            : 'debit';

        $account = ChartOfAccount::create([
            'store_id' => $storeId,
            'code' => strtoupper(trim($validated['code'])),
            'name' => trim($validated['name']),
            'category' => $validated['category'],
            'sub_type' => !empty($validated['sub_type']) ? trim($validated['sub_type']) : $validated['category'],
            'normal_balance' => $validated['normal_balance'] ?? $defaultNormal,
            'is_system' => false,
            'is_active' => true,
        ]);

        return response()->json([
            'account' => $account,
            'message' => 'Account created successfully.',
        ], 201);
    }

    /**
     * Toggle active status or rename custom account. System codes/categories are immutable.
     */
    public function updateCoa(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $account = ChartOfAccount::where('store_id', $storeId)->where('id', $id)->first();
        if (!$account) {
            return response()->json(['error' => 'Account not found for this store'], 404);
        }

        $validated = $request->validate([
            'is_active' => ['sometimes', 'boolean'],
            'name' => ['sometimes', 'string', 'max:120'],
            'sub_type' => ['sometimes', 'nullable', 'string', 'max:60'],
        ]);

        if ($account->is_system && array_key_exists('name', $validated)) {
            return response()->json(['error' => 'System account names cannot be renamed.'], 422);
        }

        $updates = [];
        if (array_key_exists('is_active', $validated)) {
            $updates['is_active'] = (bool) $validated['is_active'];
        }
        if (!$account->is_system) {
            if (array_key_exists('name', $validated)) {
                $updates['name'] = trim($validated['name']);
            }
            if (array_key_exists('sub_type', $validated)) {
                $updates['sub_type'] = $validated['sub_type'] ? trim($validated['sub_type']) : null;
            }
        }

        if (!empty($updates)) {
            $account->update($updates);
        }

        return response()->json([
            'account' => $account->fresh(),
            'message' => 'Account updated successfully.',
        ]);
    }

    /**
     * Delete a custom account only if it is NOT a system account and has zero journal activity.
     */
    public function destroyCoa(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $account = ChartOfAccount::where('store_id', $storeId)->where('id', $id)->first();
        if (!$account) {
            return response()->json(['error' => 'Account not found for this store'], 404);
        }

        if ($account->is_system) {
            return response()->json(['error' => 'System chart of accounts cannot be deleted.'], 422);
        }

        $hasLines = DB::table('journal_lines')->where('account_id', $account->id)->exists();
        if ($hasLines) {
            return response()->json(['error' => 'Cannot delete an account with existing journal entries. Deactivate it instead.'], 422);
        }

        $account->delete();

        return response()->json(['message' => 'Account deleted successfully.']);
    }

    /**
     * Paginated list of Journal Entries with full lines, SQL filters, and summary totals.
     */
    public function indexJournals(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $perPage = max(10, min(100, (int) $request->query('per_page', 25)));
        $from = $request->query('from');
        $to = $request->query('to');
        $status = $request->query('status');
        $referenceType = $request->query('reference_type');
        $isManual = $request->query('is_manual');
        $search = trim((string) $request->query('search', ''));

        $baseQuery = JournalEntry::query()
            ->where('store_id', $storeId)
            ->when($from, fn($q) => $q->where('entry_date', '>=', Carbon::parse($from)->toDateString()))
            ->when($to, fn($q) => $q->where('entry_date', '<=', Carbon::parse($to)->toDateString()))
            ->when($status && in_array($status, ['posted', 'voided'], true), fn($q) => $q->where('status', $status))
            ->when($referenceType, fn($q) => $q->where('reference_type', $referenceType))
            ->when($isManual !== null && $isManual !== '', fn($q) => $q->where('is_manual', filter_var($isManual, FILTER_VALIDATE_BOOLEAN)))
            ->when($search !== '', function ($q) use ($search) {
                $like = '%' . $search . '%';
                $q->where(function ($inner) use ($like) {
                    $inner->where('entry_number', 'like', $like)
                        ->orWhere('memo', 'like', $like)
                        ->orWhere('reference_type', 'like', $like)
                        ->orWhereHas('lines', function ($lq) use ($like) {
                            $lq->where('description', 'like', $like);
                        });
                });
            });

        $matchingEntryIds = (clone $baseQuery)->pluck('id');

        $totals = $matchingEntryIds->isEmpty()
            ? (object) ['total_debit' => 0, 'total_credit' => 0]
            : DB::table('journal_lines')
                ->whereIn('journal_entry_id', $matchingEntryIds)
                ->selectRaw('COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit')
                ->first();

        $paginator = $baseQuery
            ->with([
                'lines' => fn($q) => $q->orderByDesc('debit')->orderBy('id'),
                'lines.account:id,code,name,category,normal_balance',
                'reversedEntry:id,entry_number',
                'creator:id,name,full_name,email',
            ])
            ->orderByDesc('entry_date')
            ->orderByDesc('created_at')
            ->orderByDesc('entry_number')
            ->paginate($perPage);

        return response()->json([
            'store_id' => $storeId,
            'data' => $paginator->items(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'total_debit' => round((float) ($totals->total_debit ?? 0), 2),
                'total_credit' => round((float) ($totals->total_credit ?? 0), 2),
            ],
        ]);
    }

    /**
     * Create a strictly balanced manual double-entry journal entry.
     */
    public function storeManualJournal(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $validated = $request->validate([
            'entry_date' => ['required', 'date'],
            'memo' => ['required', 'string', 'max:500'],
            'lines' => ['required', 'array', 'min:2'],
            'lines.*.account_id' => ['required', 'uuid'],
            'lines.*.debit' => ['required', 'numeric', 'min:0'],
            'lines.*.credit' => ['required', 'numeric', 'min:0'],
            'lines.*.description' => ['nullable', 'string', 'max:255'],
        ]);

        try {
            $entry = $this->accounting->postManualEntry(
                $storeId,
                [
                    'entry_date' => Carbon::parse($validated['entry_date'])->toDateString(),
                    'memo' => trim($validated['memo']),
                ],
                $validated['lines'],
                $request->user()?->id ? (string) $request->user()->id : null
            );

            $entry->load([
                'lines.account:id,code,name,category,normal_balance',
            ]);

            return response()->json([
                'entry' => $entry,
                'message' => "Manual journal {$entry->entry_number} posted successfully.",
            ], 201);
        } catch (\InvalidArgumentException|\RuntimeException $e) {
            return response()->json([
                'error' => $e->getMessage(),
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * Immutably void and reverse an existing posted journal entry via a counter-entry.
     */
    public function reverseJournal(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $entry = JournalEntry::where('store_id', $storeId)->where('id', $id)->first();
        if (!$entry) {
            return response()->json(['error' => 'Journal entry not found for this store'], 404);
        }

        if ($entry->status === 'voided' || JournalEntry::where('store_id', $storeId)->where('reversed_entry_id', $entry->id)->exists()) {
            return response()->json([
                'error' => "Journal entry {$entry->entry_number} is already voided/reversed.",
                'message' => "Journal entry {$entry->entry_number} is already voided/reversed.",
            ], 422);
        }

        if (!empty($entry->reversed_entry_id)) {
            return response()->json([
                'error' => 'Reversal counter-entries cannot be reversed.',
                'message' => 'Reversal counter-entries cannot be reversed.',
            ], 422);
        }

        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        try {
            $reversal = $this->accounting->reverseEntry(
                (string) $entry->id,
                $request->user()?->id ? (string) $request->user()->id : null,
                !empty($validated['reason']) ? trim($validated['reason']) : null
            );

            $reversal->load(['lines.account:id,code,name,category,normal_balance', 'reversedEntry:id,entry_number']);

            return response()->json([
                'reversal' => $reversal,
                'voided_entry_id' => $entry->id,
                'message' => "Journal {$entry->entry_number} reversed via {$reversal->entry_number}.",
            ], 201);
        } catch (\RuntimeException $e) {
            return response()->json([
                'error' => $e->getMessage(),
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * Direct SQL General Ledger / Account Statement with Opening, Running & Closing Balances.
     */
    public function generalLedger(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $accounts = ChartOfAccount::where('store_id', $storeId)
            ->orderBy('code')
            ->get(['id', 'code', 'name', 'category', 'sub_type', 'normal_balance', 'is_active']);

        $accountId = $request->query('account_id');
        $account = $accountId
            ? $accounts->firstWhere('id', $accountId)
            : ($accounts->firstWhere('code', '1010') ?? $accounts->first());

        if (!$account) {
            return response()->json([
                'store_id' => $storeId,
                'account' => null,
                'accounts' => $accounts,
                'opening_balance' => 0,
                'closing_balance' => 0,
                'period_debit' => 0,
                'period_credit' => 0,
                'lines' => [],
            ]);
        }

        $from = $request->query('from') ? Carbon::parse($request->query('from'))->toDateString() : null;
        $to = $request->query('to') ? Carbon::parse($request->query('to'))->toDateString() : null;

        // 1. Opening balance purely from MySQL before `from` date
        $openingBalance = 0.0;
        if ($from) {
            $openRow = DB::table('journal_lines as jl')
                ->join('journal_entries as je', 'je.id', '=', 'jl.journal_entry_id')
                ->where('jl.store_id', $storeId)
                ->where('jl.account_id', $account->id)
                ->where('je.entry_date', '<', $from)
                ->selectRaw('COALESCE(SUM(jl.debit), 0) as debits, COALESCE(SUM(jl.credit), 0) as credits')
                ->first();

            $openingBalance = self::signedBalance(
                (float) ($openRow->debits ?? 0),
                (float) ($openRow->credits ?? 0),
                (string) $account->normal_balance
            );
        }

        // 2. Period totals purely from MySQL (never capped)
        $periodBase = DB::table('journal_lines as jl')
            ->join('journal_entries as je', 'je.id', '=', 'jl.journal_entry_id')
            ->where('jl.store_id', $storeId)
            ->where('jl.account_id', $account->id)
            ->when($from, fn($q) => $q->where('je.entry_date', '>=', $from))
            ->when($to, fn($q) => $q->where('je.entry_date', '<=', $to));

        $periodAgg = (clone $periodBase)
            ->selectRaw('COALESCE(SUM(jl.debit), 0) as period_debit, COALESCE(SUM(jl.credit), 0) as period_credit, COUNT(*) as total_lines')
            ->first();

        $periodDebit = round((float) ($periodAgg->period_debit ?? 0), 2);
        $periodCredit = round((float) ($periodAgg->period_credit ?? 0), 2);
        $periodNetDelta = self::signedBalance($periodDebit, $periodCredit, (string) $account->normal_balance);
        $closingBalance = round($openingBalance + $periodNetDelta, 2);

        // 3. Chronological lines with computed running balance
        $rawLines = (clone $periodBase)
            ->orderBy('je.entry_date', 'asc')
            ->orderBy('je.created_at', 'asc')
            ->orderBy('je.entry_number', 'asc')
            ->orderBy('jl.id', 'asc')
            ->limit(5000)
            ->get([
                'jl.id',
                'jl.journal_entry_id',
                'jl.debit',
                'jl.credit',
                'jl.party_type',
                'jl.party_id',
                'jl.description',
                'je.entry_number',
                'je.entry_date',
                'je.reference_type',
                'je.reference_id',
                'je.event_key',
                'je.memo',
                'je.status',
                'je.is_manual',
            ]);

        $running = $openingBalance;
        $lines = $rawLines->map(function ($row) use (&$running, $account) {
            $debit = round((float) $row->debit, 2);
            $credit = round((float) $row->credit, 2);
            $running = round($running + self::signedBalance($debit, $credit, (string) $account->normal_balance), 2);

            return [
                'id' => $row->id,
                'journal_entry_id' => $row->journal_entry_id,
                'entry_number' => $row->entry_number,
                'entry_date' => $row->entry_date,
                'reference_type' => $row->reference_type,
                'reference_id' => $row->reference_id,
                'event_key' => $row->event_key,
                'memo' => $row->memo,
                'description' => $row->description ?: $row->memo,
                'status' => $row->status,
                'is_manual' => (bool) $row->is_manual,
                'debit' => $debit,
                'credit' => $credit,
                'running_balance' => $running,
            ];
        })->values();

        return response()->json([
            'store_id' => $storeId,
            'from' => $from,
            'to' => $to,
            'account' => $account,
            'accounts' => $accounts,
            'opening_balance' => $openingBalance,
            'period_debit' => $periodDebit,
            'period_credit' => $periodCredit,
            'closing_balance' => $closingBalance,
            'total_lines' => (int) ($periodAgg->total_lines ?? 0),
            'lines' => $lines,
        ]);
    }

    /**
     * Direct SQL Trial Balance across all active/used accounts verifying Total Debits === Total Credits.
     */
    public function trialBalance(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $from = $request->query('from') ? Carbon::parse($request->query('from'))->toDateString() : null;
        $to = $request->query('to')
            ? Carbon::parse($request->query('to'))->toDateString()
            : ($request->query('as_of_date') ? Carbon::parse($request->query('as_of_date'))->toDateString() : now()->toDateString());

        $includeZero = filter_var($request->query('include_zero', false), FILTER_VALIDATE_BOOLEAN);

        $aggSub = DB::table('journal_lines as jl')
            ->join('journal_entries as je', 'je.id', '=', 'jl.journal_entry_id')
            ->where('jl.store_id', $storeId)
            ->when($from, fn($q) => $q->where('je.entry_date', '>=', $from))
            ->where('je.entry_date', '<=', $to)
            ->groupBy('jl.account_id')
            ->selectRaw('jl.account_id, COALESCE(SUM(jl.debit), 0) as sum_debit, COALESCE(SUM(jl.credit), 0) as sum_credit');

        $rows = DB::table('chart_of_accounts as coa')
            ->leftJoinSub($aggSub, 'agg', fn($join) => $join->on('agg.account_id', '=', 'coa.id'))
            ->where('coa.store_id', $storeId)
            ->orderBy('coa.code', 'asc')
            ->get([
                'coa.id',
                'coa.code',
                'coa.name',
                'coa.category',
                'coa.normal_balance',
                'coa.is_active',
                DB::raw('COALESCE(agg.sum_debit, 0) as sum_debit'),
                DB::raw('COALESCE(agg.sum_credit, 0) as sum_credit'),
            ]);

        $totalDebits = 0.0;
        $totalCredits = 0.0;
        $grossDebits = 0.0;
        $grossCredits = 0.0;

        $accounts = [];
        foreach ($rows as $r) {
            $d = round((float) $r->sum_debit, 2);
            $c = round((float) $r->sum_credit, 2);
            $signed = round($d - $c, 2);

            if (!$includeZero && !$r->is_active && abs($d) < 0.005 && abs($c) < 0.005) {
                continue;
            }
            if (!$includeZero && abs($signed) < 0.005 && abs($d) < 0.005 && abs($c) < 0.005) {
                continue;
            }

            $debitBal = $signed > 0.004 ? $signed : 0.0;
            $creditBal = $signed < -0.004 ? round(abs($signed), 2) : 0.0;

            $totalDebits = round($totalDebits + $debitBal, 2);
            $totalCredits = round($totalCredits + $creditBal, 2);
            $grossDebits = round($grossDebits + $d, 2);
            $grossCredits = round($grossCredits + $c, 2);

            $accounts[] = [
                'account_id' => $r->id,
                'code' => $r->code,
                'name' => $r->name,
                'category' => $r->category,
                'normal_balance' => $r->normal_balance,
                'period_debit' => $d,
                'period_credit' => $c,
                'debit_balance' => $debitBal,
                'credit_balance' => $creditBal,
            ];
        }

        $diff = round($totalDebits - $totalCredits, 2);

        return response()->json([
            'store_id' => $storeId,
            'from' => $from,
            'as_of_date' => $to,
            'accounts' => $accounts,
            'total_debits' => $totalDebits,
            'total_credits' => $totalCredits,
            'gross_debits' => $grossDebits,
            'gross_credits' => $grossCredits,
            'difference' => $diff,
            'is_balanced' => abs($diff) < 0.01 && abs($grossDebits - $grossCredits) < 0.01,
        ]);
    }

    /**
     * Direct SQL Profit & Loss (Income Statement) over any date range.
     */
    public function profitAndLoss(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $from = $request->query('from')
            ? Carbon::parse($request->query('from'))->toDateString()
            : now()->startOfMonth()->toDateString();
        $to = $request->query('to')
            ? Carbon::parse($request->query('to'))->toDateString()
            : now()->toDateString();

        $aggSub = DB::table('journal_lines as jl')
            ->join('journal_entries as je', 'je.id', '=', 'jl.journal_entry_id')
            ->where('jl.store_id', $storeId)
            ->where('je.entry_date', '>=', $from)
            ->where('je.entry_date', '<=', $to)
            ->groupBy('jl.account_id')
            ->selectRaw('jl.account_id, COALESCE(SUM(jl.debit), 0) as sum_debit, COALESCE(SUM(jl.credit), 0) as sum_credit');

        $rows = DB::table('chart_of_accounts as coa')
            ->leftJoinSub($aggSub, 'agg', fn($join) => $join->on('agg.account_id', '=', 'coa.id'))
            ->where('coa.store_id', $storeId)
            ->whereIn('coa.category', ['revenue', 'cogs', 'expense'])
            ->orderBy('coa.code', 'asc')
            ->get([
                'coa.id',
                'coa.code',
                'coa.name',
                'coa.category',
                'coa.sub_type',
                'coa.normal_balance',
                DB::raw('COALESCE(agg.sum_debit, 0) as sum_debit'),
                DB::raw('COALESCE(agg.sum_credit, 0) as sum_credit'),
            ]);

        $revenueAccounts = [];
        $cogsAccounts = [];
        $expenseAccounts = [];
        $grossRevenue = 0.0;
        $contraRevenue = 0.0;
        $totalCogs = 0.0;
        $totalExpenses = 0.0;

        foreach ($rows as $r) {
            $d = round((float) $r->sum_debit, 2);
            $c = round((float) $r->sum_credit, 2);

            if ($r->category === 'revenue') {
                // Contra-revenue accounts like 4100 Sales Returns have normal_balance = debit -> negative effect on Net Revenue
                $netRevContribution = round($c - $d, 2);
                if (abs($netRevContribution) < 0.005 && $d < 0.005 && $c < 0.005) {
                    continue;
                }
                if ($r->normal_balance === 'debit') {
                    $contraRevenue = round($contraRevenue + round($d - $c, 2), 2);
                } else {
                    $grossRevenue = round($grossRevenue + $netRevContribution, 2);
                }
                $revenueAccounts[] = [
                    'account_id' => $r->id,
                    'code' => $r->code,
                    'name' => $r->name,
                    'sub_type' => $r->sub_type,
                    'normal_balance' => $r->normal_balance,
                    'amount' => $netRevContribution,
                ];
            } elseif ($r->category === 'cogs') {
                $amt = round($d - $c, 2);
                if (abs($amt) < 0.005 && $d < 0.005 && $c < 0.005) {
                    continue;
                }
                $totalCogs = round($totalCogs + $amt, 2);
                $cogsAccounts[] = [
                    'account_id' => $r->id,
                    'code' => $r->code,
                    'name' => $r->name,
                    'sub_type' => $r->sub_type,
                    'amount' => $amt,
                ];
            } elseif ($r->category === 'expense') {
                $amt = round($d - $c, 2);
                if (abs($amt) < 0.005 && $d < 0.005 && $c < 0.005) {
                    continue;
                }
                $totalExpenses = round($totalExpenses + $amt, 2);
                $expenseAccounts[] = [
                    'account_id' => $r->id,
                    'code' => $r->code,
                    'name' => $r->name,
                    'sub_type' => $r->sub_type,
                    'amount' => $amt,
                ];
            }
        }

        $netRevenue = round($grossRevenue - $contraRevenue, 2);
        $grossProfit = round($netRevenue - $totalCogs, 2);
        $netIncome = round($grossProfit - $totalExpenses, 2);

        return response()->json([
            'store_id' => $storeId,
            'from' => $from,
            'to' => $to,
            'revenue_accounts' => $revenueAccounts,
            'cogs_accounts' => $cogsAccounts,
            'expense_accounts' => $expenseAccounts,
            'gross_revenue' => $grossRevenue,
            'contra_revenue' => $contraRevenue,
            'net_revenue' => $netRevenue,
            'total_cogs' => $totalCogs,
            'gross_profit' => $grossProfit,
            'total_expenses' => $totalExpenses,
            'net_income' => $netIncome,
        ]);
    }

    /**
     * Direct SQL Balance Sheet as of a given date (Assets === Liabilities + Equity).
     */
    public function balanceSheet(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $asOfDate = $request->query('as_of_date')
            ? Carbon::parse($request->query('as_of_date'))->toDateString()
            : now()->toDateString();

        $aggSub = DB::table('journal_lines as jl')
            ->join('journal_entries as je', 'je.id', '=', 'jl.journal_entry_id')
            ->where('jl.store_id', $storeId)
            ->where('je.entry_date', '<=', $asOfDate)
            ->groupBy('jl.account_id')
            ->selectRaw('jl.account_id, COALESCE(SUM(jl.debit), 0) as sum_debit, COALESCE(SUM(jl.credit), 0) as sum_credit');

        $rows = DB::table('chart_of_accounts as coa')
            ->leftJoinSub($aggSub, 'agg', fn($join) => $join->on('agg.account_id', '=', 'coa.id'))
            ->where('coa.store_id', $storeId)
            ->orderBy('coa.code', 'asc')
            ->get([
                'coa.id',
                'coa.code',
                'coa.name',
                'coa.category',
                'coa.sub_type',
                'coa.normal_balance',
                DB::raw('COALESCE(agg.sum_debit, 0) as sum_debit'),
                DB::raw('COALESCE(agg.sum_credit, 0) as sum_credit'),
            ]);

        $assets = [];
        $liabilities = [];
        $equityAccounts = [];
        $totalAssets = 0.0;
        $totalLiabilities = 0.0;
        $totalPostedEquity = 0.0;
        $cumulativeRevenue = 0.0;
        $cumulativeCogs = 0.0;
        $cumulativeExpenses = 0.0;

        foreach ($rows as $r) {
            $d = round((float) $r->sum_debit, 2);
            $c = round((float) $r->sum_credit, 2);

            if ($r->category === 'asset') {
                // Assets section expresses asset carrying value (credit-normal contra-asset reduces Assets)
                $bal = round($d - $c, 2);
                if (abs($bal) >= 0.005 || $d >= 0.005 || $c >= 0.005) {
                    $totalAssets = round($totalAssets + $bal, 2);
                    $assets[] = [
                        'account_id' => $r->id,
                        'code' => $r->code,
                        'name' => $r->name,
                        'sub_type' => $r->sub_type,
                        'balance' => $bal,
                    ];
                }
            } elseif ($r->category === 'liability') {
                $bal = round($c - $d, 2);
                if (abs($bal) >= 0.005 || $d >= 0.005 || $c >= 0.005) {
                    $totalLiabilities = round($totalLiabilities + $bal, 2);
                    $liabilities[] = [
                        'account_id' => $r->id,
                        'code' => $r->code,
                        'name' => $r->name,
                        'sub_type' => $r->sub_type,
                        'balance' => $bal,
                    ];
                }
            } elseif ($r->category === 'equity') {
                // Credit-normal capital/retained earnings increase equity; debit-normal drawings (3200) reduce equity
                $bal = round($c - $d, 2);
                if (abs($bal) >= 0.005 || $d >= 0.005 || $c >= 0.005) {
                    $totalPostedEquity = round($totalPostedEquity + $bal, 2);
                    $equityAccounts[] = [
                        'account_id' => $r->id,
                        'code' => $r->code,
                        'name' => $r->name,
                        'sub_type' => $r->sub_type,
                        'balance' => $bal,
                    ];
                }
            } elseif ($r->category === 'revenue') {
                $cumulativeRevenue = round($cumulativeRevenue + round($c - $d, 2), 2);
            } elseif ($r->category === 'cogs') {
                $cumulativeCogs = round($cumulativeCogs + round($d - $c, 2), 2);
            } elseif ($r->category === 'expense') {
                $cumulativeExpenses = round($cumulativeExpenses + round($d - $c, 2), 2);
            }
        }

        $currentPeriodNetIncome = round($cumulativeRevenue - $cumulativeCogs - $cumulativeExpenses, 2);
        $totalEquity = round($totalPostedEquity + $currentPeriodNetIncome, 2);
        $totalLiabilitiesAndEquity = round($totalLiabilities + $totalEquity, 2);
        $difference = round($totalAssets - $totalLiabilitiesAndEquity, 2);

        $store = Store::find($storeId);
        $inventoryReconciliation = $store
            ? $this->accounting->getInventoryReconciliationSummary($store)
            : null;

        return response()->json([
            'store_id' => $storeId,
            'as_of_date' => $asOfDate,
            'assets' => $assets,
            'liabilities' => $liabilities,
            'equity_accounts' => $equityAccounts,
            'current_net_income' => $currentPeriodNetIncome,
            'total_assets' => $totalAssets,
            'total_liabilities' => $totalLiabilities,
            'total_posted_equity' => $totalPostedEquity,
            'total_equity' => $totalEquity,
            'total_liabilities_and_equity' => $totalLiabilitiesAndEquity,
            'difference' => $difference,
            'is_balanced' => abs($difference) < 0.01,
            'inventory_reconciliation' => $inventoryReconciliation,
        ]);
    }

    /**
     * Get live 1200 Inventory GL vs. Physical Stock Report Valuation reconciliation status.
     */
    public function inventoryReconciliation(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $store = Store::findOrFail($storeId);
        return response()->json($this->accounting->getInventoryReconciliationSummary($store));
    }

    /**
     * Idempotently synchronize 1200 Inventory GL balance with the store's physical Stock Report valuation
     * via an Opening Inventory / Capital Contribution journal entry (Dr 1200 / Cr 3000).
     */
    public function reconcileInventory(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $store = Store::findOrFail($storeId);
        $entryDate = $request->input('entry_date')
            ? Carbon::parse($request->input('entry_date'))->toDateString()
            : null;

        $entry = $this->accounting->syncOpeningInventoryValuation(
            $store,
            $request->user()?->id ? (string) $request->user()->id : null,
            $entryDate
        );

        $summary = $this->accounting->getInventoryReconciliationSummary($store);

        return response()->json([
            'entry' => $entry?->load('lines.account:id,code,name,category,normal_balance'),
            'inventory_reconciliation' => $summary,
            'message' => $entry
                ? "Opening inventory reconciled via journal {$entry->entry_number}."
                : 'Inventory ledger is already reconciled with physical stock valuation.',
        ]);
    }
}
