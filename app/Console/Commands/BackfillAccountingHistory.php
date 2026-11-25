<?php

namespace App\Console\Commands;

use App\Models\AccountTransfer;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\PharmacySale;
use App\Models\Purchase;
use App\Models\Sale;
use App\Models\Store;
use App\Models\Treatment;
use App\Services\AccountingService;
use Carbon\Carbon;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class BackfillAccountingHistory extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'accounting:backfill-history {--store= : Optional store UUID to backfill}';

    /**
     * The console command description.
     */
    protected $description = 'Idempotently backfill historical POS, pharmacy, dental, purchase, expense, return, payment, and transfer transactions into double-entry journals';

    public function handle(AccountingService $accounting): int
    {
        if (!AccountingService::accountingTablesExist()) {
            $this->error('Accounting tables do not exist. Run migrations first.');
            return self::FAILURE;
        }

        $storeFilter = $this->option('store');
        $stores = $storeFilter
            ? Store::where('id', $storeFilter)->get()
            : Store::orderBy('created_at')->get();

        if ($stores->isEmpty()) {
            $this->warn('No matching stores found to backfill.');
            return self::SUCCESS;
        }

        foreach ($stores as $store) {
            $this->info("Backfilling store: {$store->store_name} ({$store->id})...");
            $stats = $this->backfillStore($store, $accounting);
            $this->line(sprintf(
                '  -> Created: %d | Already existed/skipped: %d (Sales: %d, Returns: %d, Pharmacy: %d, Dental: %d, Purchases: %d, Expenses/Supplier: %d, Collections: %d, Transfers: %d)',
                $stats['created'],
                $stats['skipped'],
                $stats['sales'],
                $stats['returns'],
                $stats['pharmacy_sales'],
                $stats['treatments'],
                $stats['purchases'],
                $stats['expenses'],
                $stats['payments'],
                $stats['transfers']
            ));
        }

        $this->info('Historical accounting backfill completed.');
        return self::SUCCESS;
    }

    protected function backfillStore(Store $store, AccountingService $accounting): array
    {
        $storeId = (string) $store->id;
        $accounting->seedChartOfAccountsForStore($store);

        $beforeCount = DB::table('journal_entries')->where('store_id', $storeId)->count();
        $stats = [
            'sales' => 0,
            'returns' => 0,
            'pharmacy_sales' => 0,
            'treatments' => 0,
            'purchases' => 0,
            'expenses' => 0,
            'payments' => 0,
            'transfers' => 0,
            'created' => 0,
            'skipped' => 0,
        ];

        // 1. Pre-index return adjustments & settled debt amounts for Retail Sales
        $returnsBySale = [];
        $returnRefundCashBySale = [];
        if (Schema::hasTable('returns') && Schema::hasTable('return_items')) {
            $retRows = DB::table('returns as r')
                ->join('return_items as ri', 'ri.return_id', '=', 'r.id')
                ->leftJoin('items as it', 'it.id', '=', 'ri.item_id')
                ->leftJoin('sale_items as si', 'si.id', '=', 'ri.sale_item_id')
                ->where('r.store_id', $storeId)
                ->get([
                    'r.sale_id',
                    'r.refund_amount',
                    'ri.quantity',
                    'ri.amount',
                    'it.type as item_type',
                    'it.cost_price as item_cost',
                    'si.cost_price as si_cost',
                ]);

            foreach ($retRows as $row) {
                $sid = (string) $row->sale_id;
                if (!isset($returnsBySale[$sid])) {
                    $returnsBySale[$sid] = ['subtotal' => 0.0, 'cogs' => 0.0];
                }
                $returnsBySale[$sid]['subtotal'] = round($returnsBySale[$sid]['subtotal'] + (float) $row->amount, 2);
                if (($row->item_type ?? 'product') !== 'service') {
                    $unitCost = (float) ($row->si_cost ?? $row->item_cost ?? 0);
                    $returnsBySale[$sid]['cogs'] = round(
                        $returnsBySale[$sid]['cogs'] + round($unitCost * max(0.0, (float) $row->quantity), 2),
                        2
                    );
                }
            }

            foreach (DB::table('returns')->where('store_id', $storeId)->get(['sale_id', 'refund_amount']) as $retHead) {
                $sid = (string) $retHead->sale_id;
                $returnRefundCashBySale[$sid] = round(($returnRefundCashBySale[$sid] ?? 0.0) + (float) $retHead->refund_amount, 2);
            }
        }

        // Settled customer debt amounts per sale_id and per receipt/invoice reference
        $debtSettledBySaleId = [];
        if (Schema::hasTable('customer_debts')) {
            foreach (DB::table('customer_debts')->where('store_id', $storeId)->whereNotNull('sale_id')->get(['sale_id', 'original_amount', 'balance_amount']) as $debt) {
                $sid = (string) $debt->sale_id;
                $settled = max(0.0, round((float) $debt->original_amount - (float) $debt->balance_amount, 2));
                $debtSettledBySaleId[$sid] = round(($debtSettledBySaleId[$sid] ?? 0.0) + $settled, 2);
            }
        }

        $saleCheckoutPaymentsBySaleId = [];
        $debtCollectionByReference = [];
        $dentalPaymentsByInvoice = [];
        if (Schema::hasTable('payments')) {
            foreach (DB::table('payments')->where('store_id', $storeId)->orderBy('created_at')->orderBy('id')->get() as $pay) {
                if ($pay->payment_type === 'sale' && !empty($pay->sale_id) && (float) $pay->amount > 0) {
                    $sid = (string) $pay->sale_id;
                    $saleCheckoutPaymentsBySaleId[$sid] = round(($saleCheckoutPaymentsBySaleId[$sid] ?? 0.0) + (float) $pay->amount, 2);
                } elseif ($pay->payment_type === 'debt_collection' && !empty($pay->reference)) {
                    $ref = (string) $pay->reference;
                    $debtCollectionByReference[$ref] = round(($debtCollectionByReference[$ref] ?? 0.0) + (float) $pay->amount, 2);
                } elseif ($pay->payment_type === 'dental_invoice' && !empty($pay->reference)) {
                    $dentalPaymentsByInvoice[(string) $pay->reference][] = (float) $pay->amount;
                }
            }
        }

        // A. Backfill Retail Sales (reconstructing pre-return figures if returns mutated the row)
        if (Schema::hasTable('sales')) {
            $sales = Sale::where('store_id', $storeId)
                ->where(function ($q) {
                    $q->whereNull('status')->orWhereNotIn('status', ['voided', 'draft']);
                })
                ->orderBy('sold_at')
                ->orderBy('created_at')
                ->cursor();

            foreach ($sales as $sale) {
                $sid = (string) $sale->id;
                $retAdj = $returnsBySale[$sid] ?? null;
                $retSub = $retAdj['subtotal'] ?? 0.0;
                $taxRate = (float) ($sale->tax_rate ?? 0);
                $retTax = ($retSub > 0 && $taxRate > 0) ? round($retSub * ($taxRate / 100), 2) : 0.0;

                $origTotal = round((float) ($sale->total ?? 0) + $retSub + $retTax, 2);
                if ($origTotal < 0.005) {
                    continue;
                }

                $origTax = round((float) ($sale->tax ?? 0) + $retTax, 2);
                $settledDebt = $debtSettledBySaleId[$sid]
                    ?? ($sale->receipt_no ? ($debtCollectionByReference[(string) $sale->receipt_no] ?? 0.0) : 0.0);

                if (isset($saleCheckoutPaymentsBySaleId[$sid])) {
                    $initialPaid = min($origTotal, $saleCheckoutPaymentsBySaleId[$sid]);
                } else {
                    $cashRefundedOnSale = $returnRefundCashBySale[$sid] ?? 0.0;
                    $candidatePaid = round(max(0.0, (float) ($sale->paid_amount ?? 0) + $cashRefundedOnSale - $settledDebt), 2);
                    if ($retSub > 0 && $sale->sale_type === 'cash' && $candidatePaid < 0.005) {
                        $candidatePaid = $origTotal;
                    }
                    $initialPaid = min($origTotal, $candidatePaid);
                }

                $je = $accounting->postSaleJournal($sale, $sale->staff_user_id ? (string) $sale->staff_user_id : null, [
                    'total' => $origTotal,
                    'tax' => $origTax,
                    'paid_amount' => $initialPaid,
                ]);
                if ($je) {
                    $stats['sales']++;
                }

                // COGS (current remaining sale_items physical COGS + returned physical COGS)
                $remainingPhysicalCogs = 0.0;
                if (Schema::hasTable('sale_items')) {
                    $siRows = DB::table('sale_items as si')
                        ->leftJoin('items as it', 'it.id', '=', 'si.item_id')
                        ->where('si.sale_id', $sid)
                        ->get(['si.quantity', 'si.cost_price as si_cost', 'it.type as item_type', 'it.cost_price as item_cost']);
                    foreach ($siRows as $sr) {
                        if (($sr->item_type ?? 'product') === 'service') {
                            continue;
                        }
                        $unitCost = (float) ($sr->si_cost ?? $sr->item_cost ?? 0);
                        $remainingPhysicalCogs += round($unitCost * max(0.0, (float) $sr->quantity), 2);
                    }
                }
                $origCogs = round($remainingPhysicalCogs + ($retAdj['cogs'] ?? 0.0), 2);
                $accounting->postSaleCogsJournal(
                    $sid,
                    $sale->staff_user_id ? (string) $sale->staff_user_id : null,
                    $origCogs
                );
            }
        }

        // B. Backfill Sales Returns
        if (Schema::hasTable('returns')) {
            $returns = DB::table('returns')
                ->where('store_id', $storeId)
                ->orderBy('created_at')
                ->cursor();

            foreach ($returns as $ret) {
                $sale = DB::table('sales')->where('id', $ret->sale_id)->first();
                $retItems = Schema::hasTable('return_items')
                    ? DB::table('return_items as ri')
                        ->leftJoin('items as it', 'it.id', '=', 'ri.item_id')
                        ->leftJoin('sale_items as si', 'si.id', '=', 'ri.sale_item_id')
                        ->where('ri.return_id', $ret->id)
                        ->get(['ri.quantity', 'ri.amount', 'it.type as item_type', 'it.cost_price as item_cost', 'si.cost_price as si_cost'])
                    : collect();

                $subtotal = round((float) $retItems->sum('amount'), 2);
                $cashRefund = round(max(0.0, (float) ($ret->refund_amount ?? 0)), 2);
                if ($subtotal < 0.005 && $cashRefund > 0) {
                    $subtotal = $cashRefund;
                }

                $taxRate = (float) ($sale->tax_rate ?? 0);
                $tax = $taxRate > 0 ? round($subtotal * ($taxRate / 100), 2) : 0.0;
                $totalReturnCredit = max($cashRefund, round($subtotal + $tax, 2));
                if ($totalReturnCredit < 0.005) {
                    continue;
                }

                // Keep return journal balanced cleanly
                if (round($subtotal + $tax, 2) < $cashRefund) {
                    $subtotal = round($cashRefund - $tax, 2);
                }
                $arReduction = round(max(0.0, ($subtotal + $tax) - $cashRefund), 2);

                $cogsReversal = 0.0;
                foreach ($retItems as $ri) {
                    if (($ri->item_type ?? 'product') === 'service') {
                        continue;
                    }
                    $unitCost = (float) ($ri->si_cost ?? $ri->item_cost ?? 0);
                    $cogsReversal += round($unitCost * max(0.0, (float) $ri->quantity), 2);
                }

                $entries = $accounting->postReturnJournal((string) $ret->id, (string) $ret->sale_id, [
                    'store_id' => $storeId,
                    'receipt_no' => $sale->receipt_no ?? $ret->sale_id,
                    'customer_id' => $sale->customer_id ?? null,
                    'credit_reduction' => $arReduction,
                    'cash_refund' => $cashRefund,
                    'tax_reduction' => $tax,
                    'refund_method' => $ret->refund_method ?? 'cash',
                    'cogs_reversal' => round($cogsReversal, 2),
                    'entry_date' => $ret->created_at ? Carbon::parse($ret->created_at)->toDateString() : now()->toDateString(),
                ], $ret->processed_by ? (string) $ret->processed_by : null);

                if (!empty($entries)) {
                    $stats['returns']++;
                }
            }
        }

        // C. Backfill Pharmacy Sales
        if (Schema::hasTable('pharmacy_sales')) {
            $pharmacySales = PharmacySale::where('store_id', $storeId)
                ->orderBy('created_at')
                ->cursor();

            foreach ($pharmacySales as $ps) {
                $total = round(max(0.0, (float) ($ps->net_amount ?? $ps->total_amount ?? 0)), 2);
                if ($total < 0.005) {
                    continue;
                }
                $settledDebt = $ps->invoice_number ? ($debtCollectionByReference[(string) $ps->invoice_number] ?? 0.0) : 0.0;
                $initialPaid = min($total, round(max(0.0, (float) ($ps->paid_amount ?? 0) - $settledDebt), 2));

                $je = $accounting->postPharmacySaleJournal(
                    $ps,
                    $ps->dispensed_by ? (string) $ps->dispensed_by : null,
                    ['total' => $total, 'paid_amount' => $initialPaid]
                );
                if ($je) {
                    $stats['pharmacy_sales']++;
                }
                $accounting->postPharmacySaleCogsJournal((string) $ps->id, $ps->dispensed_by ? (string) $ps->dispensed_by : null);
            }
        }

        // D. Backfill Dental Treatments
        if (Schema::hasTable('treatments')) {
            $treatments = Treatment::where('store_id', $storeId)
                ->where(function ($q) {
                    $q->whereNull('status')->orWhereNotIn('status', ['voided', 'draft']);
                })
                ->orderBy('created_at')
                ->cursor();

            foreach ($treatments as $treatment) {
                $total = round(max(0.0, (float) ($treatment->total_amount ?? 0)), 2);
                if ($total < 0.005) {
                    continue;
                }

                $invoicePayments = $treatment->invoice_no ? ($dentalPaymentsByInvoice[(string) $treatment->invoice_no] ?? []) : [];
                if (count($invoicePayments) >= 2) {
                    // First payment row matches initial checkout; subsequent payment rows post separately as AR collections
                    $initialPaid = min($total, round((float) $invoicePayments[0], 2));
                } else {
                    $initialPaid = min($total, round(max(0.0, (float) ($treatment->paid_amount ?? 0)), 2));
                }

                $je = $accounting->postTreatmentJournal(
                    $treatment,
                    $treatment->created_by ? (string) $treatment->created_by : null,
                    ['total' => $total, 'paid_amount' => $initialPaid]
                );
                if ($je) {
                    $stats['treatments']++;
                }
            }
        }

        // E. Backfill Purchases + historical Purchase Returns + Supplier Payment settlements without double-counting
        $purchaseUpfrontExpenseByRef = [];
        $supplierSettlementsBySupplier = [];
        if (Schema::hasTable('expenses')) {
            $expRows = DB::table('expenses')->where('store_id', $storeId)->get(['expense_type', 'amount', 'supplier_id', 'note']);
            foreach ($expRows as $er) {
                if ($er->expense_type === 'Purchase' && !empty($er->note) && preg_match('/PUR-[A-Z0-9]+/i', (string) $er->note, $m)) {
                    $purchaseUpfrontExpenseByRef[strtoupper($m[0])] = round((float) $er->amount, 2);
                } elseif ($er->expense_type === 'Supplier Payment' && !empty($er->supplier_id)) {
                    $sid = (string) $er->supplier_id;
                    $supplierSettlementsBySupplier[$sid] = round(($supplierSettlementsBySupplier[$sid] ?? 0.0) + (float) $er->amount, 2);
                }
            }
        }

        if (Schema::hasTable('purchases')) {
            $purchases = Purchase::where('store_id', $storeId)
                ->where(function ($q) {
                    $q->whereNull('status')->orWhereNotIn('status', ['Draft', 'draft', 'Voided', 'voided']);
                })
                ->orderBy('date')
                ->orderBy('created_at')
                ->cursor()
                ->all();

            // Recover initial upfront paid_amount by subtracting later 'Supplier Payment' settlements FIFO-backwards when no explicit Purchase expense exists
            $remainingSettledBySupplier = $supplierSettlementsBySupplier;
            $initialPaidByPurchaseId = [];

            foreach (array_reverse($purchases) as $p) {
                $refKey = strtoupper((string) ($p->reference_no ?? ''));
                $currentPaid = round(max(0.0, (float) ($p->paid_amount ?? 0)), 2);
                if ($refKey && array_key_exists($refKey, $purchaseUpfrontExpenseByRef)) {
                    $initialPaidByPurchaseId[(string) $p->id] = $purchaseUpfrontExpenseByRef[$refKey];
                } else {
                    $supId = $p->supplier_id ? (string) $p->supplier_id : '';
                    $laterSettled = ($supId && isset($remainingSettledBySupplier[$supId])) ? $remainingSettledBySupplier[$supId] : 0.0;
                    $attributedLater = min($currentPaid, $laterSettled);
                    if ($supId && isset($remainingSettledBySupplier[$supId])) {
                        $remainingSettledBySupplier[$supId] = round(max(0.0, $remainingSettledBySupplier[$supId] - $attributedLater), 2);
                    }
                    $initialPaidByPurchaseId[(string) $p->id] = round(max(0.0, $currentPaid - $attributedLater), 2);
                }
            }

            foreach ($purchases as $p) {
                $returnedSum = 0.0;
                if (!empty($p->notes) && preg_match_all('/\[Returned\s+([0-9]+(?:\.[0-9]+)?)/i', (string) $p->notes, $matches)) {
                    foreach ($matches[1] as $val) {
                        $returnedSum = round($returnedSum + (float) $val, 2);
                    }
                }

                $origTotal = round(max(0.0, (float) ($p->total_amount ?? 0) + $returnedSum), 2);
                if ($origTotal < 0.005) {
                    continue;
                }

                $origPaid = min($origTotal, $initialPaidByPurchaseId[(string) $p->id] ?? round((float) ($p->paid_amount ?? 0), 2));
                $je = $accounting->postPurchaseJournal($p, $p->user_id ? (string) $p->user_id : null, [
                    'total_amount' => $origTotal,
                    'paid_amount' => $origPaid,
                ]);
                if ($je) {
                    $stats['purchases']++;
                }

                if ($returnedSum >= 0.005) {
                    $cashRefundedOnReturn = round(max(0.0, min($returnedSum, $origPaid - (float) ($p->paid_amount ?? 0))), 2);
                    if ($cashRefundedOnReturn < 0.005 && $origPaid >= ($returnedSum - 0.01) && (float) ($p->total_amount ?? 0) < 0.01) {
                        $cashRefundedOnReturn = $returnedSum;
                    }
                    $accounting->postPurchaseReturnJournal(
                        $p,
                        $returnedSum,
                        $cashRefundedOnReturn,
                        'purchase_return_backfill',
                        'Historical Purchase Return',
                        $p->user_id ? (string) $p->user_id : null,
                        $p->updated_at ? Carbon::parse($p->updated_at)->toDateString() : ($p->date ? Carbon::parse($p->date)->toDateString() : null)
                    );
                }
            }
        }

        // F. Backfill Operating Expenses, Expense Reversals, and Supplier Payments
        if (Schema::hasTable('expenses')) {
            $expenses = Expense::where('store_id', $storeId)
                ->orderBy('created_at')
                ->cursor();

            foreach ($expenses as $expense) {
                $typeLower = strtolower(trim((string) ($expense->expense_type ?? '')));
                if ($typeLower === 'purchase') {
                    continue; // Inventory purchase cash payments are already posted inside purchase_created
                }

                if ($typeLower === 'supplier payment') {
                    $je = $accounting->postSupplierSettlementJournal(
                        $storeId,
                        $expense->supplier_id ? (string) $expense->supplier_id : null,
                        (float) ($expense->amount ?? 0),
                        $expense->payment_account_id ? (string) $expense->payment_account_id : null,
                        (string) $expense->id,
                        $expense->note ?: 'Supplier Debt Settlement',
                        $expense->created_by ? (string) $expense->created_by : null,
                        $expense->created_at ? Carbon::parse($expense->created_at)->toDateString() : null
                    );
                    if ($je) {
                        $stats['expenses']++;
                    }
                    continue;
                }

                $je = $accounting->postExpenseJournal($expense, $expense->created_by ? (string) $expense->created_by : null);
                if ($je) {
                    $stats['expenses']++;
                }

                $refundAmt = (float) ($expense->refund_amount ?? 0);
                if ($refundAmt > 0.005 || in_array(strtolower((string) $expense->status), ['reversed', 'refunded', 'partially_refunded'], true)) {
                    $revAmt = $refundAmt > 0.005 ? $refundAmt : (float) ($expense->amount ?? 0);
                    $accounting->postExpenseReversalJournal(
                        $expense,
                        $revAmt,
                        $expense->payment_account_id ? (string) $expense->payment_account_id : null,
                        $expense->refund_reason,
                        $expense->refunded_by ? (string) $expense->refunded_by : null
                    );
                }
            }
        }

        // G. Backfill Debt Collections & Subsequent Dental Balance Payments
        if (Schema::hasTable('payments')) {
            $payments = Payment::where('store_id', $storeId)
                ->whereIn('payment_type', ['debt_collection', 'dental_invoice'])
                ->orderBy('created_at')
                ->orderBy('id')
                ->cursor();

            foreach ($payments as $payment) {
                $je = $accounting->postPaymentJournal($payment, $payment->created_by ? (string) $payment->created_by : null);
                if ($je) {
                    $stats['payments']++;
                }
            }
        }

        // H. Backfill Internal Account Transfers
        if (Schema::hasTable('account_transfers')) {
            $transfers = AccountTransfer::where('store_id', $storeId)
                ->orderBy('created_at')
                ->cursor();

            foreach ($transfers as $transfer) {
                $je = $accounting->postTransferJournal($transfer, $transfer->employee_user_id ? (string) $transfer->employee_user_id : null);
                if ($je) {
                    $stats['transfers']++;
                }
            }
        }

        // I. Reconcile Opening / Imported Physical Stock Valuation with 1200 Inventory & 3000 Owner's Capital
        $accounting->syncOpeningInventoryValuation($store, $store->owner_user_id ? (string) $store->owner_user_id : null);

        $afterCount = DB::table('journal_entries')->where('store_id', $storeId)->count();
        $stats['created'] = max(0, $afterCount - $beforeCount);
        $totalProcessed = $stats['sales'] + $stats['returns'] + $stats['pharmacy_sales']
            + $stats['treatments'] + $stats['purchases'] + $stats['expenses']
            + $stats['payments'] + $stats['transfers'];
        $stats['skipped'] = max(0, $totalProcessed - $stats['created']);

        return $stats;
    }
}
