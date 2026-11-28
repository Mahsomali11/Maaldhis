<?php

namespace App\Http\Controllers;

use App\Models\Item;
use App\Models\StaffAccount;
use App\Models\StockTransfer;
use App\Models\StockTransferItem;
use App\Models\Store;
use App\Support\PerformanceCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class StockTransferController extends Controller
{
    /**
     * Check if the authenticated user belongs to the given store (owner, active staff, or platform admin).
     */
    protected function userHasStoreAccess($user, string $storeId): bool
    {
        if (!$user) {
            return false;
        }
        $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
        if (!empty($ctx['is_admin'])) {
            return true;
        }
        if (in_array($storeId, $ctx['owned_store_ids'] ?? [], true) || Store::where('id', $storeId)->where('owner_user_id', $user->id)->exists()) {
            return true;
        }
        if (!empty($ctx['staff_roles_by_store'][$storeId])) {
            return true;
        }
        return StaffAccount::where('store_id', $storeId)
            ->where('is_active', true)
            ->where(function ($q) use ($user) {
                $q->where('user_id', $user->id)->orWhere('email', $user->email);
            })
            ->exists();
    }

    /**
     * Return transfer metadata and line items with product details.
     */
    public function details(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        $transfer = StockTransfer::withoutGlobalScopes()->find($id);
        if (!$transfer) {
            return response()->json(['error' => 'Stock transfer not found.'], 404);
        }

        if (!$this->userHasStoreAccess($user, (string) $transfer->source_store_id)
            && !$this->userHasStoreAccess($user, (string) $transfer->destination_store_id)) {
            return response()->json(['error' => 'Forbidden: You do not have access to this transfer.'], 403);
        }

        $items = StockTransferItem::where('stock_transfer_id', $transfer->id)
            ->leftJoin('items', 'stock_transfer_items.item_id', '=', 'items.id')
            ->select(
                'stock_transfer_items.id',
                'stock_transfer_items.item_id',
                'stock_transfer_items.quantity',
                'items.name as item_name',
                'items.item_code',
                'items.barcode',
                'items.cost_price',
                'items.sell_price',
                'items.quantity as source_current_qty'
            )
            ->get();

        return response()->json([
            'transfer' => $transfer,
            'items' => $items,
        ]);
    }

    /**
     * Atomically accept and complete a pending transfer from the destination store.
     */
    public function accept(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        try {
            $result = DB::transaction(function () use ($user, $id) {
                $transfer = StockTransfer::withoutGlobalScopes()->where('id', $id)->lockForUpdate()->first();
                if (!$transfer) {
                    return ['status' => 404, 'body' => ['error' => 'Stock transfer not found.']];
                }

                if (!$this->userHasStoreAccess($user, (string) $transfer->destination_store_id)) {
                    return ['status' => 403, 'body' => ['error' => 'Forbidden: Only the destination store can accept this transfer.']];
                }

                if (strtolower((string) $transfer->status) !== 'pending') {
                    return ['status' => 422, 'body' => ['error' => "Transfer has already been {$transfer->status} and cannot be completed again."]];
                }

                $transferItems = StockTransferItem::where('stock_transfer_id', $transfer->id)->get();
                if ($transferItems->isEmpty()) {
                    return ['status' => 422, 'body' => ['error' => 'Cannot complete a transfer with no items.']];
                }

                foreach ($transferItems as $ti) {
                    $qty = (float) $ti->quantity;
                    if ($qty <= 0) {
                        continue;
                    }

                    $sourceItem = Item::where('store_id', $transfer->source_store_id)
                        ->where('id', $ti->item_id)
                        ->lockForUpdate()
                        ->first();

                    if (!$sourceItem) {
                        throw new \RuntimeException("Source item {$ti->item_id} no longer exists in the source store.");
                    }

                    if ((float) $sourceItem->quantity < $qty) {
                        throw new \RuntimeException("Insufficient stock for \"{$sourceItem->name}\" in source store (available: {$sourceItem->quantity}, required: {$qty}).");
                    }

                    // Deduct from source store
                    $sourceItem->quantity = (float) $sourceItem->quantity - $qty;
                    $sourceItem->save();

                    // Match destination store item by barcode, item_code, or exact name
                    $destQuery = Item::where('store_id', $transfer->destination_store_id)->lockForUpdate();
                    $destItem = null;
                    if (!empty($sourceItem->barcode)) {
                        $destItem = (clone $destQuery)->where('barcode', $sourceItem->barcode)->first();
                    }
                    if (!$destItem && !empty($sourceItem->item_code)) {
                        $destItem = (clone $destQuery)->where('item_code', $sourceItem->item_code)->first();
                    }
                    if (!$destItem) {
                        $destItem = (clone $destQuery)
                            ->whereRaw('LOWER(name) = ?', [strtolower(trim((string) $sourceItem->name))])
                            ->first();
                    }

                    if ($destItem) {
                        $destItem->quantity = (float) $destItem->quantity + $qty;
                        $destItem->save();
                    } else {
                        $destCount = Item::where('store_id', $transfer->destination_store_id)->count();
                        $newCode = !empty($sourceItem->item_code)
                            ? $sourceItem->item_code
                            : '#' . str_pad((string) ($destCount + 1), 3, '0', STR_PAD_LEFT);

                        Item::create([
                            'id' => (string) Str::uuid(),
                            'store_id' => $transfer->destination_store_id,
                            'item_code' => $newCode,
                            'name' => $sourceItem->name,
                            'type' => $sourceItem->type ?? 'product',
                            'barcode' => $sourceItem->barcode,
                            'cost_price' => $sourceItem->cost_price ?? 0,
                            'sell_price' => $sourceItem->sell_price ?? 0,
                            'quantity' => $qty,
                            'low_stock_threshold' => $sourceItem->low_stock_threshold ?? 5,
                            'is_active' => true,
                            'category' => $sourceItem->category,
                            'image_path' => $sourceItem->image_path,
                            'allow_decimal_qty' => (bool) ($sourceItem->allow_decimal_qty ?? false),
                            'base_unit' => $sourceItem->base_unit ?? 'pcs',
                            'wholesale_unit' => $sourceItem->wholesale_unit,
                            'conversion_factor' => $sourceItem->conversion_factor ?? 1,
                            'wholesale_price' => $sourceItem->wholesale_price,
                            'retail_price' => $sourceItem->retail_price,
                        ]);
                    }
                }

                $transfer->status = 'completed';
                $transfer->approved_by = $user->id;
                $transfer->received_by = $user->id;
                $transfer->completed_at = now();
                $transfer->save();

                return ['status' => 200, 'body' => ['success' => true, 'transfer' => $transfer->fresh()]];
            });

            return response()->json($result['body'], $result['status']);
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }
    }

    /**
     * Reject a pending transfer from the destination store.
     */
    public function reject(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $result = DB::transaction(function () use ($user, $id, $request) {
            $transfer = StockTransfer::withoutGlobalScopes()->where('id', $id)->lockForUpdate()->first();
            if (!$transfer) {
                return ['status' => 404, 'body' => ['error' => 'Stock transfer not found.']];
            }

            if (!$this->userHasStoreAccess($user, (string) $transfer->destination_store_id)) {
                return ['status' => 403, 'body' => ['error' => 'Forbidden: Only the destination store can reject this transfer.']];
            }

            if (strtolower((string) $transfer->status) !== 'pending') {
                return ['status' => 422, 'body' => ['error' => "Transfer has already been {$transfer->status}."]];
            }

            $transfer->status = 'rejected';
            $transfer->approved_by = $user->id;
            $transfer->rejected_at = now();
            $transfer->rejection_reason = trim((string) $request->input('reason', '')) ?: null;
            $transfer->save();

            return ['status' => 200, 'body' => ['success' => true, 'transfer' => $transfer->fresh()]];
        });

        return response()->json($result['body'], $result['status']);
    }
}

