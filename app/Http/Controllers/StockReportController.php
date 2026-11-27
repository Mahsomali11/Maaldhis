<?php

namespace App\Http\Controllers;

use App\Models\Item;
use App\Models\Store;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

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
                $qtyExpr = $hasDeductedBase
                    ? 'COALESCE(si.deducted_base_quantity, si.quantity)'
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
                $returnsAfter = DB::table('return_items as ri')
                    ->join('returns as r', 'r.id', '=', 'ri.return_id')
                    ->join('sales as s', 's.id', '=', 'r.sale_id')
                    ->where('r.store_id', $storeId)
                    ->where('r.created_at', '>', $cutoff)
                    ->where('s.sold_at', '<=', $cutoff)
                    ->select('ri.item_id', DB::raw('SUM(ri.quantity) as total_qty'))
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
            if (Schema::hasTable('stock_transfers')) {
                $outTransfers = DB::table('stock_transfers')
                    ->where('source_store_id', $storeId)
                    ->where('created_at', '>', $cutoff)
                    ->whereNotIn('status', ['cancelled', 'rejected'])
                    ->select('item_id', DB::raw('SUM(quantity) as total_qty'))
                    ->groupBy('item_id')
                    ->get();

                foreach ($outTransfers as $row) {
                    if (!$row->item_id) continue;
                    $deltasAfterCutoff[$row->item_id] = ($deltasAfterCutoff[$row->item_id] ?? 0.0) - (float) $row->total_qty;
                    $movementsReversedCount++;
                }

                $inTransfers = DB::table('stock_transfers')
                    ->where('destination_store_id', $storeId)
                    ->where('created_at', '>', $cutoff)
                    ->whereNotIn('status', ['cancelled', 'rejected'])
                    ->select('item_id', DB::raw('SUM(quantity) as total_qty'))
                    ->groupBy('item_id')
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
}

