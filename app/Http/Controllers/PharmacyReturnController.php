<?php

namespace App\Http\Controllers;

use App\Models\PharmacyBatch;
use App\Models\PharmacyMedicine;
use App\Models\PharmacySale;
use App\Models\PharmacySaleItem;
use App\Services\AccountingService;
use App\Services\PharmacySaleService;
use App\Support\PharmacyPermissionHelper;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PharmacyReturnController extends Controller
{
    public function index(Request $request)
    {
        $storeId = (string) $request->query('store_id', '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }

        $returns = DB::table('pharmacy_returns')
            ->where('store_id', $storeId)
            ->orderBy('created_at', 'desc')
            ->limit(100)
            ->get();

        $returnIds = $returns->pluck('id')->all();
        $items = empty($returnIds)
            ? collect()
            : DB::table('pharmacy_return_items')->whereIn('pharmacy_return_id', $returnIds)->get()->groupBy('pharmacy_return_id');

        $enriched = $returns->map(function ($r) use ($items) {
            $r->items = ($items->get($r->id) ?? collect())->values()->all();
            return $r;
        });

        return response()->json(['returns' => $enriched]);
    }

    /**
     * Process a Pharmacy Return, Store Credit, or Exchange.
     * - Restores exact base_units to matching non-expired batches.
     * - Blocks returning expired batches into active sellable stock (marks as quarantined/expired).
     * - Records refund/credit/exchange and balanced accounting journal entries.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'pharmacy_sale_id' => 'required|string',
            'action_type' => 'required|in:refund,credit,exchange',
            'refund_method' => 'nullable|string',
            'payment_account_id' => 'nullable|string',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.pharmacy_sale_item_id' => 'required|string',
            'items.*.quantity' => 'required|numeric|min:0.001',
            'items.*.condition' => 'nullable|in:unopened,damaged_expired',
            'exchange_items' => 'nullable|array',
            'exchange_items.*.medicine_id' => 'required_with:exchange_items|string',
            'exchange_items.*.batch_id' => 'nullable|string',
            'exchange_items.*.medicine_name' => 'required_with:exchange_items|string',
            'exchange_items.*.unit_name' => 'nullable|string',
            'exchange_items.*.quantity' => 'required_with:exchange_items|numeric|min:0.001',
            'exchange_items.*.multiplier_to_base' => 'nullable|numeric|min:0.001',
            'exchange_items.*.unit_price' => 'required_with:exchange_items|numeric|min:0',
        ]);

        $user = $request->user();
        $storeId = (string) $validated['store_id'];
        if ($deny = PharmacyPermissionHelper::authorize($request, $storeId, 'process returns or refunds')) {
            return $deny;
        }
        $actionType = (string) $validated['action_type'];
        $refundMethod = (string) ($validated['refund_method'] ?? 'cash');

        try {
            $result = DB::transaction(function () use ($validated, $storeId, $actionType, $refundMethod, $user) {
                $sale = PharmacySale::where('id', $validated['pharmacy_sale_id'])
                    ->where('store_id', $storeId)
                    ->lockForUpdate()
                    ->first();

                if (!$sale) {
                    throw new \InvalidArgumentException('Pharmacy sale invoice not found for this store.');
                }

                $saleItems = PharmacySaleItem::where('pharmacy_sale_id', $sale->id)->get()->keyBy('id');
                $alreadyReturnedBySaleItem = DB::table('pharmacy_return_items')
                    ->join('pharmacy_returns', 'pharmacy_returns.id', '=', 'pharmacy_return_items.pharmacy_return_id')
                    ->where('pharmacy_returns.pharmacy_sale_id', $sale->id)
                    ->selectRaw('pharmacy_return_items.pharmacy_sale_item_id, SUM(pharmacy_return_items.quantity) as returned_qty')
                    ->groupBy('pharmacy_return_items.pharmacy_sale_item_id')
                    ->pluck('returned_qty', 'pharmacy_sale_item_id');

                $returnId = (string) Str::uuid();
                $totalRefund = 0.0;
                $restoredCogs = 0.0;
                $returnItemRows = [];

                foreach ($validated['items'] as $reqItem) {
                    $saleItem = $saleItems->get($reqItem['pharmacy_sale_item_id']);
                    if (!$saleItem) {
                        throw new \InvalidArgumentException('Selected line item does not belong to this invoice.');
                    }

                    $prevReturned = (float) ($alreadyReturnedBySaleItem->get($saleItem->id) ?? 0);
                    $remainingReturnable = max(0.0, (float) $saleItem->quantity - $prevReturned);
                    $retQty = (float) $reqItem['quantity'];

                    if ($retQty > $remainingReturnable + 0.0001) {
                        throw new \InvalidArgumentException(
                            "Return quantity ({$retQty}) exceeds remaining returnable quantity ({$remainingReturnable}) for {$saleItem->medicine_name}."
                        );
                    }

                    $mult = max(1.0, (float) ($saleItem->multiplier_to_base ?? 1));
                    $baseQty = round($retQty * $mult, 3);
                    $unitPrice = (float) ($saleItem->unit_price ?? 0);
                    $lineRefund = round($retQty * $unitPrice, 2);
                    $totalRefund += $lineRefund;

                    $isExpiredAtReturn = false;
                    $stockDisposition = 'restored';
                    $condition = $reqItem['condition'] ?? 'unopened';

                    if ($condition === 'damaged_expired') {
                        $isExpiredAtReturn = true;
                        $stockDisposition = 'quarantined';
                    } elseif (!empty($saleItem->batch_id)) {
                        $batch = PharmacyBatch::where('id', $saleItem->batch_id)->lockForUpdate()->first();
                        if ($batch) {
                            $isExpiredDate = !empty($batch->expiry_date)
                                && Carbon::parse($batch->expiry_date)->startOfDay()->lte(now()->startOfDay());
                            if ($batch->status === 'expired' || $batch->status === 'quarantined' || $isExpiredDate) {
                                if ($isExpiredDate && $batch->status !== 'expired') {
                                    $batch->status = 'expired';
                                    $batch->save();
                                }
                                $isExpiredAtReturn = true;
                                $stockDisposition = 'quarantined';
                            } else {
                                // Valid, non-expired batch: restore exact base_units
                                $batch->current_stock_base = round((float) $batch->current_stock_base + $baseQty, 3);
                                if ($batch->status === 'depleted' && $batch->current_stock_base > 0) {
                                    $batch->status = 'active';
                                }
                                $batch->save();

                                $restoredCogs += round($baseQty * (float) ($batch->cost_per_base_unit ?? 0), 2);
                            }
                        }
                    }

                    $returnItemRows[] = [
                        'id' => (string) Str::uuid(),
                        'pharmacy_return_id' => $returnId,
                        'pharmacy_sale_item_id' => $saleItem->id,
                        'medicine_id' => $saleItem->medicine_id,
                        'batch_id' => $saleItem->batch_id,
                        'medicine_name' => $saleItem->medicine_name,
                        'unit_name' => $saleItem->unit_name ?? 'Unit',
                        'quantity' => $retQty,
                        'multiplier_to_base' => $mult,
                        'base_quantity_restored' => $stockDisposition === 'restored' ? $baseQty : 0,
                        'unit_price' => $unitPrice,
                        'refund_amount' => $lineRefund,
                        'is_expired_at_return' => $isExpiredAtReturn,
                        'stock_disposition' => $stockDisposition,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ];

                    $retMed = PharmacyMedicine::find($saleItem->medicine_id);
                    if ($retMed && ($retMed->is_controlled || $retMed->is_high_alert)) {
                        DB::table('pharmacy_controlled_logs')->insert([
                            'id' => (string) Str::uuid(),
                            'store_id' => $storeId,
                            'medicine_id' => $retMed->id,
                            'batch_id' => $saleItem->batch_id,
                            'pharmacy_sale_id' => $sale->id,
                            'pharmacy_return_id' => $returnId,
                            'medicine_name' => $saleItem->medicine_name,
                            'batch_number' => $saleItem->batch_number,
                            'event_type' => 'return',
                            'quantity_base' => $baseQty,
                            'unit_name' => $saleItem->unit_name ?? 'Unit',
                            'unit_quantity' => $retQty,
                            'patient_name' => $sale->patient_name,
                            'staff_name' => $user?->full_name ?? $user?->name ?? 'Pharmacist',
                            'notes' => "Return ({$actionType}) on {$sale->invoice_number} [{$stockDisposition}]",
                            'created_at' => now(),
                            'updated_at' => now(),
                        ]);
                    }
                }

                $totalRefund = round($totalRefund, 2);
                $resolvedAccountId = PharmacySaleService::resolvePaymentAccountId(
                    $storeId,
                    $validated['payment_account_id'] ?? null,
                    $refundMethod
                );

                // Process optional Exchange replacement items
                $exchangeSaleId = null;
                $exchangeAmount = 0.0;
                if ($actionType === 'exchange' && !empty($validated['exchange_items'])) {
                    $exchangeItems = $validated['exchange_items'];
                    foreach ($exchangeItems as $exItem) {
                        $exQty = (float) $exItem['quantity'];
                        $exPrice = (float) $exItem['unit_price'];
                        $exchangeAmount += round($exQty * $exPrice, 2);
                    }
                    $exchangeAmount = round($exchangeAmount, 2);
                    $netExchangeCash = max(0.0, round($exchangeAmount - $totalRefund, 2));

                    $exInvoice = 'EXCH-' . date('Y') . '-' . random_int(1000, 9999);
                    $exSale = PharmacySale::create([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'patient_id' => $sale->patient_id,
                        'patient_name' => $sale->patient_name,
                        'invoice_number' => $exInvoice,
                        'total_amount' => $exchangeAmount,
                        'discount_amount' => 0,
                        'net_amount' => $exchangeAmount,
                        'paid_amount' => $netExchangeCash,
                        'balance_amount' => 0,
                        'payment_status' => 'paid',
                        'payment_method' => $refundMethod,
                        'payment_account_id' => $resolvedAccountId,
                        'dispensed_by' => $user?->full_name ?? $user?->name ?? 'Pharmacist',
                        'notes' => "Exchange for {$sale->invoice_number}",
                    ]);
                    $exchangeSaleId = $exSale->id;

                    foreach ($exchangeItems as $exItem) {
                        $exQty = (float) $exItem['quantity'];
                        $exMult = max(1.0, (float) ($exItem['multiplier_to_base'] ?? 1));
                        $exBase = round($exQty * $exMult, 3);
                        $exBatchId = $exItem['batch_id'] ?? null;

                        if ($exBatchId) {
                            $exBatch = PharmacyBatch::where('id', $exBatchId)->lockForUpdate()->first();
                            if (!$exBatch || $exBatch->status !== 'active' || (float) $exBatch->current_stock_base < $exBase) {
                                throw new \InvalidArgumentException("Insufficient active stock for exchange item {$exItem['medicine_name']}.");
                            }
                            $isExExpired = !empty($exBatch->expiry_date)
                                && Carbon::parse($exBatch->expiry_date)->startOfDay()->lte(now()->startOfDay());
                            if ($isExExpired) {
                                throw new \InvalidArgumentException("Cannot exchange with expired batch {$exBatch->batch_number}.");
                            }
                            $exBatch->current_stock_base = round((float) $exBatch->current_stock_base - $exBase, 3);
                            if ($exBatch->current_stock_base <= 0) {
                                $exBatch->status = 'depleted';
                            }
                            $exBatch->save();
                        }

                        PharmacySaleItem::create([
                            'id' => (string) Str::uuid(),
                            'pharmacy_sale_id' => $exSale->id,
                            'medicine_id' => $exItem['medicine_id'],
                            'batch_id' => $exBatchId,
                            'medicine_name' => $exItem['medicine_name'],
                            'batch_number' => $exBatchId ? (PharmacyBatch::find($exBatchId)?->batch_number ?? null) : null,
                            'expiry_date' => $exBatchId ? (PharmacyBatch::find($exBatchId)?->expiry_date ?? null) : null,
                            'unit_name' => $exItem['unit_name'] ?? 'Unit',
                            'quantity' => $exQty,
                            'multiplier_to_base' => $exMult,
                            'base_quantity_deducted' => $exBase,
                            'unit_price' => (float) $exItem['unit_price'],
                            'total_price' => round($exQty * (float) $exItem['unit_price'], 2),
                        ]);
                    }
                }

                DB::table('pharmacy_returns')->insert([
                    'id' => $returnId,
                    'store_id' => $storeId,
                    'pharmacy_sale_id' => $sale->id,
                    'invoice_number' => $sale->invoice_number,
                    'patient_id' => $sale->patient_id,
                    'patient_name' => $sale->patient_name,
                    'action_type' => $actionType,
                    'refund_method' => $refundMethod,
                    'payment_account_id' => $resolvedAccountId,
                    'total_refund_amount' => $totalRefund,
                    'exchange_sale_id' => $exchangeSaleId,
                    'exchange_amount' => $exchangeAmount,
                    'notes' => $validated['notes'] ?? null,
                    'processed_by' => $user?->full_name ?? $user?->name ?? 'Pharmacist',
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                DB::table('pharmacy_return_items')->insert($returnItemRows);

                // Record cash refund payment & balanced accounting reversal
                $cashRefundOut = $actionType === 'refund'
                    ? $totalRefund
                    : ($actionType === 'exchange' ? max(0.0, round($totalRefund - $exchangeAmount, 2)) : 0.0);

                if ($cashRefundOut > 0.005) {
                    DB::table('payments')->insert([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'sale_id' => null,
                        'payment_account_id' => $resolvedAccountId,
                        'amount' => $cashRefundOut,
                        'method' => $refundMethod,
                        'payment_type' => 'pharmacy_refund',
                        'direction' => 'out',
                        'reference' => 'RET-' . $sale->invoice_number,
                        'created_by' => $user?->id,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }

                $creditReduction = $actionType === 'credit' ? $totalRefund : 0.0;
                $accounting = app(AccountingService::class);
                $accounting->postReturnJournal($returnId, $sale->id, [
                    'store_id' => $storeId,
                    'receipt_no' => $sale->invoice_number,
                    'customer_id' => null,
                    'cash_refund' => $cashRefundOut,
                    'credit_reduction' => $creditReduction,
                    'tax_reduction' => 0,
                    'cogs_reversal' => $restoredCogs,
                    'refund_account_id' => $resolvedAccountId,
                    'refund_method' => $refundMethod,
                ], $user?->id ? (string) $user->id : null);

                return [
                    'return_id' => $returnId,
                    'invoice_number' => $sale->invoice_number,
                    'action_type' => $actionType,
                    'total_refund_amount' => $totalRefund,
                    'exchange_amount' => $exchangeAmount,
                    'items' => $returnItemRows,
                ];
            });

            return response()->json(['success' => true] + $result, 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage(), 'message' => $e->getMessage()], 422);
        }
    }
}

