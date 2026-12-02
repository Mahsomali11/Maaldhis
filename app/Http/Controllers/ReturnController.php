<?php

namespace App\Http\Controllers;

use App\Services\PharmacySaleService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ReturnController extends Controller
{
    public function processReturn(Request $request)
    {
        $request->validate([
            'saleId' => 'required',
            'items' => 'required|array|min:1',
            'items.*.item_id' => 'required',
            'items.*.sale_item_id' => 'required',
            'items.*.quantity' => 'required|numeric|min:0.001',
            'items.*.amount' => 'required|numeric|min:0',
            'refundMethod' => 'required|string',
            'paymentAccountId' => 'nullable|string',
            'payment_account_id' => 'nullable|string',
            'storeId' => 'required',
        ]);

        $userId = $request->user()->id;
        $requestedAccountId = $request->input('paymentAccountId') ?? $request->input('payment_account_id');

        try {
            DB::beginTransaction();

            $totalReturnItemsAmount = round((float) array_reduce($request->items, function ($sum, $i) {
                return $sum + (float) ($i['amount'] ?? 0);
            }, 0), 2);

            // Deduplicate identical retries via client X-Idempotency-Key (never block distinct sequential returns)
            $idempotencyKey = trim((string) $request->header('X-Idempotency-Key', ''));
            if ($idempotencyKey !== '' && !Cache::add('return_idemp_' . sha1($userId . '|' . $idempotencyKey), true, now()->addMinutes(5))) {
                DB::rollBack();
                $existingReturn = DB::table('returns')
                    ->where('store_id', $request->storeId)
                    ->where('sale_id', $request->saleId)
                    ->orderByDesc('created_at')
                    ->first();
                \Illuminate\Support\Facades\Log::info("ReturnController: Deduplicated idempotent return for sale {$request->saleId}");
                return response()->json(['success' => true, 'return_id' => $existingReturn?->id]);
            }

            $sale = DB::table('sales')
                ->where('id', $request->saleId)
                ->where('store_id', $request->storeId)
                ->lockForUpdate()
                ->first();
            if (!$sale) {
                DB::rollBack();
                return response()->json(['message' => 'Sale not found for this store.'], 404);
            }

            // Preload items & sale_items in bulk to eliminate N+1 queries
            $itemIds = array_values(array_unique(array_column($request->items, 'item_id')));
            $saleItemIds = array_values(array_unique(array_column($request->items, 'sale_item_id')));
            $itemsMap = empty($itemIds) ? collect() : DB::table('items')->whereIn('id', $itemIds)->get()->keyBy('id');
            $saleItemsMap = empty($saleItemIds) ? collect() : DB::table('sale_items')->whereIn('id', $saleItemIds)->get()->keyBy('id');

            $returnId = (string) Str::uuid();
            $returnItemRows = [];
            $validatedSubtotalReturn = 0.0;
            $cogsReversal = 0.0;

            foreach ($request->items as $i) {
                $saleItem = $saleItemsMap->get($i['sale_item_id']);
                $maxQty = $saleItem ? (float) $saleItem->quantity : (float) $i['quantity'];
                $retQty = min($maxQty, max(0.0, (float) $i['quantity']));
                if ($retQty <= 0) {
                    continue;
                }

                $lineAmount = round((float) ($i['amount'] ?? 0), 2);
                if ($saleItem && (float) $saleItem->quantity > 0) {
                    $maxLineAmt = (float) $saleItem->line_total;
                    if ($lineAmount > $maxLineAmt) {
                        $lineAmount = $maxLineAmt;
                    }
                }
                $validatedSubtotalReturn += $lineAmount;

                $item = $itemsMap->get($i['item_id']);
                $factor = 1.0;
                if ($saleItem) {
                    if (isset($saleItem->conversion_factor) && (float) $saleItem->conversion_factor > 0) {
                        $factor = (float) $saleItem->conversion_factor;
                    } elseif (isset($saleItem->deducted_base_quantity) && (float) $saleItem->quantity > 0) {
                        $factor = (float) $saleItem->deducted_base_quantity / (float) $saleItem->quantity;
                    } elseif ($item && !empty($item->wholesale_unit) && (float) ($item->conversion_factor ?? 1) > 1.0) {
                        $suffix = '[' . trim((string) $item->wholesale_unit) . ']';
                        if (str_ends_with(trim((string) ($saleItem->item_name ?? '')), $suffix)) {
                            $factor = (float) $item->conversion_factor;
                        }
                    }
                }
                $restoredBaseQty = round($retQty * $factor, 3);

                $returnItemRows[] = [
                    'id' => (string) Str::uuid(),
                    'return_id' => $returnId,
                    'sale_item_id' => $i['sale_item_id'],
                    'item_id' => $i['item_id'],
                    'quantity' => $retQty,
                    'restored_base_quantity' => $restoredBaseQty,
                    'amount' => $lineAmount,
                    'created_at' => now(),
                    'updated_at' => now(),
                ];

                // Restore Inventory strictly for physical products (in exact base units)
                if ($item && ($item->type ?? 'product') === 'product') {
                    DB::table('items')
                        ->where('id', $i['item_id'])
                        ->increment('quantity', $restoredBaseQty);
                    $unitCost = (float) ($saleItem?->cost_price ?? ((float) ($item->cost_price ?? 0) * $factor));
                    $cogsReversal += round($unitCost * $retQty, 2);
                }

                // Adjust Sale Item (including remaining deducted_base_quantity)
                if ($saleItem) {
                    $newQty = max(0, round((float) $saleItem->quantity - $retQty, 3));
                    $prevBaseQty = isset($saleItem->deducted_base_quantity)
                        ? (float) $saleItem->deducted_base_quantity
                        : round((float) $saleItem->quantity * $factor, 3);
                    $newBaseQty = max(0, round($prevBaseQty - $restoredBaseQty, 3));
                    $newLineTotal = $newQty <= 0 ? 0.0 : max(0, round((float) $saleItem->line_total - $lineAmount, 2));
                    DB::table('sale_items')
                        ->where('id', $i['sale_item_id'])
                        ->update([
                            'quantity' => $newQty,
                            'deducted_base_quantity' => $newBaseQty,
                            'line_total' => $newLineTotal,
                            'updated_at' => now(),
                        ]);
                }
            }

            $validatedSubtotalReturn = round($validatedSubtotalReturn ?: $totalReturnItemsAmount, 2);

            // Recompute sale financial totals & proportional tax
            $oldSubtotal = max(0.0, (float) $sale->subtotal);
            $oldDiscount = max(0.0, (float) ($sale->discount ?? 0));
            $oldTax = max(0.0, (float) ($sale->tax ?? 0));
            $oldTotal = max(0.0, (float) $sale->total);
            $oldPaid = max(0.0, (float) ($sale->paid_amount ?? 0));
            $oldOutstanding = max(0.0, (float) ($sale->outstanding_amount ?? 0));

            $remainingItemsQty = (float) DB::table('sale_items')->where('sale_id', $sale->id)->sum('quantity');
            $isFullReturn = $remainingItemsQty <= 0.0001;

            if ($isFullReturn) {
                $newSubtotal = 0.0;
                $taxReduction = $oldTax;
                $newTax = 0.0;
                $newTotal = 0.0;
                $status = 'returned';
            } else {
                $effectiveSubReturn = min($oldSubtotal, $validatedSubtotalReturn);
                $newSubtotal = max(0.0, round($oldSubtotal - $effectiveSubReturn, 2));
                $taxRatio = $oldSubtotal > 0 ? min(1.0, $effectiveSubReturn / $oldSubtotal) : 0.0;
                $taxReduction = $oldTax > 0 ? round($oldTax * $taxRatio, 2) : 0.0;
                $newTax = max(0.0, round($oldTax - $taxReduction, 2));
                $newTotal = max(0.0, round($newSubtotal - $oldDiscount + $newTax, 2));
                $status = $sale->status;
            }

            $totalReturnGross = max(0.0, round($oldTotal - $newTotal, 2));

            // 1. Reduce unpaid credit/debt FIRST before computing any cash refund outflow
            $creditReduction = min($oldOutstanding, $totalReturnGross);
            $newOutstanding = max(0.0, round($oldOutstanding - $creditReduction, 2));

            $remainingRefundAfterCredit = max(0.0, round($totalReturnGross - $creditReduction, 2));
            $cashRefundAmount = min($oldPaid, $remainingRefundAfterCredit);
            $newPaid = max(0.0, round($oldPaid - $cashRefundAmount, 2));

            // 2. Record Return header & Return items
            $resolvedRefundAccountId = null;
            $resolvedMethod = 'credit_adjustment';
            if ($cashRefundAmount > 0) {
                $resolvedRefundAccountId = PharmacySaleService::resolvePaymentAccountId(
                    (string) $request->storeId,
                    $requestedAccountId ?: ($sale->payment_account_id ? (string) $sale->payment_account_id : null),
                    $request->refundMethod
                );
                $resolvedMethod = PharmacySaleService::normalizePaymentMethod($request->refundMethod);
            }

            DB::table('returns')->insert([
                'id' => $returnId,
                'store_id' => $request->storeId,
                'sale_id' => $request->saleId,
                'processed_by' => $userId,
                'refund_method' => $cashRefundAmount > 0 ? $resolvedMethod : 'credit_adjustment',
                'refund_amount' => $cashRefundAmount,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            if (!empty($returnItemRows)) {
                DB::table('return_items')->insert($returnItemRows);
            }

            // 3. Update Sale amounts (including proportional tax & outstanding_amount)
            DB::table('sales')
                ->where('id', $request->saleId)
                ->update([
                    'subtotal' => $newSubtotal,
                    'tax' => $newTax,
                    'total' => $newTotal,
                    'paid_amount' => $newPaid,
                    'outstanding_amount' => $newOutstanding,
                    'status' => $status,
                    'updated_at' => now(),
                ]);

            // 4. Only post a refund outflow payment row when actual paid money is refunded
            if ($cashRefundAmount > 0) {
                DB::table('payments')->insert([
                    'id' => (string) Str::uuid(),
                    'store_id' => $request->storeId,
                    'sale_id' => $request->saleId,
                    'customer_id' => $sale->customer_id,
                    'payment_type' => 'return',
                    'direction' => 'out',
                    'method' => $resolvedMethod,
                    'payment_account_id' => $resolvedRefundAccountId,
                    'amount' => $cashRefundAmount,
                    'reference' => 'REFUND-' . substr($returnId, 0, 8),
                    'created_by' => $userId,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            // 5. Adjust linked customer_debts on credit/mixed returns
            if ($creditReduction > 0) {
                $debts = DB::table('customer_debts')
                    ->where('sale_id', $request->saleId)
                    ->orderByDesc('created_at')
                    ->get();

                $remainingDebtReduction = $creditReduction;
                foreach ($debts as $debt) {
                    if ($remainingDebtReduction <= 0.0001) {
                        break;
                    }
                    $curBal = max(0.0, (float) $debt->balance_amount);
                    if ($curBal <= 0) {
                        continue;
                    }
                    $deduct = min($curBal, $remainingDebtReduction);
                    $newBalance = max(0.0, round($curBal - $deduct, 2));
                    $newOriginal = max(0.0, round((float) $debt->original_amount - $deduct, 2));
                    $debtStatus = $newBalance <= 0.005 ? 'paid' : ($newBalance < $newOriginal ? 'partial' : 'open');

                    DB::table('customer_debts')
                        ->where('id', $debt->id)
                        ->update([
                            'original_amount' => $newOriginal,
                            'balance_amount' => $newBalance,
                            'status' => $debtStatus,
                            'updated_at' => now(),
                        ]);

                    $remainingDebtReduction = round($remainingDebtReduction - $deduct, 2);
                }
            }

            // 6. Post balanced double-entry journal for return revenue/tax/AR/cash + physical inventory restoration
            app(\App\Services\AccountingService::class)->postReturnJournal(
                $returnId,
                (string) $request->saleId,
                [
                    'store_id' => (string) $request->storeId,
                    'subtotal_return' => $validatedSubtotalReturn,
                    'tax_reduction' => $taxReduction,
                    'credit_reduction' => $creditReduction,
                    'cash_refund' => $cashRefundAmount,
                    'refund_account_id' => $resolvedRefundAccountId,
                    'refund_method' => $resolvedMethod,
                    'cogs_reversal' => round($cogsReversal, 2),
                    'customer_id' => $sale->customer_id,
                    'receipt_no' => $sale->receipt_no ?? $request->saleId,
                ],
                $userId
            );

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Return processed successfully',
                'return_id' => $returnId,
                'return_value' => $totalReturnGross,
                'tax_adjusted' => $taxReduction,
                'credit_reduced' => $creditReduction,
                'cash_refunded' => $cashRefundAmount,
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['message' => 'Failed to process return: ' . $e->getMessage()], 500);
        }
    }
}
