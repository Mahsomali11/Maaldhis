<?php

namespace App\Http\Controllers;

use App\Models\Item;
use App\Models\Store;
use App\Services\AccountingService;
use App\Support\PerformanceCache;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class StockReportController extends Controller
{
    /**
     * Compute Stock Valuation Report as of a given date (live for today/future, reconstructed for past dates).
     */
    public function index(Request $request)
    {
        $storeId = $request->query('store_id')
            ?? $request->input('store_id')
            ?? \App\Support\StoreAccessHelper::resolveActiveStore($request)?->id;

        if (!$storeId || !Store::where('id', $storeId)->exists()) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $todayStr = now()->toDateString();
        $rawDate = trim((string) $request->query('date', $todayStr));
        try {
            $selectedDate = Carbon::parse($rawDate)->toDateString();
        } catch (\Throwable $e) {
            $selectedDate = $todayStr;
        }

        $items = Item::where('store_id', $storeId)
            ->where('type', 'product')
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        $isHistorical = $selectedDate < $todayStr;
        $deltasAfterCutoff = [];
        $itemsWithPreCutoffActivity = [];
        $movementsReversedCount = 0;

        if ($isHistorical) {
            $cutoff = Carbon::parse($selectedDate)->endOfDay()->format('Y-m-d H:i:s');

            // 1. Sales after cutoff (deducted stock -> add back to reconstruct as-of qty)
            if (Schema::hasTable('sales') && Schema::hasTable('sale_items')) {
                $hasDeductedBase = Schema::hasColumn('sale_items', 'deducted_base_quantity');
                $hasConvFactor = Schema::hasColumn('sale_items', 'conversion_factor');
                $qtyExpr = $hasDeductedBase
                    ? ($hasConvFactor
                        ? 'COALESCE(si.deducted_base_quantity, si.quantity * COALESCE(si.conversion_factor, 1))'
                        : 'COALESCE(si.deducted_base_quantity, si.quantity)')
                    : 'si.quantity';

                $salesAfter = DB::table('sale_items as si')
                    ->join('sales as s', 's.id', '=', 'si.sale_id')
                    ->where('s.store_id', $storeId)
                    ->where('s.sold_at', '>', $cutoff)
                    ->whereNotIn('s.status', ['voided', 'cancelled'])
                    ->select('si.item_id', DB::raw("SUM({$qtyExpr}) as total_qty"))
                    ->groupBy('si.item_id')
                    ->get();

                foreach ($salesAfter as $row) {
                    if (!$row->item_id) continue;
                    $qty = (float) $row->total_qty;
                    $deltasAfterCutoff[$row->item_id] = ($deltasAfterCutoff[$row->item_id] ?? 0.0) - $qty;
                    $movementsReversedCount++;
                }

                // Track items that have sales on or before cutoff
                $salesBeforeIds = DB::table('sale_items as si')
                    ->join('sales as s', 's.id', '=', 'si.sale_id')
                    ->where('s.store_id', $storeId)
                    ->where('s.sold_at', '<=', $cutoff)
                    ->whereNotNull('si.item_id')
                    ->distinct()
                    ->pluck('si.item_id');
                foreach ($salesBeforeIds as $iid) {
                    $itemsWithPreCutoffActivity[$iid] = true;
                }
            }

            // 2. Returns after cutoff whose original sale happened on or before cutoff
            //    (restored stock -> subtract to reconstruct as-of qty)
            if (Schema::hasTable('returns') && Schema::hasTable('return_items') && Schema::hasTable('sales')) {
                $hasRestoredBase = Schema::hasColumn('return_items', 'restored_base_quantity');
                $hasSaleConv = Schema::hasColumn('sale_items', 'conversion_factor');
                $retQtyExpr = $hasRestoredBase
                    ? ($hasSaleConv
                        ? 'COALESCE(ri.restored_base_quantity, ri.quantity * COALESCE(si.conversion_factor, 1))'
                        : 'COALESCE(ri.restored_base_quantity, ri.quantity)')
                    : 'ri.quantity';

                $returnsAfter = DB::table('return_items as ri')
                    ->join('returns as r', 'r.id', '=', 'ri.return_id')
                    ->join('sales as s', 's.id', '=', 'r.sale_id')
                    ->leftJoin('sale_items as si', 'si.id', '=', 'ri.sale_item_id')
                    ->where('r.store_id', $storeId)
                    ->where('r.created_at', '>', $cutoff)
                    ->where('s.sold_at', '<=', $cutoff)
                    ->select('ri.item_id', DB::raw("SUM({$retQtyExpr}) as total_qty"))
                    ->groupBy('ri.item_id')
                    ->get();

                foreach ($returnsAfter as $row) {
                    if (!$row->item_id) continue;
                    $qty = (float) $row->total_qty;
                    $deltasAfterCutoff[$row->item_id] = ($deltasAfterCutoff[$row->item_id] ?? 0.0) + $qty;
                    $movementsReversedCount++;
                }
            }

            // 3. Purchases after cutoff (added stock -> subtract to reconstruct as-of qty)
            if (Schema::hasTable('purchases') && Schema::hasTable('purchase_items')) {
                $hasBaseQty = Schema::hasColumn('purchase_items', 'base_quantity');
                $hasPurchaseDate = Schema::hasColumn('purchases', 'purchase_date');
                $qtyExpr = $hasBaseQty
                    ? 'COALESCE(pi.base_quantity, pi.quantity)'
                    : 'pi.quantity';
                $dateExpr = $hasPurchaseDate
                    ? 'COALESCE(p.purchase_date, p.created_at)'
                    : 'p.created_at';

                $purchasesAfter = DB::table('purchase_items as pi')
                    ->join('purchases as p', 'p.id', '=', 'pi.purchase_id')
                    ->where('p.store_id', $storeId)
                    ->whereRaw("{$dateExpr} > ?", [$cutoff])
                    ->whereNotIn('p.status', ['returned', 'cancelled', 'voided'])
                    ->select('pi.item_id', DB::raw("SUM({$qtyExpr}) as total_qty"))
                    ->groupBy('pi.item_id')
                    ->get();

                foreach ($purchasesAfter as $row) {
                    if (!$row->item_id) continue;
                    $qty = (float) $row->total_qty;
                    $deltasAfterCutoff[$row->item_id] = ($deltasAfterCutoff[$row->item_id] ?? 0.0) + $qty;
                    $movementsReversedCount++;
                }

                $purchasesBeforeIds = DB::table('purchase_items as pi')
                    ->join('purchases as p', 'p.id', '=', 'pi.purchase_id')
                    ->where('p.store_id', $storeId)
                    ->whereRaw("{$dateExpr} <= ?", [$cutoff])
                    ->whereNotNull('pi.item_id')
                    ->distinct()
                    ->pluck('pi.item_id');
                foreach ($purchasesBeforeIds as $iid) {
                    $itemsWithPreCutoffActivity[$iid] = true;
                }
            }

            // 4. Stock transfers after cutoff
            if (Schema::hasTable('stock_transfers') && Schema::hasTable('stock_transfer_items')) {
                $outTransfers = DB::table('stock_transfer_items as sti')
                    ->join('stock_transfers as st', 'st.id', '=', 'sti.stock_transfer_id')
                    ->where('st.source_store_id', $storeId)
                    ->where('st.created_at', '>', $cutoff)
                    ->whereNotIn('st.status', ['cancelled', 'rejected'])
                    ->select('sti.item_id', DB::raw('SUM(sti.quantity) as total_qty'))
                    ->groupBy('sti.item_id')
                    ->get();

                foreach ($outTransfers as $row) {
                    if (!$row->item_id) continue;
                    $deltasAfterCutoff[$row->item_id] = ($deltasAfterCutoff[$row->item_id] ?? 0.0) - (float) $row->total_qty;
                    $movementsReversedCount++;
                }

                $inTransfers = DB::table('stock_transfer_items as sti')
                    ->join('stock_transfers as st', 'st.id', '=', 'sti.stock_transfer_id')
                    ->where('st.destination_store_id', $storeId)
                    ->where('st.created_at', '>', $cutoff)
                    ->whereNotIn('st.status', ['cancelled', 'rejected'])
                    ->select('sti.item_id', DB::raw('SUM(sti.quantity) as total_qty'))
                    ->groupBy('sti.item_id')
                    ->get();

                foreach ($inTransfers as $row) {
                    if (!$row->item_id) continue;
                    $deltasAfterCutoff[$row->item_id] = ($deltasAfterCutoff[$row->item_id] ?? 0.0) + (float) $row->total_qty;
                    $movementsReversedCount++;
                }
            }
        }

        $reportItems = [];
        $totalCost = 0.0;
        $totalValue = 0.0;
        $cutoffCarbon = Carbon::parse($selectedDate)->endOfDay();

        foreach ($items as $item) {
            $currentQty = (float) $item->quantity;
            $costPrice = (float) $item->cost_price;
            $sellPrice = (float) $item->sell_price;

            if (!$isHistorical) {
                $asOfQty = $currentQty;
            } else {
                $createdAt = $item->created_at ? Carbon::parse($item->created_at) : null;
                $hasPreActivity = !empty($itemsWithPreCutoffActivity[$item->id]);

                if ($createdAt && $createdAt->gt($cutoffCarbon) && !$hasPreActivity) {
                    // Item was created after the selected historical date with no prior activity
                    $asOfQty = 0.0;
                } else {
                    $netDelta = (float) ($deltasAfterCutoff[$item->id] ?? 0.0);
                    $asOfQty = max(0.0, round($currentQty - $netDelta, 3));
                }
            }

            $lineCost = round($asOfQty * $costPrice, 2);
            $lineValue = round($asOfQty * $sellPrice, 2);
            $totalCost += $lineCost;
            $totalValue += $lineValue;

            if ($isHistorical && $asOfQty <= 0 && $item->created_at && Carbon::parse($item->created_at)->gt($cutoffCarbon)) {
                continue;
            }

            $reportItems[] = [
                'id' => $item->id,
                'name' => $item->name,
                'item_code' => $item->item_code,
                'quantity' => $asOfQty,
                'cost_price' => $costPrice,
                'sell_price' => $sellPrice,
                'low_stock_threshold' => (float) ($item->low_stock_threshold ?? 5),
                'total_cost' => $lineCost,
                'total_value' => $lineValue,
            ];
        }

        $totalCost = round($totalCost, 2);
        $totalValue = round($totalValue, 2);

        return response()->json([
            'store_id' => $storeId,
            'date' => $selectedDate,
            'is_historical' => $isHistorical,
            'movements_reversed_count' => $movementsReversedCount,
            'total_inventory_cost' => $totalCost,
            'total_inventory_value' => $totalValue,
            'total_potential_profit' => round($totalValue - $totalCost, 2),
            'products_count' => count($reportItems),
            'items' => $reportItems,
        ]);
    }

    private function canAccessStore(Request $request, string $storeId): bool
    {
        $user = $request->user();
        if (!$user) {
            return true;
        }
        $access = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
        return !empty($access['is_admin'])
            || in_array($storeId, $access['owned_store_ids'] ?? [], true)
            || !empty($access['staff_roles_by_store'][$storeId])
            || ((string) ($access['assigned_store_id'] ?? '') === $storeId);
    }

    /**
     * Inventory Valuation & Slow-Moving / Dead-Stock summary (30 / 60 / 90 days) for active store.
     */
    public function valuationAndDeadStock(Request $request)
    {
        $storeId = (string) ($request->query('store_id')
            ?? $request->input('store_id')
            ?? \App\Support\StoreAccessHelper::resolveActiveStore($request)?->id
            ?? '');

        if ($storeId === '' || !Store::where('id', $storeId)->exists()) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }
        if (!$this->canAccessStore($request, $storeId)) {
            return response()->json(['error' => 'Unauthorized access to this store.'], 403);
        }

        $items = Item::where('store_id', $storeId)
            ->where('type', 'product')
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        $lastSaleByItem = DB::table('sale_items as si')
            ->join('sales as s', 's.id', '=', 'si.sale_id')
            ->where('s.store_id', $storeId)
            ->whereNotIn('s.status', ['voided', 'cancelled'])
            ->select('si.item_id', DB::raw('MAX(COALESCE(s.sold_at, s.created_at)) as last_sold_at'))
            ->groupBy('si.item_id')
            ->pluck('last_sold_at', 'si.item_id');

        $now = now();
        $totalCostValue = 0.0;
        $totalRetailValue = 0.0;
        $totalWholesaleValue = 0.0;
        $rows = [];

        foreach ($items as $it) {
            $qty = max(0.0, (float) $it->quantity);
            $costPrice = max(0.0, (float) ($it->cost_price ?? 0));
            $retailPrice = max(0.0, (float) ($it->retail_price ?? $it->sell_price ?? 0));
            $factor = max(1.0, (float) ($it->conversion_factor ?? 1));
            $wholesaleUnitPrice = ($it->wholesale_unit && (float) ($it->wholesale_price ?? 0) > 0)
                ? ((float) $it->wholesale_price / $factor)
                : $retailPrice;

            $lineCost = round($qty * $costPrice, 2);
            $lineRetail = round($qty * $retailPrice, 2);
            $lineWholesale = round($qty * $wholesaleUnitPrice, 2);

            $totalCostValue += $lineCost;
            $totalRetailValue += $lineRetail;
            $totalWholesaleValue += $lineWholesale;

            $rawLastSold = $lastSaleByItem[$it->id] ?? null;
            $refDate = $rawLastSold ? Carbon::parse($rawLastSold) : ($it->created_at ? Carbon::parse($it->created_at) : $now);
            $daysSinceActivity = max(0, (int) $refDate->diffInDays($now));

            $rows[] = [
                'id' => $it->id,
                'name' => $it->name,
                'item_code' => $it->item_code,
                'base_unit' => $it->base_unit ?: 'Piece',
                'wholesale_unit' => $it->wholesale_unit,
                'quantity' => $qty,
                'cost_price' => $costPrice,
                'retail_price' => $retailPrice,
                'wholesale_price' => $it->wholesale_price,
                'cost_value' => $lineCost,
                'retail_value' => $lineRetail,
                'wholesale_value' => $lineWholesale,
                'projected_profit' => round($lineRetail - $lineCost, 2),
                'last_sold_at' => $rawLastSold,
                'days_without_sale' => $daysSinceActivity,
                'never_sold' => !$rawLastSold,
            ];
        }

        $totalCostValue = round($totalCostValue, 2);
        $totalRetailValue = round($totalRetailValue, 2);
        $totalWholesaleValue = round($totalWholesaleValue, 2);

        return response()->json([
            'success' => true,
            'store_id' => $storeId,
            'summary' => [
                'total_cost_value' => $totalCostValue,
                'total_retail_value' => $totalRetailValue,
                'total_wholesale_value' => $totalWholesaleValue,
                'projected_profit' => round($totalRetailValue - $totalCostValue, 2),
                'dead_30_count' => count(array_filter($rows, fn ($r) => $r['quantity'] > 0 && $r['days_without_sale'] >= 30)),
                'dead_60_count' => count(array_filter($rows, fn ($r) => $r['quantity'] > 0 && $r['days_without_sale'] >= 60)),
                'dead_90_count' => count(array_filter($rows, fn ($r) => $r['quantity'] > 0 && $r['days_without_sale'] >= 90)),
            ],
            'items' => $rows,
        ]);
    }

    /**
     * List physical stock reconciliations for the active store.
     */
    public function listReconciliations(Request $request)
    {
        $storeId = (string) ($request->query('store_id')
            ?? \App\Support\StoreAccessHelper::resolveActiveStore($request)?->id
            ?? '');

        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required.'], 422);
        }
        if (!$this->canAccessStore($request, $storeId)) {
            return response()->json(['error' => 'Unauthorized access to this store.'], 403);
        }

        $records = DB::table('item_stock_reconciliations')
            ->where('store_id', $storeId)
            ->orderByDesc('created_at')
            ->limit(200)
            ->get();

        return response()->json(['success' => true, 'reconciliations' => $records]);
    }

    /**
     * Record a physical stock count reconciliation for a Retail/Wholesale item
     * and post a balanced inventory adjustment journal entry.
     */
    public function storeReconciliation(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'item_id' => 'required|string',
            'counted_quantity' => 'required|numeric|min:0',
            'reason' => 'required|string|max:120',
            'notes' => 'nullable|string|max:500',
        ]);

        $storeId = (string) $validated['store_id'];
        if (!$this->canAccessStore($request, $storeId)) {
            return response()->json(['error' => 'Unauthorized access to this store.'], 403);
        }

        $user = $request->user();
        $actorId = $user?->id ? (string) $user->id : null;
        $actorName = $user ? ($user->full_name ?? $user->name ?? 'Staff') : 'Staff';

        try {
            $record = DB::transaction(function () use ($validated, $storeId, $actorId, $actorName) {
                $item = Item::where('store_id', $storeId)
                    ->where('id', $validated['item_id'])
                    ->lockForUpdate()
                    ->first();

                if (!$item) {
                    throw new \InvalidArgumentException('Item not found in this store.');
                }

                $systemQty = round((float) $item->quantity, 3);
                $countedQty = round((float) $validated['counted_quantity'], 3);
                $variance = round($countedQty - $systemQty, 3);
                $unitCost = round(max(0.0, (float) ($item->cost_price ?? 0)), 2);
                $valueDelta = round($variance * $unitCost, 2);

                $item->quantity = $countedQty;
                $item->save();

                $reconId = (string) Str::uuid();
                $now = now();
                $row = [
                    'id' => $reconId,
                    'store_id' => $storeId,
                    'item_id' => $item->id,
                    'item_name' => $item->name,
                    'system_quantity' => $systemQty,
                    'counted_quantity' => $countedQty,
                    'variance' => $variance,
                    'unit_cost' => $unitCost,
                    'value_delta' => $valueDelta,
                    'reason' => trim((string) $validated['reason']),
                    'notes' => $validated['notes'] ?? null,
                    'adjusted_by' => $actorName,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
                DB::table('item_stock_reconciliations')->insert($row);

                if (abs($valueDelta) >= 0.005) {
                    app(AccountingService::class)->postInventoryAdjustmentJournal(
                        $storeId,
                        $reconId,
                        $valueDelta,
                        "Stock Reconciliation ({$item->name}): {$row['reason']}",
                        $actorId
                    );
                }

                return $row;
            });

            return response()->json(['success' => true, 'reconciliation' => $record], 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'Failed to save reconciliation: ' . $e->getMessage()], 500);
        }
    }
}

