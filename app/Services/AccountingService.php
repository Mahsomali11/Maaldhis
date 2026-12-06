<?php

namespace App\Services;

use App\Models\AccountTransfer;
use App\Models\ChartOfAccount;
use App\Models\Expense;
use App\Models\JournalEntry;
use App\Models\JournalLine;
use App\Models\Payment;
use App\Models\PaymentAccount;
use App\Models\PharmacySale;
use App\Models\Purchase;
use App\Models\Sale;
use App\Models\Store;
use App\Models\Treatment;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class AccountingService
{
    public const CODE_CASH_ON_HAND = '1010';
    public const CODE_MOBILE_MONEY = '1020';
    public const CODE_BANK_ACCOUNT = '1030';
    public const CODE_CARD_CLEARING = '1040';
    public const CODE_ACCOUNTS_RECEIVABLE = '1100';
    public const CODE_INVENTORY = '1200';
    public const CODE_ACCOUNTS_PAYABLE = '2000';
    public const CODE_TAX_PAYABLE = '2100';
    public const CODE_OWNER_EQUITY = '3000';
    public const CODE_RETAINED_EARNINGS = '3100';
    public const CODE_OWNER_DRAWINGS = '3200';
    public const CODE_PRIMARY_REVENUE = '4000';
    public const CODE_SECONDARY_REVENUE = '4010';
    public const CODE_SALES_RETURNS = '4100';
    public const CODE_COGS = '5000';
    public const CODE_OPEX_GENERAL = '5100';
    public const CODE_OPEX_RENT_UTILITIES = '5110';
    public const CODE_OPEX_SALARIES = '5120';
    public const CODE_OPEX_TRANSPORT = '5130';
    public const CODE_OPEX_SUPPLIES = '5140';

    public static function accountingTablesExist(): bool
    {
        return Schema::hasTable('chart_of_accounts')
            && Schema::hasTable('journal_entries')
            && Schema::hasTable('journal_lines');
    }

    public function normalizeBusinessModel(Store $store): string
    {
        $raw = strtolower(trim((string) ($store->business_type ?? 'retail')));
        if (in_array($raw, ['dental', 'dental_clinic'], true)) {
            return 'dental';
        }
        if ($raw === 'pharmacy' || (!empty($store->has_pharmacy_module) && $raw !== 'dental')) {
            return 'pharmacy';
        }
        if (str_contains($raw, 'restaurant')) {
            return 'restaurant';
        }
        return 'retail';
    }

    public function getDefaultCoaDefinitions(Store $store): array
    {
        $model = $this->normalizeBusinessModel($store);

        $inventoryName = match ($model) {
            'pharmacy' => 'Medical & Drug Inventory',
            'dental' => 'Dental Supplies Inventory',
            'restaurant' => 'Kitchen & Beverage Inventory',
            default => 'Merchandise Inventory',
        };

        $primaryRevName = match ($model) {
            'pharmacy' => 'Dispensary Sales Revenue',
            'dental' => 'Clinical & Procedure Revenue',
            'restaurant' => 'Restaurant & Dining Revenue',
            default => 'Sales Revenue',
        };

        $secondaryRevName = match ($model) {
            'dental' => 'Dental Supplies Sales',
            'restaurant' => 'Takeaway & Delivery Revenue',
            default => 'Service Revenue',
        };

        $cogsName = match ($model) {
            'pharmacy' => 'Cost of Dispensed Medicines',
            'dental' => 'Cost of Dental Supplies Used',
            'restaurant' => 'Cost of Food & Beverage Sold',
            default => 'Cost of Goods Sold',
        };

        return [
            ['code' => self::CODE_CASH_ON_HAND, 'name' => 'Cash on Hand', 'category' => 'asset', 'sub_type' => 'cash', 'normal_balance' => 'debit'],
            ['code' => self::CODE_MOBILE_MONEY, 'name' => 'Mobile Money Clearing', 'category' => 'asset', 'sub_type' => 'mobile_money', 'normal_balance' => 'debit'],
            ['code' => self::CODE_BANK_ACCOUNT, 'name' => 'Bank Account', 'category' => 'asset', 'sub_type' => 'bank', 'normal_balance' => 'debit'],
            ['code' => self::CODE_CARD_CLEARING, 'name' => 'Card Clearing', 'category' => 'asset', 'sub_type' => 'card_clearing', 'normal_balance' => 'debit'],
            ['code' => self::CODE_ACCOUNTS_RECEIVABLE, 'name' => 'Accounts Receivable', 'category' => 'asset', 'sub_type' => 'accounts_receivable', 'normal_balance' => 'debit'],
            ['code' => self::CODE_INVENTORY, 'name' => $inventoryName, 'category' => 'asset', 'sub_type' => 'inventory', 'normal_balance' => 'debit'],
            ['code' => self::CODE_ACCOUNTS_PAYABLE, 'name' => 'Accounts Payable', 'category' => 'liability', 'sub_type' => 'accounts_payable', 'normal_balance' => 'credit'],
            ['code' => self::CODE_TAX_PAYABLE, 'name' => 'Sales Tax / VAT Payable', 'category' => 'liability', 'sub_type' => 'tax_payable', 'normal_balance' => 'credit'],
            ['code' => self::CODE_OWNER_EQUITY, 'name' => "Owner's Capital", 'category' => 'equity', 'sub_type' => 'owner_equity', 'normal_balance' => 'credit'],
            ['code' => self::CODE_RETAINED_EARNINGS, 'name' => 'Retained Earnings', 'category' => 'equity', 'sub_type' => 'retained_earnings', 'normal_balance' => 'credit'],
            ['code' => self::CODE_OWNER_DRAWINGS, 'name' => 'Owner Drawings', 'category' => 'equity', 'sub_type' => 'drawings', 'normal_balance' => 'debit'],
            ['code' => self::CODE_PRIMARY_REVENUE, 'name' => $primaryRevName, 'category' => 'revenue', 'sub_type' => 'sales_revenue', 'normal_balance' => 'credit'],
            ['code' => self::CODE_SECONDARY_REVENUE, 'name' => $secondaryRevName, 'category' => 'revenue', 'sub_type' => 'service_revenue', 'normal_balance' => 'credit'],
            ['code' => self::CODE_SALES_RETURNS, 'name' => 'Sales Returns & Allowances', 'category' => 'revenue', 'sub_type' => 'sales_returns', 'normal_balance' => 'debit'],
            ['code' => self::CODE_COGS, 'name' => $cogsName, 'category' => 'cogs', 'sub_type' => 'cogs', 'normal_balance' => 'debit'],
            ['code' => self::CODE_OPEX_GENERAL, 'name' => 'Operating Expenses (General)', 'category' => 'expense', 'sub_type' => 'operating_expense', 'normal_balance' => 'debit'],
            ['code' => self::CODE_OPEX_RENT_UTILITIES, 'name' => 'Rent & Utilities Expense', 'category' => 'expense', 'sub_type' => 'operating_expense', 'normal_balance' => 'debit'],
            ['code' => self::CODE_OPEX_SALARIES, 'name' => 'Salaries & Wages Expense', 'category' => 'expense', 'sub_type' => 'operating_expense', 'normal_balance' => 'debit'],
            ['code' => self::CODE_OPEX_TRANSPORT, 'name' => 'Transport & Errands Expense', 'category' => 'expense', 'sub_type' => 'operating_expense', 'normal_balance' => 'debit'],
            ['code' => self::CODE_OPEX_SUPPLIES, 'name' => 'Supplies & Maintenance Expense', 'category' => 'expense', 'sub_type' => 'operating_expense', 'normal_balance' => 'debit'],
        ];
    }

    /**
     * Seed default system Chart of Accounts for a store and link its active payment_accounts.
     */
    public function seedChartOfAccountsForStore(Store $store): array
    {
        if (!self::accountingTablesExist()) {
            return ['accounts_created' => 0, 'payment_accounts_linked' => 0, 'total_accounts' => 0];
        }

        $accountsCreated = 0;
        $paymentAccountsLinked = 0;

        DB::transaction(function () use ($store, &$accountsCreated, &$paymentAccountsLinked) {
            $existingCodes = ChartOfAccount::where('store_id', $store->id)
                ->pluck('code')
                ->flip()
                ->all();

            foreach ($this->getDefaultCoaDefinitions($store) as $def) {
                if (isset($existingCodes[$def['code']])) {
                    continue;
                }
                ChartOfAccount::create([
                    'id' => (string) Str::uuid(),
                    'store_id' => $store->id,
                    'code' => $def['code'],
                    'name' => $def['name'],
                    'category' => $def['category'],
                    'sub_type' => $def['sub_type'],
                    'normal_balance' => $def['normal_balance'],
                    'payment_account_id' => null,
                    'is_system' => true,
                    'is_active' => true,
                ]);
                $existingCodes[$def['code']] = true;
                $accountsCreated++;
            }

            if (Schema::hasTable('payment_accounts')) {
                $paymentAccounts = PaymentAccount::where('store_id', $store->id)
                    ->orderBy('created_at', 'asc')
                    ->get();
                foreach ($paymentAccounts as $pa) {
                    $alreadyLinked = ChartOfAccount::where('store_id', $store->id)
                        ->where('payment_account_id', $pa->id)
                        ->exists();
                    $this->syncPaymentAccountCoa($pa);
                    if (!$alreadyLinked) {
                        $paymentAccountsLinked++;
                    }
                }
            }
        });

        $total = ChartOfAccount::where('store_id', $store->id)->count();

        return [
            'accounts_created' => $accountsCreated,
            'payment_accounts_linked' => $paymentAccountsLinked,
            'total_accounts' => $total,
        ];
    }

    public function ensureStoreCoaSeeded(string $storeId): void
    {
        if (!self::accountingTablesExist() || trim($storeId) === '') {
            return;
        }

        if (ChartOfAccount::where('store_id', $storeId)->exists()) {
            return;
        }

        $store = Store::find($storeId);
        if ($store) {
            $this->seedChartOfAccountsForStore($store);
        }
    }

    /**
     * Create or synchronize a Chart of Accounts asset ledger row for a PaymentAccount.
     */
    public function syncPaymentAccountCoa(PaymentAccount $paymentAccount): ?ChartOfAccount
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $subType = $this->mapPaymentAccountSubType($paymentAccount->account_type, $paymentAccount->account_name);
        $displayName = trim((string) $paymentAccount->account_name);
        if (!empty($paymentAccount->account_type) && stripos($displayName, (string) $paymentAccount->account_type) === false) {
            $displayName .= " ({$paymentAccount->account_type})";
        }

        $existing = ChartOfAccount::where('store_id', $paymentAccount->store_id)
            ->where('payment_account_id', $paymentAccount->id)
            ->first();

        if ($existing) {
            $existing->update([
                'name' => $displayName ?: $existing->name,
                'sub_type' => $subType,
                'is_active' => (bool) $paymentAccount->is_active,
            ]);
            return $existing;
        }

        $code = $this->allocateNextPaymentCoaCode((string) $paymentAccount->store_id);

        return ChartOfAccount::create([
            'id' => (string) Str::uuid(),
            'store_id' => $paymentAccount->store_id,
            'code' => $code,
            'name' => $displayName ?: 'Payment Account',
            'category' => 'asset',
            'sub_type' => $subType,
            'normal_balance' => 'debit',
            'payment_account_id' => $paymentAccount->id,
            'is_system' => true,
            'is_active' => (bool) $paymentAccount->is_active,
        ]);
    }

    private function allocateNextPaymentCoaCode(string $storeId): string
    {
        $used = ChartOfAccount::where('store_id', $storeId)
            ->pluck('code')
            ->flip()
            ->all();

        for ($n = 1051; $n <= 1099; $n++) {
            $candidate = (string) $n;
            if (!isset($used[$candidate])) {
                return $candidate;
            }
        }

        $suffix = 1;
        do {
            $candidate = '105-' . $suffix;
            $suffix++;
        } while (isset($used[$candidate]));

        return $candidate;
    }

    private function mapPaymentAccountSubType(?string $accountType, ?string $accountName = null): string
    {
        $combined = strtolower(trim((string) (($accountType ?? '') . ' ' . ($accountName ?? ''))));
        if (str_contains($combined, 'mobile') || str_contains($combined, 'mpesa') || str_contains($combined, 'm-pesa') || str_contains($combined, 'evc') || str_contains($combined, 'zaad') || str_contains($combined, 'edahab')) {
            return 'mobile_money';
        }
        if (str_contains($combined, 'bank')) {
            return 'bank';
        }
        if (str_contains($combined, 'card') || str_contains($combined, 'pos')) {
            return 'card_clearing';
        }
        return 'cash';
    }

    public function getCoaAccountByCode(string $storeId, string $code): ChartOfAccount
    {
        $this->ensureStoreCoaSeeded($storeId);
        $acc = ChartOfAccount::where('store_id', $storeId)->where('code', $code)->first();
        if ($acc) {
            return $acc;
        }

        $store = Store::findOrFail($storeId);
        $this->seedChartOfAccountsForStore($store);
        return ChartOfAccount::where('store_id', $storeId)->where('code', $code)->firstOrFail();
    }

    public function resolveCashOrPaymentCoaAccount(string $storeId, ?string $paymentAccountId = null, ?string $method = 'cash'): ChartOfAccount
    {
        $this->ensureStoreCoaSeeded($storeId);

        if (!empty($paymentAccountId)) {
            $linked = ChartOfAccount::where('store_id', $storeId)
                ->where('payment_account_id', $paymentAccountId)
                ->first();
            if ($linked) {
                return $linked;
            }
            $pa = PaymentAccount::where('store_id', $storeId)->where('id', $paymentAccountId)->first();
            if ($pa) {
                $created = $this->syncPaymentAccountCoa($pa);
                if ($created) {
                    return $created;
                }
            }
        }

        $m = strtolower(trim((string) ($method ?? 'cash')));
        $fallbackCode = match (true) {
            str_contains($m, 'mobile') || str_contains($m, 'mpesa') || str_contains($m, 'evc') || str_contains($m, 'zaad') || str_contains($m, 'edahab') => self::CODE_MOBILE_MONEY,
            str_contains($m, 'bank') => self::CODE_BANK_ACCOUNT,
            str_contains($m, 'card') => self::CODE_CARD_CLEARING,
            default => self::CODE_CASH_ON_HAND,
        };

        return $this->getCoaAccountByCode($storeId, $fallbackCode);
    }

    public function resolveExpenseCoaAccount(string $storeId, ?string $expenseType): ChartOfAccount
    {
        $t = strtolower(trim((string) ($expenseType ?? '')));
        $code = match (true) {
            str_contains($t, 'rent') || str_contains($t, 'lease') || str_contains($t, 'util') || str_contains($t, 'electric') || str_contains($t, 'water') || str_contains($t, 'internet') => self::CODE_OPEX_RENT_UTILITIES,
            str_contains($t, 'salar') || str_contains($t, 'wage') || str_contains($t, 'payroll') || str_contains($t, 'staff') => self::CODE_OPEX_SALARIES,
            str_contains($t, 'transport') || str_contains($t, 'fuel') || str_contains($t, 'deliver') || str_contains($t, 'errand') || str_contains($t, 'travel') => self::CODE_OPEX_TRANSPORT,
            str_contains($t, 'suppl') || str_contains($t, 'maint') || str_contains($t, 'repair') || str_contains($t, 'clean') || str_contains($t, 'office') => self::CODE_OPEX_SUPPLIES,
            default => self::CODE_OPEX_GENERAL,
        };

        return $this->getCoaAccountByCode($storeId, $code);
    }

    /**
     * Post an immutable, strictly balanced journal entry inside DB::transaction.
     *
     * Idempotent when reference_id is non-empty via (store_id, reference_type, reference_id, event_key).
     * Returns null when all normalized lines evaluate to zero (no-op business event).
     */
    public function postJournalEntry(string $storeId, array $header, array $rawLines, bool $requireNonEmpty = false): ?JournalEntry
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $referenceType = (string) ($header['reference_type'] ?? 'system');
        $referenceId = isset($header['reference_id']) && $header['reference_id'] !== '' ? (string) $header['reference_id'] : null;
        $eventKey = (string) ($header['event_key'] ?? 'posted');
        $isManual = !empty($header['is_manual']);

        $normalizedLines = [];
        $sumDebit = 0.0;
        $sumCredit = 0.0;

        foreach ($rawLines as $idx => $line) {
            $accountId = trim((string) ($line['account_id'] ?? ''));
            $debit = round((float) ($line['debit'] ?? 0), 2);
            $credit = round((float) ($line['credit'] ?? 0), 2);

            if ($debit < -0.0001 || $credit < -0.0001) {
                throw new \InvalidArgumentException("Journal line #{$idx} contains a negative debit or credit amount.");
            }
            if ($debit > 0.005 && $credit > 0.005) {
                throw new \InvalidArgumentException("Journal line #{$idx} cannot carry both debit and credit values.");
            }
            if ($debit < 0.005 && $credit < 0.005) {
                continue;
            }
            if ($accountId === '') {
                throw new \InvalidArgumentException("Journal line #{$idx} is missing account_id.");
            }

            $sumDebit += $debit;
            $sumCredit += $credit;

            $normalizedLines[] = [
                'account_id' => $accountId,
                'debit' => $debit,
                'credit' => $credit,
                'party_type' => !empty($line['party_type']) ? (string) $line['party_type'] : null,
                'party_id' => !empty($line['party_id']) ? (string) $line['party_id'] : null,
                'description' => isset($line['description']) ? mb_substr((string) $line['description'], 0, 500) : null,
            ];
        }

        if (empty($normalizedLines)) {
            if ($requireNonEmpty) {
                throw new \InvalidArgumentException('Journal entry must contain at least two balanced non-zero lines.');
            }
            return null;
        }

        if (count($normalizedLines) < 2) {
            throw new \InvalidArgumentException('Double-entry journal requires at least two non-zero lines.');
        }

        $debitStr = number_format($sumDebit, 2, '.', '');
        $creditStr = number_format($sumCredit, 2, '.', '');
        $isBalanced = function_exists('bccomp')
            ? bccomp($debitStr, $creditStr, 2) === 0
            : abs($sumDebit - $sumCredit) < 0.005;

        if (!$isBalanced) {
            throw new \InvalidArgumentException(
                "Unbalanced journal entry rejected: total debits ({$debitStr}) do not equal total credits ({$creditStr})."
            );
        }

        try {
            return DB::transaction(function () use ($storeId, $header, $referenceType, $referenceId, $eventKey, $isManual, $normalizedLines) {
                $this->ensureStoreCoaSeeded($storeId);

                if ($referenceId !== null) {
                    $existing = JournalEntry::where('store_id', $storeId)
                        ->where('reference_type', $referenceType)
                        ->where('reference_id', $referenceId)
                        ->where('event_key', $eventKey)
                        ->first();
                    if ($existing) {
                        return $existing->load('lines');
                    }
                }

                // Enforce tenant isolation across all referenced COA accounts
                $accountIds = array_values(array_unique(array_column($normalizedLines, 'account_id')));
                $validAccountCount = ChartOfAccount::where('store_id', $storeId)
                    ->whereIn('id', $accountIds)
                    ->count();
                if ($validAccountCount !== count($accountIds)) {
                    throw new \InvalidArgumentException('One or more journal accounts do not belong to the target store.');
                }

                $entryDate = !empty($header['entry_date'])
                    ? Carbon::parse($header['entry_date'])->toDateString()
                    : now()->toDateString();

                $entryId = (string) Str::uuid();
                $entryNumber = $this->generateNextEntryNumber($storeId, substr($entryDate, 0, 4));

                $entry = JournalEntry::create([
                    'id' => $entryId,
                    'store_id' => $storeId,
                    'entry_number' => $entryNumber,
                    'entry_date' => $entryDate,
                    'reference_type' => $referenceType,
                    'reference_id' => $referenceId,
                    'event_key' => $eventKey,
                    'memo' => $header['memo'] ?? null,
                    'status' => 'posted',
                    'reversed_entry_id' => $header['reversed_entry_id'] ?? null,
                    'is_manual' => $isManual,
                    'created_by' => $header['created_by'] ?? null,
                    'posted_at' => $header['posted_at'] ?? now(),
                ]);

                $now = now();
                $lineRows = [];
                foreach ($normalizedLines as $line) {
                    $lineRows[] = [
                        'id' => (string) Str::uuid(),
                        'journal_entry_id' => $entry->id,
                        'store_id' => $storeId,
                        'account_id' => $line['account_id'],
                        'debit' => $line['debit'],
                        'credit' => $line['credit'],
                        'party_type' => $line['party_type'],
                        'party_id' => $line['party_id'],
                        'description' => $line['description'],
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }
                JournalLine::insert($lineRows);

                return $entry->load('lines');
            });
        } catch (QueryException $e) {
            if ($referenceId !== null) {
                $existing = JournalEntry::where('store_id', $storeId)
                    ->where('reference_type', $referenceType)
                    ->where('reference_id', $referenceId)
                    ->where('event_key', $eventKey)
                    ->first();
                if ($existing) {
                    return $existing->load('lines');
                }
            }
            throw $e;
        }
    }

    private function generateNextEntryNumber(string $storeId, string $year): string
    {
        $prefix = "JE-{$year}-";
        $lastNumber = JournalEntry::where('store_id', $storeId)
            ->where('entry_number', 'like', $prefix . '%')
            ->lockForUpdate()
            ->orderByDesc('entry_number')
            ->value('entry_number');

        $seq = 1;
        if ($lastNumber && preg_match('/^JE-\d{4}-(\d+)$/', (string) $lastNumber, $m)) {
            $seq = ((int) $m[1]) + 1;
        } else {
            $seq = JournalEntry::where('store_id', $storeId)->lockForUpdate()->count() + 1;
        }

        $candidate = $prefix . str_pad((string) $seq, 5, '0', STR_PAD_LEFT);
        while (JournalEntry::where('store_id', $storeId)->where('entry_number', $candidate)->exists()) {
            $seq++;
            $candidate = $prefix . str_pad((string) $seq, 5, '0', STR_PAD_LEFT);
        }
        return $candidate;
    }

    /**
     * Post a balanced multi-line manual journal entry (e.g., capital injection, drawings, adjustments).
     */
    public function postManualEntry(string $storeId, array $header, array $lines, ?string $userId = null): JournalEntry
    {
        $entry = $this->postJournalEntry($storeId, [
            'entry_date' => $header['entry_date'] ?? now()->toDateString(),
            'reference_type' => $header['reference_type'] ?? 'manual',
            'reference_id' => $header['reference_id'] ?? null,
            'event_key' => 'manual',
            'memo' => $header['memo'] ?? 'Manual Journal Entry',
            'is_manual' => true,
            'created_by' => $userId ?? ($header['created_by'] ?? null),
        ], $lines, true);

        if (!$entry) {
            throw new \InvalidArgumentException('Manual journal entry could not be posted with zero lines.');
        }

        return $entry;
    }

    /**
     * Reverse/void an existing posted journal entry by posting an inverted counter-entry.
     * Never deletes posted ledger lines.
     */
    public function reverseEntry(string $journalEntryId, ?string $userId = null, ?string $reason = null, ?string $eventKey = null): JournalEntry
    {
        if (!self::accountingTablesExist()) {
            throw new \RuntimeException('Accounting tables have not been migrated yet.');
        }

        return DB::transaction(function () use ($journalEntryId, $userId, $reason, $eventKey) {
            $original = JournalEntry::with('lines')
                ->where('id', $journalEntryId)
                ->lockForUpdate()
                ->firstOrFail();

            $existingReversal = JournalEntry::with('lines')
                ->where('store_id', $original->store_id)
                ->where('reversed_entry_id', $original->id)
                ->first();
            if ($existingReversal) {
                return $existingReversal;
            }

            if ($original->lines->isEmpty()) {
                throw new \RuntimeException("Cannot reverse journal entry {$original->entry_number}: no lines found.");
            }

            $reversedLines = [];
            foreach ($original->lines as $line) {
                $reversedLines[] = [
                    'account_id' => $line->account_id,
                    'debit' => (float) $line->credit,
                    'credit' => (float) $line->debit,
                    'party_type' => $line->party_type,
                    'party_id' => $line->party_id,
                    'description' => trim(($line->description ? $line->description . ' ' : '') . '[Reversal]'),
                ];
            }

            $original->update(['status' => 'voided']);

            $reversal = $this->postJournalEntry((string) $original->store_id, [
                'entry_date' => now()->toDateString(),
                'reference_type' => $original->reference_type,
                'reference_id' => $original->id,
                'event_key' => $eventKey ?: ('reversal_' . substr($original->id, 0, 8)),
                'memo' => trim(($reason ?: "Reversal of {$original->entry_number}") . ($original->memo ? " ({$original->memo})" : '')),
                'reversed_entry_id' => $original->id,
                'is_manual' => (bool) $original->is_manual,
                'created_by' => $userId,
            ], $reversedLines, true);

            if (!$reversal) {
                throw new \RuntimeException("Failed to create reversal journal entry for {$original->entry_number}.");
            }

            return $reversal;
        });
    }

    /**
     * Retail POS Sale Revenue / Tax / Cash / Accounts Receivable journal.
     */
    public function postSaleJournal(Sale $sale, ?string $userId = null, ?array $overrideAmounts = null): ?JournalEntry
    {
        $total = round(max(0.0, (float) ($overrideAmounts['total'] ?? $sale->total ?? 0)), 2);
        if ($total < 0.005) {
            return null;
        }

        $storeId = (string) $sale->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $paid = min($total, round(max(0.0, (float) ($overrideAmounts['paid_amount'] ?? $sale->paid_amount ?? 0)), 2));
        $outstanding = round(max(0.0, $total - $paid), 2);
        $tax = min($total, round(max(0.0, (float) ($overrideAmounts['tax'] ?? $sale->tax ?? 0)), 2));
        $netRevenue = round(max(0.0, $total - $tax), 2);

        $lines = [];
        if ($paid >= 0.005) {
            $splits = is_array($sale->payment_splits) ? $sale->payment_splits : [];
            $remainingToAllocate = $paid;
            $allocatedAnySplit = false;

            if (!empty($splits)) {
                foreach ($splits as $sp) {
                    if ($remainingToAllocate < 0.005) {
                        break;
                    }
                    $spAmount = round(max(0.0, (float) ($sp['amount'] ?? 0)), 2);
                    if ($spAmount < 0.005) {
                        continue;
                    }
                    $alloc = round(min($spAmount, $remainingToAllocate), 2);
                    if ($alloc < 0.005) {
                        continue;
                    }
                    $remainingToAllocate = round(max(0.0, $remainingToAllocate - $alloc), 2);
                    $allocatedAnySplit = true;

                    $spAccountId = !empty($sp['payment_account_id']) ? (string) $sp['payment_account_id'] : null;
                    $spMethod = (string) ($sp['method'] ?? $sp['account_name'] ?? 'cash');
                    $spLabel = trim((string) ($sp['account_name'] ?? $spMethod)) ?: 'Payment';
                    $cashAcc = $this->resolveCashOrPaymentCoaAccount($storeId, $spAccountId, $spMethod);

                    $lines[] = [
                        'account_id' => $cashAcc->id,
                        'debit' => $alloc,
                        'credit' => 0,
                        'party_type' => $sale->customer_id ? 'customer' : null,
                        'party_id' => $sale->customer_id ? (string) $sale->customer_id : null,
                        'description' => "POS Receipt {$sale->receipt_no} payment ({$spLabel})",
                    ];
                }
            }

            if (!$allocatedAnySplit || $remainingToAllocate >= 0.005) {
                $fallbackAmount = $allocatedAnySplit ? $remainingToAllocate : $paid;
                $cashAcc = $this->resolveCashOrPaymentCoaAccount(
                    $storeId,
                    $sale->payment_account_id ? (string) $sale->payment_account_id : null,
                    $sale->sale_type ?? 'cash'
                );
                $lines[] = [
                    'account_id' => $cashAcc->id,
                    'debit' => $fallbackAmount,
                    'credit' => 0,
                    'party_type' => $sale->customer_id ? 'customer' : null,
                    'party_id' => $sale->customer_id ? (string) $sale->customer_id : null,
                    'description' => "POS Receipt {$sale->receipt_no} payment",
                ];
            }
        }

        if ($outstanding >= 0.005) {
            $arAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_RECEIVABLE);
            $lines[] = [
                'account_id' => $arAcc->id,
                'debit' => $outstanding,
                'credit' => 0,
                'party_type' => $sale->customer_id ? 'customer' : null,
                'party_id' => $sale->customer_id ? (string) $sale->customer_id : null,
                'description' => "POS Receipt {$sale->receipt_no} credit receivable",
            ];
        }

        if ($netRevenue >= 0.005) {
            $revAcc = $this->getCoaAccountByCode($storeId, self::CODE_PRIMARY_REVENUE);
            $lines[] = [
                'account_id' => $revAcc->id,
                'debit' => 0,
                'credit' => $netRevenue,
                'party_type' => $sale->customer_id ? 'customer' : null,
                'party_id' => $sale->customer_id ? (string) $sale->customer_id : null,
                'description' => "Sales revenue {$sale->receipt_no}",
            ];
        }

        if ($tax >= 0.005) {
            $taxAcc = $this->getCoaAccountByCode($storeId, self::CODE_TAX_PAYABLE);
            $lines[] = [
                'account_id' => $taxAcc->id,
                'debit' => 0,
                'credit' => $tax,
                'description' => "Sales tax collected on {$sale->receipt_no}",
            ];
        }

        return $this->postJournalEntry($storeId, [
            'entry_date' => $sale->sold_at ?? $sale->created_at ?? now(),
            'reference_type' => 'sale',
            'reference_id' => (string) $sale->id,
            'event_key' => 'sale_created',
            'memo' => "POS Sale {$sale->receipt_no}",
            'created_by' => $userId ?? ($sale->staff_user_id ? (string) $sale->staff_user_id : null),
        ], $lines);
    }

    /**
     * Retail POS COGS & Inventory deduction strictly for physical stock items (skips non-stock services).
     */
    public function postSaleCogsJournal(string $saleId, ?string $userId = null, ?float $overrideTotalCogs = null): ?JournalEntry
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $sale = DB::table('sales')->where('id', $saleId)->first();
        if (!$sale) {
            return null;
        }

        if ($overrideTotalCogs !== null) {
            $totalCogs = round(max(0.0, $overrideTotalCogs), 2);
        } else {
            $rows = DB::table('sale_items as si')
                ->leftJoin('items as it', 'it.id', '=', 'si.item_id')
                ->where('si.sale_id', $saleId)
                ->get(['si.quantity', 'si.cost_price as si_cost', 'it.type as item_type', 'it.cost_price as item_cost']);

            $totalCogs = 0.0;
            foreach ($rows as $row) {
                if (($row->item_type ?? 'product') === 'service') {
                    continue;
                }
                $unitCost = (float) ($row->si_cost ?? $row->item_cost ?? 0);
                $qty = max(0.0, (float) ($row->quantity ?? 0));
                $totalCogs += round($unitCost * $qty, 2);
            }
            $totalCogs = round($totalCogs, 2);
        }

        if ($totalCogs < 0.005) {
            return null;
        }

        $storeId = (string) $sale->store_id;
        $cogsAcc = $this->getCoaAccountByCode($storeId, self::CODE_COGS);
        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);

        return $this->postJournalEntry($storeId, [
            'entry_date' => $sale->sold_at ?? $sale->created_at ?? now(),
            'reference_type' => 'sale',
            'reference_id' => (string) $sale->id,
            'event_key' => 'sale_cogs',
            'memo' => "COGS for POS Sale {$sale->receipt_no}",
            'created_by' => $userId ?? ($sale->staff_user_id ? (string) $sale->staff_user_id : null),
        ], [
            [
                'account_id' => $cogsAcc->id,
                'debit' => $totalCogs,
                'credit' => 0,
                'description' => "Cost of goods sold ({$sale->receipt_no})",
            ],
            [
                'account_id' => $invAcc->id,
                'debit' => 0,
                'credit' => $totalCogs,
                'description' => "Inventory deduction ({$sale->receipt_no})",
            ],
        ]);
    }

    /**
     * Pharmacy Dispensary Sale Revenue / Cash / Accounts Receivable journal.
     */
    public function postPharmacySaleJournal(PharmacySale $sale, ?string $userId = null, ?array $overrideAmounts = null): ?JournalEntry
    {
        $total = round(max(0.0, (float) ($overrideAmounts['total'] ?? $sale->net_amount ?? $sale->total_amount ?? 0)), 2);
        if ($total < 0.005) {
            return null;
        }

        $storeId = (string) $sale->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $paid = min($total, round(max(0.0, (float) ($overrideAmounts['paid_amount'] ?? $sale->paid_amount ?? 0)), 2));
        $outstanding = round(max(0.0, $total - $paid), 2);

        $lines = [];
        if ($paid >= 0.005) {
            $cashAcc = $this->resolveCashOrPaymentCoaAccount(
                $storeId,
                $sale->payment_account_id ? (string) $sale->payment_account_id : null,
                $sale->payment_method ?? 'cash'
            );
            $lines[] = [
                'account_id' => $cashAcc->id,
                'debit' => $paid,
                'credit' => 0,
                'party_type' => $sale->patient_id ? 'patient' : null,
                'party_id' => $sale->patient_id ? (string) $sale->patient_id : null,
                'description' => "Pharmacy Invoice {$sale->invoice_number} payment",
            ];
        }

        if ($outstanding >= 0.005) {
            $arAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_RECEIVABLE);
            $lines[] = [
                'account_id' => $arAcc->id,
                'debit' => $outstanding,
                'credit' => 0,
                'party_type' => $sale->patient_id ? 'patient' : null,
                'party_id' => $sale->patient_id ? (string) $sale->patient_id : null,
                'description' => "Pharmacy Invoice {$sale->invoice_number} receivable",
            ];
        }

        $revAcc = $this->getCoaAccountByCode($storeId, self::CODE_PRIMARY_REVENUE);
        $lines[] = [
            'account_id' => $revAcc->id,
            'debit' => 0,
            'credit' => $total,
            'party_type' => $sale->patient_id ? 'patient' : null,
            'party_id' => $sale->patient_id ? (string) $sale->patient_id : null,
            'description' => "Dispensary revenue {$sale->invoice_number}",
        ];

        return $this->postJournalEntry($storeId, [
            'entry_date' => $sale->created_at ?? now(),
            'reference_type' => 'pharmacy_sale',
            'reference_id' => (string) $sale->id,
            'event_key' => 'pharmacy_sale_created',
            'memo' => "Pharmacy Dispensary Sale {$sale->invoice_number}",
            'created_by' => $userId,
        ], $lines);
    }

    /**
     * Pharmacy FEFO batch COGS & Inventory deduction journal.
     */
    public function postPharmacySaleCogsJournal(string $pharmacySaleId, ?string $userId = null): ?JournalEntry
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $sale = DB::table('pharmacy_sales')->where('id', $pharmacySaleId)->first();
        if (!$sale) {
            return null;
        }

        $rows = DB::table('pharmacy_sale_items as psi')
            ->leftJoin('pharmacy_batches as pb', 'pb.id', '=', 'psi.batch_id')
            ->where('psi.pharmacy_sale_id', $pharmacySaleId)
            ->get(['psi.quantity', 'psi.base_quantity_deducted', 'psi.medicine_id', 'pb.cost_per_base_unit']);

        $totalCogs = 0.0;
        foreach ($rows as $row) {
            $baseQty = max(0.0, (float) ($row->base_quantity_deducted ?? $row->quantity ?? 0));
            $costPerBase = (float) ($row->cost_per_base_unit ?? 0);
            if ($costPerBase <= 0 && !empty($row->medicine_id)) {
                $unit = DB::table('pharmacy_units')
                    ->where('medicine_id', $row->medicine_id)
                    ->where('is_base_unit', true)
                    ->first(['cost_price']);
                $costPerBase = (float) ($unit->cost_price ?? 0);
            }
            $totalCogs += round($baseQty * $costPerBase, 2);
        }
        $totalCogs = round($totalCogs, 2);

        if ($totalCogs < 0.005) {
            return null;
        }

        $storeId = (string) $sale->store_id;
        $cogsAcc = $this->getCoaAccountByCode($storeId, self::CODE_COGS);
        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);

        return $this->postJournalEntry($storeId, [
            'entry_date' => $sale->created_at ?? now(),
            'reference_type' => 'pharmacy_sale',
            'reference_id' => (string) $sale->id,
            'event_key' => 'pharmacy_sale_cogs',
            'memo' => "COGS for Pharmacy Sale {$sale->invoice_number}",
            'created_by' => $userId,
        ], [
            [
                'account_id' => $cogsAcc->id,
                'debit' => $totalCogs,
                'credit' => 0,
                'description' => "Cost of dispensed medicines ({$sale->invoice_number})",
            ],
            [
                'account_id' => $invAcc->id,
                'debit' => 0,
                'credit' => $totalCogs,
                'description' => "Medical inventory deduction ({$sale->invoice_number})",
            ],
        ]);
    }

    /**
     * Dental Treatment & Clinical Procedure invoice journal (+ COGS for any physical supply items).
     */
    public function postTreatmentJournal(Treatment $treatment, ?string $userId = null, ?array $overrideAmounts = null): ?JournalEntry
    {
        $total = round(max(0.0, (float) ($overrideAmounts['total'] ?? $treatment->total_amount ?? 0)), 2);
        if ($total < 0.005) {
            return null;
        }

        $storeId = (string) $treatment->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $paid = min($total, round(max(0.0, (float) ($overrideAmounts['paid_amount'] ?? $treatment->paid_amount ?? 0)), 2));
        $balance = round(max(0.0, $total - $paid), 2);

        $lines = [];
        if ($paid >= 0.005) {
            $cashAcc = $this->resolveCashOrPaymentCoaAccount(
                $storeId,
                $treatment->payment_account_id ? (string) $treatment->payment_account_id : null,
                $treatment->payment_method ?? 'cash'
            );
            $lines[] = [
                'account_id' => $cashAcc->id,
                'debit' => $paid,
                'credit' => 0,
                'party_type' => $treatment->patient_id ? 'patient' : null,
                'party_id' => $treatment->patient_id ? (string) $treatment->patient_id : null,
                'description' => "Dental Invoice {$treatment->invoice_no} payment",
            ];
        }

        if ($balance >= 0.005) {
            $arAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_RECEIVABLE);
            $lines[] = [
                'account_id' => $arAcc->id,
                'debit' => $balance,
                'credit' => 0,
                'party_type' => $treatment->patient_id ? 'patient' : null,
                'party_id' => $treatment->patient_id ? (string) $treatment->patient_id : null,
                'description' => "Dental Invoice {$treatment->invoice_no} receivable",
            ];
        }

        // Split net revenue between Clinical/Service Revenue (4000) and Dental Supplies Sales (4010)
        $itemsDetail = is_array($treatment->items_detail) ? $treatment->items_detail : [];
        $serviceGross = 0.0;
        $productGross = 0.0;
        foreach ($itemsDetail as $item) {
            $lineTot = max(0.0, (float) ($item['total'] ?? ((float) ($item['unit_price'] ?? 0) * (float) ($item['quantity'] ?? 1))));
            if (($item['type'] ?? 'service') === 'product') {
                $productGross += $lineTot;
            } else {
                $serviceGross += $lineTot;
            }
        }

        $grossSum = $serviceGross + $productGross;
        $clinicalRev = $total;
        $suppliesRev = 0.0;
        if ($grossSum > 0.005 && $productGross > 0.005) {
            $suppliesRev = min($total, round($total * ($productGross / $grossSum), 2));
            $clinicalRev = round($total - $suppliesRev, 2);
        }

        if ($clinicalRev >= 0.005) {
            $clinAcc = $this->getCoaAccountByCode($storeId, self::CODE_PRIMARY_REVENUE);
            $lines[] = [
                'account_id' => $clinAcc->id,
                'debit' => 0,
                'credit' => $clinicalRev,
                'party_type' => $treatment->patient_id ? 'patient' : null,
                'party_id' => $treatment->patient_id ? (string) $treatment->patient_id : null,
                'description' => "Dental clinical revenue {$treatment->invoice_no}",
            ];
        }

        if ($suppliesRev >= 0.005) {
            $supAcc = $this->getCoaAccountByCode($storeId, self::CODE_SECONDARY_REVENUE);
            $lines[] = [
                'account_id' => $supAcc->id,
                'debit' => 0,
                'credit' => $suppliesRev,
                'party_type' => $treatment->patient_id ? 'patient' : null,
                'party_id' => $treatment->patient_id ? (string) $treatment->patient_id : null,
                'description' => "Dental supplies revenue {$treatment->invoice_no}",
            ];
        }

        $entry = $this->postJournalEntry($storeId, [
            'entry_date' => $treatment->performed_at ?? $treatment->created_at ?? now(),
            'reference_type' => 'treatment',
            'reference_id' => (string) $treatment->id,
            'event_key' => 'treatment_created',
            'memo' => "Dental Treatment {$treatment->invoice_no}",
            'created_by' => $userId ?? ($treatment->created_by ? (string) $treatment->created_by : null),
        ], $lines);

        $this->postTreatmentCogsJournal($treatment, $userId);

        return $entry;
    }

    public function postTreatmentCogsJournal(Treatment $treatment, ?string $userId = null): ?JournalEntry
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $itemsDetail = is_array($treatment->items_detail) ? $treatment->items_detail : [];
        if (empty($itemsDetail)) {
            return null;
        }

        $totalCost = 0.0;
        foreach ($itemsDetail as $line) {
            if (($line['type'] ?? 'service') !== 'product' || empty($line['item_id'])) {
                continue;
            }
            $qty = max(0.0, (float) ($line['quantity'] ?? 1));
            $unitCost = (float) ($line['cost_price'] ?? 0);
            if ($unitCost <= 0 && Schema::hasTable('dental_items')) {
                $unitCost = (float) (DB::table('dental_items')->where('id', $line['item_id'])->value('cost_price') ?? 0);
            }
            if ($unitCost <= 0 && Schema::hasTable('items')) {
                $unitCost = (float) (DB::table('items')->where('id', $line['item_id'])->value('cost_price') ?? 0);
            }
            $totalCost += round($unitCost * $qty, 2);
        }
        $totalCost = round($totalCost, 2);

        if ($totalCost < 0.005) {
            return null;
        }

        $storeId = (string) $treatment->store_id;
        $cogsAcc = $this->getCoaAccountByCode($storeId, self::CODE_COGS);
        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);

        return $this->postJournalEntry($storeId, [
            'entry_date' => $treatment->performed_at ?? $treatment->created_at ?? now(),
            'reference_type' => 'treatment',
            'reference_id' => (string) $treatment->id,
            'event_key' => 'treatment_cogs',
            'memo' => "COGS for Dental Supplies ({$treatment->invoice_no})",
            'created_by' => $userId ?? ($treatment->created_by ? (string) $treatment->created_by : null),
        ], [
            [
                'account_id' => $cogsAcc->id,
                'debit' => $totalCost,
                'credit' => 0,
                'description' => "Dental supplies cost ({$treatment->invoice_no})",
            ],
            [
                'account_id' => $invAcc->id,
                'debit' => 0,
                'credit' => $totalCost,
                'description' => "Dental supplies inventory deduction ({$treatment->invoice_no})",
            ],
        ]);
    }

    /**
     * Sales Return journal (revenue/tax reversal + AR reduction / Cash refund + COGS/Inventory restoration).
     */
    public function postReturnJournal(string $returnId, string $saleId, array $payload, ?string $userId = null): array
    {
        if (!self::accountingTablesExist()) {
            return [];
        }

        $storeId = (string) $payload['store_id'];
        $this->ensureStoreCoaSeeded($storeId);

        $creditReduction = round(max(0.0, (float) ($payload['credit_reduction'] ?? 0)), 2);
        $cashRefund = round(max(0.0, (float) ($payload['cash_refund'] ?? 0)), 2);
        $totalGross = round($creditReduction + $cashRefund, 2);
        $taxReduction = min($totalGross, round(max(0.0, (float) ($payload['tax_reduction'] ?? 0)), 2));
        $netRevReturn = round(max(0.0, $totalGross - $taxReduction), 2);
        $customerId = !empty($payload['customer_id']) ? (string) $payload['customer_id'] : null;
        $receiptNo = (string) ($payload['receipt_no'] ?? $saleId);

        $entries = [];

        if ($totalGross >= 0.005) {
            $lines = [];
            if ($netRevReturn >= 0.005) {
                $retAcc = $this->getCoaAccountByCode($storeId, self::CODE_SALES_RETURNS);
                $lines[] = [
                    'account_id' => $retAcc->id,
                    'debit' => $netRevReturn,
                    'credit' => 0,
                    'party_type' => $customerId ? 'customer' : null,
                    'party_id' => $customerId,
                    'description' => "Sales return on {$receiptNo}",
                ];
            }
            if ($taxReduction >= 0.005) {
                $taxAcc = $this->getCoaAccountByCode($storeId, self::CODE_TAX_PAYABLE);
                $lines[] = [
                    'account_id' => $taxAcc->id,
                    'debit' => $taxReduction,
                    'credit' => 0,
                    'description' => "Tax adjustment on return for {$receiptNo}",
                ];
            }
            if ($creditReduction >= 0.005) {
                $arAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_RECEIVABLE);
                $lines[] = [
                    'account_id' => $arAcc->id,
                    'debit' => 0,
                    'credit' => $creditReduction,
                    'party_type' => $customerId ? 'customer' : null,
                    'party_id' => $customerId,
                    'description' => "AR reduced by return on {$receiptNo}",
                ];
            }
            if ($cashRefund >= 0.005) {
                $refundAcc = $this->resolveCashOrPaymentCoaAccount(
                    $storeId,
                    !empty($payload['refund_account_id']) ? (string) $payload['refund_account_id'] : null,
                    $payload['refund_method'] ?? 'cash'
                );
                $lines[] = [
                    'account_id' => $refundAcc->id,
                    'debit' => 0,
                    'credit' => $cashRefund,
                    'party_type' => $customerId ? 'customer' : null,
                    'party_id' => $customerId,
                    'description' => "Cash refund on return for {$receiptNo}",
                ];
            }

            $mainEntry = $this->postJournalEntry($storeId, [
                'entry_date' => $payload['entry_date'] ?? now()->toDateString(),
                'reference_type' => 'return',
                'reference_id' => $returnId,
                'event_key' => 'return_posted',
                'memo' => "Sales Return for {$receiptNo}",
                'created_by' => $userId,
            ], $lines);

            if ($mainEntry) {
                $entries[] = $mainEntry;
            }
        }

        $cogsReversal = round(max(0.0, (float) ($payload['cogs_reversal'] ?? 0)), 2);
        if ($cogsReversal >= 0.005) {
            $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);
            $cogsAcc = $this->getCoaAccountByCode($storeId, self::CODE_COGS);

            $cogsEntry = $this->postJournalEntry($storeId, [
                'entry_date' => $payload['entry_date'] ?? now()->toDateString(),
                'reference_type' => 'return',
                'reference_id' => $returnId,
                'event_key' => 'return_cogs',
                'memo' => "Inventory restored from Return on {$receiptNo}",
                'created_by' => $userId,
            ], [
                [
                    'account_id' => $invAcc->id,
                    'debit' => $cogsReversal,
                    'credit' => 0,
                    'description' => "Returned inventory restored ({$receiptNo})",
                ],
                [
                    'account_id' => $cogsAcc->id,
                    'debit' => 0,
                    'credit' => $cogsReversal,
                    'description' => "COGS reversed on return ({$receiptNo})",
                ],
            ]);

            if ($cogsEntry) {
                $entries[] = $cogsEntry;
            }
        }

        return $entries;
    }

    /**
     * Inventory Purchase journal (Dr Inventory / Cr Cash + Accounts Payable).
     */
    public function postPurchaseJournal(Purchase $purchase, ?string $userId = null, ?array $overrideAmounts = null): ?JournalEntry
    {
        $total = round(max(0.0, (float) ($overrideAmounts['total_amount'] ?? $purchase->total_amount ?? 0)), 2);
        if ($total < 0.005) {
            return null;
        }

        $storeId = (string) $purchase->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $paid = min($total, round(max(0.0, (float) ($overrideAmounts['paid_amount'] ?? $purchase->paid_amount ?? 0)), 2));
        $payable = round(max(0.0, $total - $paid), 2);
        $supplierId = $purchase->supplier_id ? (string) $purchase->supplier_id : null;

        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);
        $lines = [
            [
                'account_id' => $invAcc->id,
                'debit' => $total,
                'credit' => 0,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => "Inventory purchased ({$purchase->reference_no})",
            ],
        ];

        if ($paid >= 0.005) {
            $cashAcc = $this->resolveCashOrPaymentCoaAccount(
                $storeId,
                $purchase->payment_account_id ? (string) $purchase->payment_account_id : null,
                'cash'
            );
            $lines[] = [
                'account_id' => $cashAcc->id,
                'debit' => 0,
                'credit' => $paid,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => "Upfront payment for {$purchase->reference_no}",
            ];
        }

        if ($payable >= 0.005) {
            $apAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_PAYABLE);
            $lines[] = [
                'account_id' => $apAcc->id,
                'debit' => 0,
                'credit' => $payable,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => "Supplier payable for {$purchase->reference_no}",
            ];
        }

        return $this->postJournalEntry($storeId, [
            'entry_date' => $purchase->date ?? $purchase->created_at ?? now(),
            'reference_type' => 'purchase',
            'reference_id' => (string) $purchase->id,
            'event_key' => 'purchase_created',
            'memo' => "Purchase {$purchase->reference_no}",
            'created_by' => $userId ?? ($purchase->user_id ? (string) $purchase->user_id : null),
        ], $lines);
    }

    /**
     * Manual Supplier Credit Record journal (Dr Operating Expenses (General) / Cr Accounts Payable).
     */
    public function postSupplierCreditJournal(Purchase $purchase, ?string $userId = null): ?JournalEntry
    {
        $amount = round(max(0.0, (float) ($purchase->total_amount ?? 0)), 2);
        if ($amount < 0.005) {
            return null;
        }

        $storeId = (string) $purchase->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $supplierId = $purchase->supplier_id ? (string) $purchase->supplier_id : null;
        $opexAcc = $this->getCoaAccountByCode($storeId, self::CODE_OPEX_GENERAL);
        $apAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_PAYABLE);

        return $this->postJournalEntry($storeId, [
            'entry_date' => $purchase->date ?? $purchase->created_at ?? now(),
            'reference_type' => 'purchase',
            'reference_id' => (string) $purchase->id,
            'event_key' => 'supplier_credit_created',
            'memo' => $purchase->notes ?: "Supplier Credit {$purchase->reference_no}",
            'created_by' => $userId ?? ($purchase->user_id ? (string) $purchase->user_id : null),
        ], [
            [
                'account_id' => $opexAcc->id,
                'debit' => $amount,
                'credit' => 0,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => $purchase->notes ?: "Manual supplier credit ({$purchase->reference_no})",
            ],
            [
                'account_id' => $apAcc->id,
                'debit' => 0,
                'credit' => $amount,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => "Supplier payable ({$purchase->reference_no})",
            ],
        ]);
    }

    /**
     * Purchase Return journal (Dr Accounts Payable &/or Cash Refund / Cr Inventory).
     */
    public function postPurchaseReturnJournal(
        Purchase $purchase,
        float $returnValue,
        float $cashRefunded,
        string $eventKey,
        ?string $reason = null,
        ?string $userId = null,
        ?string $entryDate = null
    ): ?JournalEntry {
        $returnValue = round(max(0.0, $returnValue), 2);
        if ($returnValue < 0.005) {
            return null;
        }

        $storeId = (string) $purchase->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $cashRefund = min($returnValue, round(max(0.0, $cashRefunded), 2));
        $apReduction = round(max(0.0, $returnValue - $cashRefund), 2);
        $supplierId = $purchase->supplier_id ? (string) $purchase->supplier_id : null;

        $lines = [];
        if ($cashRefund >= 0.005) {
            $cashAcc = $this->resolveCashOrPaymentCoaAccount(
                $storeId,
                $purchase->payment_account_id ? (string) $purchase->payment_account_id : null,
                'cash'
            );
            $lines[] = [
                'account_id' => $cashAcc->id,
                'debit' => $cashRefund,
                'credit' => 0,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => "Cash refund for Purchase Return {$purchase->reference_no}",
            ];
        }

        if ($apReduction >= 0.005) {
            $apAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_PAYABLE);
            $lines[] = [
                'account_id' => $apAcc->id,
                'debit' => $apReduction,
                'credit' => 0,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => "Supplier payable reduced by return on {$purchase->reference_no}",
            ];
        }

        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);
        $lines[] = [
            'account_id' => $invAcc->id,
            'debit' => 0,
            'credit' => $returnValue,
            'party_type' => $supplierId ? 'supplier' : null,
            'party_id' => $supplierId,
            'description' => "Inventory returned to supplier ({$purchase->reference_no})",
        ];

        return $this->postJournalEntry($storeId, [
            'entry_date' => $entryDate ?: now()->toDateString(),
            'reference_type' => 'purchase_return',
            'reference_id' => (string) $purchase->id,
            'event_key' => $eventKey,
            'memo' => trim("Purchase Return {$purchase->reference_no}" . ($reason ? ": {$reason}" : '')),
            'created_by' => $userId,
        ], $lines);
    }

    /**
     * Post reversal journal entry when a purchase is deleted (preserves GL audit trail).
     */
    public function postPurchaseDeleteReversalJournal(Purchase $purchase, ?string $userId = null): ?JournalEntry
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $original = JournalEntry::where('store_id', $purchase->store_id)
            ->where('reference_type', 'purchase')
            ->where('reference_id', $purchase->id)
            ->where('event_key', 'purchase_created')
            ->first();

        if (!$original) {
            return null;
        }

        return $this->reverseEntry(
            (string) $original->id,
            $userId,
            "Purchase {$purchase->reference_no} deleted and reversed"
        );
    }

    /**
     * Supplier Debt Settlement journal (Dr Accounts Payable / Cr Cash/Payment Account).
     */
    public function postSupplierSettlementJournal(
        string $storeId,
        ?string $supplierId,
        float $amount,
        ?string $paymentAccountId,
        string $referenceId,
        ?string $note = null,
        ?string $userId = null,
        ?string $entryDate = null
    ): ?JournalEntry {
        $amount = round(max(0.0, $amount), 2);
        if ($amount < 0.005) {
            return null;
        }

        $this->ensureStoreCoaSeeded($storeId);
        $apAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_PAYABLE);
        $cashAcc = $this->resolveCashOrPaymentCoaAccount($storeId, $paymentAccountId, 'cash');

        return $this->postJournalEntry($storeId, [
            'entry_date' => $entryDate ?: now()->toDateString(),
            'reference_type' => 'supplier_payment',
            'reference_id' => $referenceId,
            'event_key' => 'supplier_payment_posted',
            'memo' => $note ?: 'Supplier Debt Settlement',
            'created_by' => $userId,
        ], [
            [
                'account_id' => $apAcc->id,
                'debit' => $amount,
                'credit' => 0,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => $note ?: 'Supplier payable settled',
            ],
            [
                'account_id' => $cashAcc->id,
                'debit' => 0,
                'credit' => $amount,
                'party_type' => $supplierId ? 'supplier' : null,
                'party_id' => $supplierId,
                'description' => $note ?: 'Cash paid to supplier',
            ],
        ]);
    }

    /**
     * Payment subledger entry journal: handles customer credit collections and subsequent
     * dental balance collections cleanly without duplicating initial checkout journals.
     */
    public function postPaymentJournal(Payment $payment, ?string $userId = null): ?JournalEntry
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $amount = round(max(0.0, (float) ($payment->amount ?? 0)), 2);
        if ($amount < 0.005 || ($payment->direction ?? 'in') !== 'in') {
            return null;
        }

        $type = strtolower(trim((string) ($payment->payment_type ?? '')));
        $storeId = (string) $payment->store_id;

        if ($type === 'debt_collection') {
            $cashAcc = $this->resolveCashOrPaymentCoaAccount(
                $storeId,
                $payment->payment_account_id ? (string) $payment->payment_account_id : null,
                $payment->method ?? 'cash'
            );
            $arAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_RECEIVABLE);

            return $this->postJournalEntry($storeId, [
                'entry_date' => $payment->created_at ?? now(),
                'reference_type' => 'payment',
                'reference_id' => (string) $payment->id,
                'event_key' => 'debt_collection',
                'memo' => "Customer Credit Collection" . ($payment->reference ? " ({$payment->reference})" : ''),
                'created_by' => $userId ?? ($payment->created_by ? (string) $payment->created_by : null),
            ], [
                [
                    'account_id' => $cashAcc->id,
                    'debit' => $amount,
                    'credit' => 0,
                    'party_type' => $payment->customer_id ? 'customer' : null,
                    'party_id' => $payment->customer_id ? (string) $payment->customer_id : null,
                    'description' => "Debt payment received" . ($payment->reference ? " ({$payment->reference})" : ''),
                ],
                [
                    'account_id' => $arAcc->id,
                    'debit' => 0,
                    'credit' => $amount,
                    'party_type' => $payment->customer_id ? 'customer' : null,
                    'party_id' => $payment->customer_id ? (string) $payment->customer_id : null,
                    'description' => "Accounts receivable settled" . ($payment->reference ? " ({$payment->reference})" : ''),
                ],
            ]);
        }

        if ($type === 'dental_invoice' && !empty($payment->reference)) {
            $treatment = Treatment::where('store_id', $storeId)
                ->where('invoice_no', $payment->reference)
                ->first();
            if (!$treatment) {
                return null;
            }

            // Skip only the initial checkout payment already accounted for inside treatment_created
            $initialEntry = JournalEntry::where('store_id', $storeId)
                ->where('reference_type', 'treatment')
                ->where('reference_id', $treatment->id)
                ->where('event_key', 'treatment_created')
                ->first();

            if ($initialEntry) {
                $cashAndBankIds = ChartOfAccount::where('store_id', $storeId)
                    ->where('category', 'asset')
                    ->whereIn('sub_type', ['cash', 'mobile_money', 'bank', 'card_clearing'])
                    ->pluck('id');
                $initialPaidInJournal = (float) JournalLine::where('journal_entry_id', $initialEntry->id)
                    ->whereIn('account_id', $cashAndBankIds)
                    ->sum('debit');

                $priorDentalPaymentsCount = Payment::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->where('payment_type', 'dental_invoice')
                    ->where('reference', $payment->reference)
                    ->where('id', '!=', $payment->id)
                    ->count();

                if ($priorDentalPaymentsCount === 0 && $initialPaidInJournal >= ($amount - 0.01)) {
                    return null;
                }
            }

            $cashAcc = $this->resolveCashOrPaymentCoaAccount(
                $storeId,
                $payment->payment_account_id ? (string) $payment->payment_account_id : null,
                $payment->method ?? 'cash'
            );
            $arAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_RECEIVABLE);

            return $this->postJournalEntry($storeId, [
                'entry_date' => $payment->created_at ?? now(),
                'reference_type' => 'payment',
                'reference_id' => (string) $payment->id,
                'event_key' => 'dental_balance_collection',
                'memo' => "Dental Balance Collection ({$payment->reference})",
                'created_by' => $userId ?? ($payment->created_by ? (string) $payment->created_by : null),
            ], [
                [
                    'account_id' => $cashAcc->id,
                    'debit' => $amount,
                    'credit' => 0,
                    'party_type' => $treatment->patient_id ? 'patient' : null,
                    'party_id' => $treatment->patient_id ? (string) $treatment->patient_id : null,
                    'description' => "Patient balance received ({$payment->reference})",
                ],
                [
                    'account_id' => $arAcc->id,
                    'debit' => 0,
                    'credit' => $amount,
                    'party_type' => $treatment->patient_id ? 'patient' : null,
                    'party_id' => $treatment->patient_id ? (string) $treatment->patient_id : null,
                    'description' => "Patient receivable reduced ({$payment->reference})",
                ],
            ]);
        }

        return null;
    }

    /**
     * Operating Expense journal (excludes Purchase/Supplier Payment settlement records).
     */
    public function postExpenseJournal(Expense $expense, ?string $userId = null): ?JournalEntry
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $expenseType = strtolower(trim((string) ($expense->expense_type ?? '')));
        if (in_array($expenseType, ['purchase', 'supplier payment'], true)) {
            return null;
        }

        $amount = round(max(0.0, (float) ($expense->amount ?? 0)), 2);
        if ($amount < 0.005) {
            return null;
        }

        $storeId = (string) $expense->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $expAcc = $this->resolveExpenseCoaAccount($storeId, $expense->expense_type);
        $cashAcc = $this->resolveCashOrPaymentCoaAccount(
            $storeId,
            $expense->payment_account_id ? (string) $expense->payment_account_id : null,
            $expense->payment_method ?? 'cash'
        );

        return $this->postJournalEntry($storeId, [
            'entry_date' => $expense->created_at ?? now(),
            'reference_type' => 'expense',
            'reference_id' => (string) $expense->id,
            'event_key' => 'expense_posted',
            'memo' => trim($expense->expense_type . ($expense->note ? " - {$expense->note}" : '')),
            'created_by' => $userId ?? ($expense->created_by ? (string) $expense->created_by : null),
        ], [
            [
                'account_id' => $expAcc->id,
                'debit' => $amount,
                'credit' => 0,
                'party_type' => $expense->employee_user_id ? 'employee' : null,
                'party_id' => $expense->employee_user_id ? (string) $expense->employee_user_id : null,
                'description' => $expense->expense_type . ($expense->note ? " - {$expense->note}" : ''),
            ],
            [
                'account_id' => $cashAcc->id,
                'debit' => 0,
                'credit' => $amount,
                'description' => "Paid {$expense->expense_type}",
            ],
        ]);
    }

    /**
     * Balanced reversal/refund journal entry for full or cross-account partial operating expense refunds.
     */
    public function postExpenseReversalJournal(
        Expense $expense,
        float $refundAmount,
        ?string $refundAccountId = null,
        ?string $reason = null,
        ?string $userId = null
    ): ?JournalEntry {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $expenseType = strtolower(trim((string) ($expense->expense_type ?? '')));
        if (in_array($expenseType, ['purchase', 'supplier payment'], true)) {
            return null;
        }

        $amount = round(max(0.0, $refundAmount), 2);
        if ($amount < 0.005) {
            return null;
        }

        $storeId = (string) $expense->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $expAcc = $this->resolveExpenseCoaAccount($storeId, $expense->expense_type);
        $targetAccountId = $refundAccountId ?: ($expense->payment_account_id ? (string) $expense->payment_account_id : null);
        $cashAcc = $this->resolveCashOrPaymentCoaAccount($storeId, $targetAccountId, $expense->payment_method ?? 'cash');

        return $this->postJournalEntry($storeId, [
            'entry_date' => $expense->refunded_at ?? now(),
            'reference_type' => 'expense',
            'reference_id' => (string) $expense->id,
            'event_key' => 'expense_refund',
            'memo' => trim("Expense Refund: {$expense->expense_type}" . ($reason ? " ({$reason})" : '')),
            'created_by' => $userId ?? ($expense->refunded_by ? (string) $expense->refunded_by : null),
        ], [
            [
                'account_id' => $cashAcc->id,
                'debit' => $amount,
                'credit' => 0,
                'description' => "Refund credited for {$expense->expense_type}",
            ],
            [
                'account_id' => $expAcc->id,
                'debit' => 0,
                'credit' => $amount,
                'description' => "Reversal of {$expense->expense_type}" . ($reason ? " ({$reason})" : ''),
            ],
        ]);
    }

    /**
     * Internal Payment Account Transfer journal (Dr Destination Asset / Cr Source Asset).
     */
    public function postTransferJournal(AccountTransfer $transfer, ?string $userId = null): ?JournalEntry
    {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $amount = round(max(0.0, (float) ($transfer->amount ?? 0)), 2);
        if ($amount < 0.005) {
            return null;
        }

        $storeId = (string) $transfer->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $toAcc = $this->resolveCashOrPaymentCoaAccount($storeId, (string) $transfer->to_account_id, 'bank');
        $fromAcc = $this->resolveCashOrPaymentCoaAccount($storeId, (string) $transfer->from_account_id, 'cash');

        return $this->postJournalEntry($storeId, [
            'entry_date' => $transfer->created_at ?? now(),
            'reference_type' => 'transfer',
            'reference_id' => (string) $transfer->id,
            'event_key' => 'transfer_posted',
            'memo' => trim("Account Transfer {$transfer->reference}" . ($transfer->notes ? " - {$transfer->notes}" : '')),
            'created_by' => $userId ?? ($transfer->employee_user_id ? (string) $transfer->employee_user_id : null),
        ], [
            [
                'account_id' => $toAcc->id,
                'debit' => $amount,
                'credit' => 0,
                'description' => "Transfer In ({$transfer->reference})",
            ],
            [
                'account_id' => $fromAcc->id,
                'debit' => 0,
                'credit' => $amount,
                'description' => "Transfer Out ({$transfer->reference})",
            ],
        ]);
    }

    /**
     * Compute physical stock valuation (matching Stock Report) and compare with 1200 Inventory GL balance.
     */
    public function getInventoryReconciliationSummary(Store $store): array
    {
        $storeId = (string) $store->id;
        $this->ensureStoreCoaSeeded($storeId);

        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);

        $agg = DB::table('journal_lines')
            ->where('store_id', $storeId)
            ->where('account_id', $invAcc->id)
            ->selectRaw('COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit')
            ->first();

        $glBalance = round((float) ($agg->total_debit ?? 0) - (float) ($agg->total_credit ?? 0), 2);

        $physicalValuation = 0.0;
        $activeProductsCount = 0;
        $bType = (string) ($store->business_type ?? 'standard_retail');

        // 1. Retail / General Items (exact match with StockReportPage: type = 'product' && is_active)
        if (Schema::hasTable('items')) {
            $items = DB::table('items')
                ->where('store_id', $storeId)
                ->where('type', 'product')
                ->where('is_active', true)
                ->get(['quantity', 'cost_price']);

            foreach ($items as $item) {
                $physicalValuation += (float) $item->quantity * (float) $item->cost_price;
                $activeProductsCount++;
            }
        }

        // 2. Pharmacy Batches (for pharmacy stores)
        if (($bType === 'pharmacy' || !empty($store->has_pharmacy_module)) && Schema::hasTable('pharmacy_batches')) {
            $batches = DB::table('pharmacy_batches')
                ->where('store_id', $storeId)
                ->where(function ($q) {
                    $q->whereNull('status')->orWhere('status', '!=', 'voided');
                })
                ->get(['current_stock_base', 'cost_per_base_unit']);

            foreach ($batches as $batch) {
                $qty = max(0.0, (float) ($batch->current_stock_base ?? 0));
                $cost = max(0.0, (float) ($batch->cost_per_base_unit ?? 0));
                if ($qty > 0) {
                    $physicalValuation += $qty * $cost;
                    $activeProductsCount++;
                }
            }
        }

        // 3. Dental Supplies Catalog (for dental clinics)
        if (in_array($bType, ['dental_clinic', 'dental'], true) && Schema::hasTable('dental_items')) {
            $dentalItems = DB::table('dental_items')
                ->where('store_id', $storeId)
                ->where('is_active', true)
                ->get(['stock_quantity', 'cost_price']);

            foreach ($dentalItems as $dItem) {
                $qty = max(0.0, (float) ($dItem->stock_quantity ?? 0));
                $cost = max(0.0, (float) ($dItem->cost_price ?? 0));
                if ($qty > 0) {
                    $physicalValuation += $qty * $cost;
                    $activeProductsCount++;
                }
            }
        }

        $physicalValuation = round($physicalValuation, 2);
        $discrepancy = round($physicalValuation - $glBalance, 2);

        return [
            'store_id' => $storeId,
            'inventory_account_id' => $invAcc->id,
            'inventory_account_code' => $invAcc->code,
            'inventory_account_name' => $invAcc->name,
            'gl_inventory_balance' => $glBalance,
            'physical_stock_valuation' => $physicalValuation,
            'discrepancy' => $discrepancy,
            'is_reconciled' => abs($discrepancy) < 0.01,
            'active_products_count' => $activeProductsCount,
        ];
    }

    /**
     * Post an idempotent Opening Inventory / Stock Valuation Reconciliation journal entry
     * (Dr 1200 Merchandise Inventory / Cr 3000 Owner's Capital) so 1200 aligns with physical stock valuation.
     */
    public function syncOpeningInventoryValuation(
        Store $store,
        ?string $userId = null,
        ?string $entryDate = null
    ): ?JournalEntry {
        if (!self::accountingTablesExist()) {
            return null;
        }

        $summary = $this->getInventoryReconciliationSummary($store);
        $delta = round((float) $summary['discrepancy'], 2);
        if (abs($delta) < 0.005) {
            return null;
        }

        $storeId = (string) $store->id;
        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);
        $capAcc = $this->getCoaAccountByCode($storeId, self::CODE_OWNER_EQUITY);

        $hasPriorOpening = JournalEntry::where('store_id', $storeId)
            ->where('reference_type', 'opening_inventory')
            ->exists();

        if (!$entryDate) {
            if (!$hasPriorOpening) {
                $earliestEntryDate = DB::table('journal_entries')
                    ->where('store_id', $storeId)
                    ->min('entry_date');
                $entryDate = $earliestEntryDate
                    ?: ($store->created_at ? Carbon::parse($store->created_at)->toDateString() : now()->toDateString());
            } else {
                $entryDate = now()->toDateString();
            }
        }

        $eventKey = !$hasPriorOpening
            ? 'opening_inventory_initial'
            : 'opening_inventory_sync_' . substr(md5(
                number_format((float) $summary['physical_stock_valuation'], 2, '.', '') . '_' .
                number_format((float) $summary['gl_inventory_balance'], 2, '.', '')
            ), 0, 12);

        $absDelta = round(abs($delta), 2);
        $lines = $delta > 0
            ? [
                [
                    'account_id' => $invAcc->id,
                    'debit' => $absDelta,
                    'credit' => 0,
                    'description' => "Opening / imported stock valuation alignment ({$summary['active_products_count']} products in stock)",
                ],
                [
                    'account_id' => $capAcc->id,
                    'debit' => 0,
                    'credit' => $absDelta,
                    'description' => "Owner capital contribution from opening inventory valuation",
                ],
            ]
            : [
                [
                    'account_id' => $capAcc->id,
                    'debit' => $absDelta,
                    'credit' => 0,
                    'description' => "Owner capital adjustment for inventory valuation alignment",
                ],
                [
                    'account_id' => $invAcc->id,
                    'debit' => 0,
                    'credit' => $absDelta,
                    'description' => "Inventory valuation downward reconciliation adjustment",
                ],
            ];

        return $this->postJournalEntry($storeId, [
            'entry_date' => $entryDate,
            'reference_type' => 'opening_inventory',
            'reference_id' => $storeId,
            'event_key' => $eventKey,
            'memo' => !$hasPriorOpening
                ? "Opening Inventory Valuation Initialization (Aligned with Stock Report)"
                : "Inventory Valuation Reconciliation Adjustment (Aligned with Stock Report)",
            'created_by' => $userId ?? ($store->owner_user_id ? (string) $store->owner_user_id : null),
        ], $lines);
    }

    /**
     * Post a balanced Inventory Reconciliation Adjustment journal (Dr/Cr Inventory 1200 vs COGS 5000).
     */
    public function postInventoryAdjustmentJournal(
        string $storeId,
        string $reconciliationId,
        float $varianceValue,
        string $memo,
        ?string $userId = null
    ): ?JournalEntry {
        $absVal = round(abs($varianceValue), 2);
        if (!self::accountingTablesExist() || $absVal < 0.005) {
            return null;
        }

        $this->ensureStoreCoaSeeded($storeId);
        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);
        $cogsAcc = $this->getCoaAccountByCode($storeId, self::CODE_COGS);

        $lines = $varianceValue > 0
            ? [
                ['account_id' => $invAcc->id, 'debit' => $absVal, 'credit' => 0, 'description' => $memo],
                ['account_id' => $cogsAcc->id, 'debit' => 0, 'credit' => $absVal, 'description' => $memo],
            ]
            : [
                ['account_id' => $cogsAcc->id, 'debit' => $absVal, 'credit' => 0, 'description' => $memo],
                ['account_id' => $invAcc->id, 'debit' => 0, 'credit' => $absVal, 'description' => $memo],
            ];

        return $this->postJournalEntry($storeId, [
            'entry_date' => now()->toDateString(),
            'reference_type' => 'pharmacy_reconciliation',
            'reference_id' => $reconciliationId,
            'event_key' => 'pharm_recon_' . $reconciliationId,
            'memo' => $memo,
            'created_by' => $userId,
        ], $lines);
    }

    /**
     * Post IFRS/GAAP double-entry journal for a paid/settled Restaurant Order.
     */
    public function postRestaurantOrderJournal(\App\Models\RestaurantOrder $order, ?string $userId = null): ?JournalEntry
    {
        $total = round(max(0.0, (float) ($order->total ?? 0)), 2);
        if ($total < 0.005) {
            return null;
        }

        $storeId = (string) $order->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $paid = min($total, round(max(0.0, (float) ($order->paid_amount ?? 0)), 2));
        $ar = round(max(0.0, $total - $paid), 2);
        $tax = round(max(0.0, (float) ($order->tax ?? 0)), 2);
        $revenue = round(max(0.0, $total - $tax), 2);

        $lines = [];
        if ($paid >= 0.005) {
            $cashAcc = $this->resolveCashOrPaymentCoaAccount(
                $storeId,
                $order->payment_account_id ? (string) $order->payment_account_id : null,
                (string) ($order->payment_method ?? 'cash')
            );
            $lines[] = [
                'account_id' => $cashAcc->id,
                'debit' => $paid,
                'credit' => 0,
                'description' => "Restaurant payment ({$order->order_number})",
            ];
        }
        if ($ar >= 0.005) {
            $arAcc = $this->getCoaAccountByCode($storeId, self::CODE_ACCOUNTS_RECEIVABLE);
            $lines[] = [
                'account_id' => $arAcc->id,
                'debit' => $ar,
                'credit' => 0,
                'description' => "Restaurant receivable ({$order->order_number})",
            ];
        }

        if ($revenue >= 0.005) {
            $revAcc = $this->getCoaAccountByCode($storeId, self::CODE_PRIMARY_REVENUE);
            $lines[] = [
                'account_id' => $revAcc->id,
                'debit' => 0,
                'credit' => $revenue,
                'description' => "Restaurant sales ({$order->order_number})",
            ];
        }
        if ($tax >= 0.005) {
            $taxAcc = $this->getCoaAccountByCode($storeId, self::CODE_TAX_PAYABLE);
            $lines[] = [
                'account_id' => $taxAcc->id,
                'debit' => 0,
                'credit' => $tax,
                'description' => "Restaurant tax ({$order->order_number})",
            ];
        }

        $entry = $this->postJournalEntry($storeId, [
            'entry_date' => $order->paid_at ?? $order->created_at ?? now(),
            'reference_type' => 'restaurant_order',
            'reference_id' => (string) $order->id,
            'event_key' => 'restaurant_order_paid',
            'memo' => "Restaurant Order {$order->order_number} ({$order->order_type})",
            'created_by' => $userId ?? ($order->created_by ? (string) $order->created_by : null),
        ], $lines);

        $order->loadMissing('items');
        $totalCogs = 0.0;
        foreach ($order->items as $it) {
            if ($it->status !== 'Voided') {
                $totalCogs += round((float) $it->quantity * (float) $it->unit_cost, 2);
            }
        }
        $totalCogs = round($totalCogs, 2);

        if ($totalCogs >= 0.005) {
            $cogsAcc = $this->getCoaAccountByCode($storeId, self::CODE_COGS);
            $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);
            $this->postJournalEntry($storeId, [
                'entry_date' => $order->paid_at ?? $order->created_at ?? now(),
                'reference_type' => 'restaurant_order',
                'reference_id' => (string) $order->id,
                'event_key' => 'restaurant_order_cogs',
                'memo' => "COGS for Order {$order->order_number}",
                'created_by' => $userId ?? ($order->created_by ? (string) $order->created_by : null),
            ], [
                [
                    'account_id' => $cogsAcc->id,
                    'debit' => $totalCogs,
                    'credit' => 0,
                    'description' => "Food & beverage COGS ({$order->order_number})",
                ],
                [
                    'account_id' => $invAcc->id,
                    'debit' => 0,
                    'credit' => $totalCogs,
                    'description' => "Inventory consumed ({$order->order_number})",
                ],
            ]);
        }

        return $entry;
    }

    /**
     * Post double-entry journal for Restaurant Food/Ingredient Wastage.
     */
    public function postRestaurantWastageJournal(\App\Models\RestaurantWastageLog $log, ?string $userId = null): ?JournalEntry
    {
        $loss = round(max(0.0, (float) ($log->total_loss ?? 0)), 2);
        if ($loss < 0.005) {
            return null;
        }

        $storeId = (string) $log->store_id;
        $this->ensureStoreCoaSeeded($storeId);

        $expAcc = $this->getCoaAccountByCode($storeId, self::CODE_OPEX_SUPPLIES);
        $invAcc = $this->getCoaAccountByCode($storeId, self::CODE_INVENTORY);

        return $this->postJournalEntry($storeId, [
            'entry_date' => $log->logged_at ?? $log->created_at ?? now(),
            'reference_type' => 'restaurant_wastage',
            'reference_id' => (string) $log->id,
            'event_key' => 'restaurant_wastage_logged',
            'memo' => "Wastage ({$log->reason}): {$log->item_name}",
            'created_by' => $userId ?? ($log->created_by ? (string) $log->created_by : null),
        ], [
            [
                'account_id' => $expAcc->id,
                'debit' => $loss,
                'credit' => 0,
                'description' => "Wastage loss ({$log->reason}) - {$log->item_name}",
            ],
            [
                'account_id' => $invAcc->id,
                'debit' => 0,
                'credit' => $loss,
                'description' => "Inventory write-off for {$log->item_name}",
            ],
        ]);
    }
}

