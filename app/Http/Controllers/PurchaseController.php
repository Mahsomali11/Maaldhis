<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use App\Models\Purchase;
use App\Models\PurchaseItem;
use App\Models\Item;
use App\Models\DentalItem;
use App\Models\PharmacyMedicine;
use App\Models\PharmacyUnit;
use App\Models\PharmacyBatch;
use App\Models\Supplier;
use App\Models\Expense;
use App\Models\Store;
use Illuminate\Support\Str;

class PurchaseController extends Controller
{
    private function isDentalStore(?Store $store): bool
    {
        return $store !== null && in_array($store->business_type, ['dental_clinic', 'dental'], true);
    }

    private function isPharmacyStore(?Store $store): bool
    {
        if (!$store || $this->isDentalStore($store)) {
            return false;
        }
        return $store->business_type === 'pharmacy' || !empty($store->has_pharmacy_module);
    }

    private function getStockQty(Item|DentalItem $model): float
    {
        return $model instanceof DentalItem
            ? (float) ($model->stock_quantity ?? 0)
            : (float) ($model->quantity ?? 0);
    }

    private function setStockQty(Item|DentalItem $model, float $qty): void
    {
        if ($model instanceof DentalItem) {
            $model->stock_quantity = $qty;
        } else {
            $model->quantity = $qty;
        }
    }

    /**
     * Load target catalog models cleanly isolated by store type.
     */
    private function loadPurchaseTargetItems(array $itemIds, string $storeId, bool $isDentalStore, bool $allowRetailFallback = false, bool $isPharmacyStore = false)
    {
        $uniqueIds = array_values(array_unique(array_filter($itemIds)));
        if (empty($uniqueIds)) {
            return collect();
        }

        if ($isPharmacyStore) {
            return PharmacyMedicine::where('store_id', $storeId)
                ->whereIn('id', $uniqueIds)
                ->get()
                ->keyBy('id');
        }

        if ($isDentalStore) {
            $dentalItems = DentalItem::where('store_id', $storeId)
                ->whereIn('id', $uniqueIds)
                ->get()
                ->keyBy('id');

            if (!$allowRetailFallback || $dentalItems->count() === count($uniqueIds)) {
                return $dentalItems;
            }

            $missingIds = array_values(array_diff($uniqueIds, $dentalItems->keys()->all()));
            $legacyItems = empty($missingIds)
                ? collect()
                : Item::where('store_id', $storeId)->whereIn('id', $missingIds)->get()->keyBy('id');

            return $dentalItems->union($legacyItems);
        }

        return Item::whereIn('id', $uniqueIds)->get()->keyBy('id');
    }
    private function isUserAdminOrOwner(Request $request, string $storeId): bool
    {
        $user = $request->user() ?? auth()->user();
        if (!$user) {
            return false;
        }

        $access = \App\Support\PerformanceCache::getUserAccessContext((string) $user->id, $user->email);
        if (!empty($access['is_admin']) || !empty($access['is_owner'])) {
            return true;
        }

        $store = Store::find($storeId);
        if ($store && (string) $store->owner_user_id === (string) $user->id) {
            return true;
        }

        return DB::table('staff_accounts')
            ->where('store_id', $storeId)
            ->where('user_id', $user->id)
            ->where('is_active', true)
            ->whereIn('role', ['admin', 'owner'])
            ->exists();
    }

    private function resolvePurchaseItemMeta(PurchaseItem $pi, Item|DentalItem|PharmacyMedicine|null $item, bool $isGroceryStore, bool $isDentalStore = false, bool $isPharmacyStore = false): array
    {
        if ($isPharmacyStore) {
            $factor = max(0.001, (float) ($pi->conversion_factor ?? 1.0));
            $baseUnitName = $item instanceof PharmacyMedicine
                ? (PharmacyUnit::where('medicine_id', $item->id)->where('is_base_unit', true)->value('unit_name') ?: ($item->dosage_form ?: 'Unit'))
                : 'Unit';
            $unitName = $pi->unit_name ?: $baseUnitName;
            $baseQty = $pi->base_quantity !== null && (float) $pi->base_quantity >= 0
                ? round((float) $pi->base_quantity, 3)
                : round(((float) $pi->quantity) * $factor, 3);

            return [
                'unit_type' => $factor > 1 ? 'wholesale' : 'base',
                'unit_name' => $unitName,
                'conversion_factor' => $factor,
                'base_quantity' => $baseQty,
                'base_unit_label' => $baseUnitName,
            ];
        }

        if ($isDentalStore || (!$isGroceryStore && empty($item?->wholesale_unit) && ($pi->unit_type ?? 'base') !== 'wholesale')) {
            $qty = round((float) $pi->quantity, $isDentalStore ? 2 : 0);
            return [
                'unit_type' => 'base',
                'unit_name' => $isDentalStore ? 'Unit' : 'Piece',
                'conversion_factor' => 1.0,
                'base_quantity' => $qty,
                'base_unit_label' => $isDentalStore ? 'Unit' : 'Piece',
            ];
        }

        $baseUnitName = $item?->base_unit ?: 'KG';
        $wholesaleUnitName = $item?->wholesale_unit ? trim((string) $item->wholesale_unit) : '';
        $itemFactor = max(0.001, (float) ($item?->conversion_factor ?? 1.0));

        if ($pi->base_quantity !== null && (float) $pi->base_quantity >= 0 && !empty($pi->unit_type)) {
            $factor = max(0.001, (float) ($pi->conversion_factor ?? ($pi->unit_type === 'wholesale' ? $itemFactor : 1.0)));
            return [
                'unit_type' => $pi->unit_type,
                'unit_name' => $pi->unit_name ?: ($pi->unit_type === 'wholesale' && $wholesaleUnitName ? $wholesaleUnitName : $baseUnitName),
                'conversion_factor' => $factor,
                'base_quantity' => round((float) $pi->base_quantity, 3),
                'base_unit_label' => $baseUnitName,
            ];
        }

        // Heuristic fallback for legacy purchase_items recorded before unit_type/base_quantity columns existed
        $isLegacyWholesale = false;
        if ($wholesaleUnitName !== '' && $itemFactor > 1.0 && $item && (float) $item->cost_price > 0) {
            $expectedWholesaleCost = (float) $item->cost_price * $itemFactor;
            if ((float) $pi->cost_price >= ($expectedWholesaleCost * 0.5)) {
                $isLegacyWholesale = true;
            }
        }

        $factor = $isLegacyWholesale ? $itemFactor : 1.0;
        return [
            'unit_type' => $isLegacyWholesale ? 'wholesale' : 'base',
            'unit_name' => $isLegacyWholesale ? $wholesaleUnitName : $baseUnitName,
            'conversion_factor' => $factor,
            'base_quantity' => round(((float) $pi->quantity) * $factor, 3),
            'base_unit_label' => $baseUnitName,
        ];
    }

    /**
     * Resolve or create/increment a FEFO PharmacyBatch for a received purchase line.
     */
    private function upsertPharmacyBatchForPurchase(
        string $storeId,
        string $medicineId,
        string $batchNumber,
        string $expiryDate,
        float $addedBaseQty,
        float $costPerBaseUnit,
        ?string $supplierId,
        ?string $supplierName,
        string $referenceNo
    ): PharmacyBatch {
        $existingBatch = PharmacyBatch::where('store_id', $storeId)
            ->where('medicine_id', $medicineId)
            ->where('batch_number', $batchNumber)
            ->whereDate('expiry_date', $expiryDate)
            ->whereIn('status', ['active', 'depleted'])
            ->first();

        if ($existingBatch) {
            $prevStock = max(0.0, (float) $existingBatch->current_stock_base);
            $prevCost = max(0.0, (float) $existingBatch->cost_per_base_unit);
            $newStock = round($prevStock + $addedBaseQty, 3);
            $weightedCost = $newStock > 0
                ? (($prevStock * $prevCost) + ($addedBaseQty * $costPerBaseUnit)) / $newStock
                : $costPerBaseUnit;

            $existingBatch->initial_quantity_base = round((float) $existingBatch->initial_quantity_base + $addedBaseQty, 3);
            $existingBatch->current_stock_base = $newStock;
            $existingBatch->cost_per_base_unit = round($weightedCost, 4);
            if ($newStock > 0) {
                $existingBatch->status = 'active';
            }
            if (empty($existingBatch->supplier_id) && $supplierId) {
                $existingBatch->supplier_id = $supplierId;
            }
            if (empty($existingBatch->supplier_name) && $supplierName) {
                $existingBatch->supplier_name = $supplierName;
            }
            $existingBatch->save();
            return $existingBatch;
        }

        return PharmacyBatch::create([
            'id' => (string) Str::uuid(),
            'store_id' => $storeId,
            'medicine_id' => $medicineId,
            'batch_number' => $batchNumber,
            'expiry_date' => $expiryDate,
            'manufacturing_date' => null,
            'initial_quantity_base' => round($addedBaseQty, 3),
            'current_stock_base' => round($addedBaseQty, 3),
            'cost_per_base_unit' => round($costPerBaseUnit, 4),
            'supplier_id' => $supplierId,
            'supplier_name' => $supplierName,
            'status' => 'active',
            'notes' => "Received via Purchase {$referenceNo}",
        ]);
    }

    private function findBatchForPurchaseItem(PurchaseItem $pi, string $storeId): ?PharmacyBatch
    {
        if (!empty($pi->batch_id)) {
            $byId = PharmacyBatch::where('store_id', $storeId)->where('id', $pi->batch_id)->first();
            if ($byId) {
                return $byId;
            }
        }

        if (!empty($pi->batch_number)) {
            $q = PharmacyBatch::where('store_id', $storeId)
                ->where('medicine_id', $pi->item_id)
                ->where('batch_number', $pi->batch_number);
            if (!empty($pi->expiry_date)) {
                $q->whereDate('expiry_date', $pi->expiry_date);
            }
            return $q->first();
        }

        return null;
    }

    public function processPurchase(Request $request)
    {
        $request->validate([
            'store_id' => 'required|uuid',
            'supplier_id' => 'required|uuid',
            'payment_account_id' => 'nullable|uuid',
            'date' => 'required|date',
            'paid_amount' => 'numeric|min:0',
            'status' => 'required|in:pending,completed',
            'items' => 'required|array|min:1',
            'items.*.item_id' => 'required|uuid',
            'items.*.quantity' => 'required|numeric|min:0.001',
            'items.*.cost_price' => 'required|numeric|min:0',
            'items.*.sell_price' => 'nullable|numeric|min:0',
            'items.*.unit_type' => 'nullable|string|in:base,wholesale,pharmacy',
            'items.*.unit_id' => 'nullable|uuid',
            'items.*.unit_name' => 'nullable|string|max:100',
            'items.*.conversion_factor' => 'nullable|numeric|min:0.001',
            'items.*.batch_number' => 'nullable|string|max:100',
            'items.*.expiry_date' => 'nullable|date',
        ]);

        try {
            DB::beginTransaction();

            $store = Store::find($request->store_id);
            $isGroceryStore = $store && $store->business_type === 'grocery_bulk';
            $isDentalStore = $this->isDentalStore($store);
            $isPharmacyStore = $this->isPharmacyStore($store);

            $totalAmount = 0;
            $itemsData = [];

            foreach ($request->items as $item) {
                $batchNumber = trim((string) ($item['batch_number'] ?? ''));
                $expiryDate = !empty($item['expiry_date']) ? date('Y-m-d', strtotime((string) $item['expiry_date'])) : null;

                if ($isPharmacyStore && $request->status === 'completed') {
                    if (empty($expiryDate)) {
                        DB::rollBack();
                        return response()->json([
                            'error' => 'Expiry Date is required for every medicine when completing a pharmacy purchase.',
                        ], 422);
                    }
                    if ($batchNumber === '') {
                        $batchNumber = 'PUR-' . date('Y') . '-' . random_int(1000, 9999);
                    }
                }

                $subtotal = $item['quantity'] * $item['cost_price'];
                $totalAmount += $subtotal;
                $itemsData[] = [
                    'id' => (string) Str::uuid(),
                    'item_id' => $item['item_id'],
                    'quantity' => $item['quantity'],
                    'cost_price' => $item['cost_price'],
                    'sell_price' => $item['sell_price'] ?? null,
                    'unit_type' => $isGroceryStore ? ($item['unit_type'] ?? 'base') : 'base',
                    'unit_id' => $item['unit_id'] ?? null,
                    'unit_name' => $item['unit_name'] ?? null,
                    'conversion_factor' => ($isGroceryStore || $isPharmacyStore) ? ($item['conversion_factor'] ?? null) : 1.0,
                    'batch_number' => $batchNumber !== '' ? $batchNumber : null,
                    'expiry_date' => $expiryDate,
                    'subtotal' => $subtotal,
                ];
            }

            // Rapid duplicate check (2 seconds)
            $recentPurchase = Purchase::where('store_id', $request->store_id)
                ->where('supplier_id', $request->supplier_id)
                ->where('total_amount', $totalAmount)
                ->where('created_at', '>=', now()->subSeconds(2))
                ->first();
            if ($recentPurchase) {
                DB::rollBack();
                \Illuminate\Support\Facades\Log::info("PurchaseController: Deduplicated duplicate purchase for store {$request->store_id}");
                return response()->json(Purchase::with('items')->find($recentPurchase->id), 201);
            }

            $paidAmount = $request->paid_amount ?? 0;
            if ($paidAmount >= $totalAmount) {
                $status = 'Completed';
            } else {
                $status = 'Pending';
            }

            $purchase = Purchase::create([
                'store_id' => $request->store_id,
                'supplier_id' => $request->supplier_id,
                'user_id' => $request->user()->id,
                'reference_no' => 'PUR-' . strtoupper(Str::random(8)),
                'date' => $request->date,
                'total_amount' => $totalAmount,
                'paid_amount' => $paidAmount,
                'payment_account_id' => $request->payment_account_id,
                'status' => $status,
                'notes' => $request->notes,
            ]);

            $inventoryItemsById = $this->loadPurchaseTargetItems(array_column($itemsData, 'item_id'), (string) $request->store_id, $isDentalStore, false, $isPharmacyStore);
            if ($isPharmacyStore && $inventoryItemsById->count() < count(array_unique(array_column($itemsData, 'item_id')))) {
                DB::rollBack();
                return response()->json([
                    'error' => 'One or more selected medicines do not belong to the active Pharmacy Drug Catalog.',
                ], 422);
            }
            if ($isDentalStore && $inventoryItemsById->count() < count(array_unique(array_column($itemsData, 'item_id')))) {
                DB::rollBack();
                return response()->json([
                    'error' => 'One or more selected items do not belong to the active Dental catalog.',
                ], 422);
            }
            $hasExtendedColumns = Schema::hasColumn('purchase_items', 'base_quantity');
            $hasPharmacyBatchColumns = Schema::hasColumn('purchase_items', 'batch_number');
            $supplier = $isPharmacyStore ? Supplier::find($request->supplier_id) : null;

            foreach ($itemsData as $itemData) {
                $inventoryItem = $inventoryItemsById->get($itemData['item_id']);

                if ($isPharmacyStore) {
                    /** @var PharmacyMedicine $medicine */
                    $medicine = $inventoryItem;
                    $medUnits = PharmacyUnit::where('store_id', $request->store_id)
                        ->where('medicine_id', $medicine->id)
                        ->orderByDesc('multiplier_to_base')
                        ->get();

                    $selectedUnit = null;
                    if (!empty($itemData['unit_id'])) {
                        $selectedUnit = $medUnits->firstWhere('id', $itemData['unit_id']);
                    }
                    if (!$selectedUnit && !empty($itemData['unit_name'])) {
                        $selectedUnit = $medUnits->first(fn ($u) => strcasecmp($u->unit_name, $itemData['unit_name']) === 0);
                    }
                    if (!$selectedUnit) {
                        $selectedUnit = $medUnits->firstWhere('is_base_unit', true) ?? $medUnits->first();
                    }

                    $conversionFactor = max(0.001, (float) ($itemData['conversion_factor'] ?? $selectedUnit?->multiplier_to_base ?? 1.0));
                    $unitName = trim((string) ($itemData['unit_name'] ?? $selectedUnit?->unit_name ?? $medicine->dosage_form ?? 'Unit')) ?: 'Unit';
                    $unitType = $conversionFactor > 1 ? 'wholesale' : 'base';
                    $baseQty = round(((float) $itemData['quantity']) * $conversionFactor, 3);
                    $costPerBaseUnit = $conversionFactor > 0
                        ? round(((float) $itemData['cost_price']) / $conversionFactor, 4)
                        : (float) $itemData['cost_price'];

                    $createdOrUpdatedBatch = null;
                    if ($request->status === 'completed' && !empty($itemData['batch_number']) && !empty($itemData['expiry_date'])) {
                        $createdOrUpdatedBatch = $this->upsertPharmacyBatchForPurchase(
                            (string) $request->store_id,
                            (string) $medicine->id,
                            $itemData['batch_number'],
                            $itemData['expiry_date'],
                            $baseQty,
                            $costPerBaseUnit,
                            (string) $request->supplier_id,
                            $supplier?->name,
                            $purchase->reference_no
                        );

                        if ($selectedUnit && (float) $itemData['cost_price'] > 0) {
                            $selectedUnit->cost_price = round((float) $itemData['cost_price'], 2);
                            $selectedUnit->save();
                        }
                    }

                    $purchaseItemPayload = [
                        'id' => $itemData['id'],
                        'purchase_id' => $purchase->id,
                        'item_id' => $itemData['item_id'],
                        'quantity' => $itemData['quantity'],
                        'cost_price' => $itemData['cost_price'],
                        'subtotal' => $itemData['subtotal'],
                    ];

                    if ($hasExtendedColumns) {
                        $purchaseItemPayload['unit_type'] = $unitType;
                        $purchaseItemPayload['unit_name'] = $unitName;
                        $purchaseItemPayload['conversion_factor'] = $conversionFactor;
                        $purchaseItemPayload['base_quantity'] = $baseQty;
                        $purchaseItemPayload['returned_quantity'] = 0;
                        $purchaseItemPayload['returned_base_quantity'] = 0;
                    }
                    if ($hasPharmacyBatchColumns) {
                        $purchaseItemPayload['unit_id'] = $selectedUnit?->id;
                        $purchaseItemPayload['batch_id'] = $createdOrUpdatedBatch?->id;
                        $purchaseItemPayload['batch_number'] = $itemData['batch_number'] ?: null;
                        $purchaseItemPayload['expiry_date'] = $itemData['expiry_date'] ?: null;
                    }

                    PurchaseItem::create($purchaseItemPayload);
                    continue;
                }

                $unitType = $isGroceryStore ? ($itemData['unit_type'] ?? 'base') : 'base';
                $conversionFactor = 1.0;
                if ($isGroceryStore && $unitType === 'wholesale') {
                    $conversionFactor = max(0.001, (float) ($itemData['conversion_factor'] ?? $inventoryItem?->conversion_factor ?? 1.0));
                }
                $qtyPrecision = $isGroceryStore ? 3 : ($isDentalStore ? 2 : 0);
                $baseQty = round(((float) $itemData['quantity']) * $conversionFactor, $qtyPrecision);
                $unitName = $isGroceryStore
                    ? ($unitType === 'wholesale' && $inventoryItem?->wholesale_unit ? $inventoryItem->wholesale_unit : ($inventoryItem?->base_unit ?: 'KG'))
                    : ($isDentalStore ? 'Unit' : 'Piece');

                $purchaseItemPayload = [
                    'id' => $itemData['id'],
                    'purchase_id' => $purchase->id,
                    'item_id' => $itemData['item_id'],
                    'quantity' => $itemData['quantity'],
                    'cost_price' => $itemData['cost_price'],
                    'subtotal' => $itemData['subtotal'],
                ];

                if ($hasExtendedColumns) {
                    $purchaseItemPayload['unit_type'] = $unitType;
                    $purchaseItemPayload['unit_name'] = $unitName;
                    $purchaseItemPayload['conversion_factor'] = $conversionFactor;
                    $purchaseItemPayload['base_quantity'] = $baseQty;
                    $purchaseItemPayload['returned_quantity'] = 0;
                    $purchaseItemPayload['returned_base_quantity'] = 0;
                }

                PurchaseItem::create($purchaseItemPayload);

                if ($request->status === 'completed' && $inventoryItem) {
                    $existingQty = $this->getStockQty($inventoryItem);
                    $existingCost = (float) ($inventoryItem->cost_price ?? 0);
                    $newQty = $baseQty;
                    $newCost = $conversionFactor > 0
                        ? (((float) $itemData['cost_price']) / $conversionFactor)
                        : (float) $itemData['cost_price'];

                    $totalQty = $existingQty + $newQty;

                    if ($totalQty > 0) {
                        $weightedCost = (($existingQty * $existingCost) + ($newQty * $newCost)) / $totalQty;
                        $inventoryItem->cost_price = round($weightedCost, 2);
                    } else {
                        $inventoryItem->cost_price = round($newCost, 2);
                    }

                    if (isset($itemData['sell_price']) && is_numeric($itemData['sell_price']) && (float) $itemData['sell_price'] > 0) {
                        if ($inventoryItem instanceof DentalItem) {
                            $inventoryItem->retail_price = round((float) $itemData['sell_price'], 2);
                        } elseif ($unitType === 'wholesale') {
                            $inventoryItem->wholesale_price = (float) $itemData['sell_price'];
                        } else {
                            $inventoryItem->sell_price = (float) $itemData['sell_price'];
                            $inventoryItem->retail_price = (float) $itemData['sell_price'];
                        }
                    }

                    $this->setStockQty($inventoryItem, round($existingQty + $newQty, $qtyPrecision));
                    $inventoryItem->save();
                }
            }

            // Financial & Cash Flow Integration (Accounting Balance)
            if (($request->paid_amount ?? 0) > 0 && $request->payment_account_id) {
                $paymentAccount = \App\Models\PaymentAccount::find($request->payment_account_id);
                $accountName = $paymentAccount ? $paymentAccount->account_name : 'account';

                Expense::create([
                    'store_id' => $request->store_id,
                    'expense_type' => 'Purchase',
                    'amount' => $request->paid_amount,
                    'note' => 'Payment for Purchase ' . $purchase->reference_no,
                    'created_by' => $request->user()->id,
                    'employee_user_id' => $request->user()->id,
                    'employee_name' => $request->user()->full_name ?? $request->user()->name ?? 'Unknown',
                    'payment_account_id' => $request->payment_account_id,
                    'payment_method' => $accountName,
                ]);
            }

            app(\App\Services\AccountingService::class)->postPurchaseJournal($purchase, (string) $request->user()->id);

            DB::commit();

            return response()->json(Purchase::with('items')->find($purchase->id), 201);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    public function paySupplierDebt(Request $request)
    {
        $request->validate([
            'store_id' => 'required',
            'supplier_id' => 'required',
            'amount' => 'required|numeric|min:0.01',
            'payment_account_id' => 'required',
            'purchase_ids' => 'nullable|array'
        ]);

        try {
            DB::beginTransaction();

            $amountToPay = $request->amount;
            $supplierId = $request->supplier_id;

            // Rapid duplicate check (2 seconds)
            $recentExpense = Expense::where('store_id', $request->store_id)
                ->where('supplier_id', $supplierId)
                ->where('amount', $amountToPay)
                ->where('expense_type', 'Supplier Payment')
                ->where('created_at', '>=', now()->subSeconds(2))
                ->first();
            if ($recentExpense) {
                DB::rollBack();
                \Illuminate\Support\Facades\Log::info("PurchaseController: Deduplicated duplicate supplier debt payment for supplier {$supplierId}");
                return response()->json(['success' => true]);
            }

            $query = Purchase::where('supplier_id', $supplierId)
                ->where('store_id', $request->store_id)
                ->where('status', 'Pending')
                ->whereRaw('total_amount > paid_amount');

            if (!empty($request->purchase_ids)) {
                $query->whereIn('id', $request->purchase_ids);
            }

            $unpaidPurchases = $query->orderBy('date', 'asc')->get();

            $remaining = $amountToPay;
            foreach ($unpaidPurchases as $purchase) {
                if ($remaining <= 0) break;
                
                $due = $purchase->total_amount - $purchase->paid_amount;
                if ($remaining >= $due) {
                    $purchase->paid_amount = $purchase->total_amount;
                    $purchase->status = 'Completed';
                    $remaining -= $due;
                } else {
                    $purchase->paid_amount += $remaining;
                    $purchase->status = 'Pending';
                    $remaining = 0;
                }
                $purchase->save();
            }

            // Record Expense
            $paymentAccount = \App\Models\PaymentAccount::find($request->payment_account_id);
            $accountName = $paymentAccount ? $paymentAccount->account_name : 'account';

            $supExpense = Expense::create([
                'store_id' => $request->store_id,
                'expense_type' => 'Supplier Payment',
                'amount' => $amountToPay,
                'note' => 'Payment for Supplier Debt (Ref: ' . ($request->reference ?? 'Manual') . ')',
                'created_by' => $request->user()->id,
                'employee_user_id' => $request->user()->id,
                'employee_name' => $request->user()->full_name ?? $request->user()->name ?? 'Unknown',
                'supplier_id' => $supplierId,
                'payment_account_id' => $request->payment_account_id,
                'payment_method' => $accountName,
            ]);

            app(\App\Services\AccountingService::class)->postSupplierSettlementJournal(
                (string) $request->store_id,
                (string) $supplierId,
                (float) $amountToPay,
                (string) $request->payment_account_id,
                (string) $supExpense->id,
                $supExpense->note,
                (string) $request->user()->id
            );

            DB::commit();
            return response()->json(['success' => true]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    public function addSupplierCredit(Request $request)
    {
        $request->validate([
            'store_id' => 'required|uuid|exists:stores,id',
            'supplier_id' => 'nullable|uuid',
            'supplier_name' => 'nullable|string|max:255',
            'supplier_phone' => 'nullable|string|max:50',
            'amount' => 'required|numeric|min:0.01',
            'note' => 'nullable|string|max:1000',
        ]);

        $supplierId = trim((string) ($request->supplier_id ?? ''));
        $supplierName = trim((string) ($request->supplier_name ?? ''));
        $supplierPhone = trim((string) ($request->supplier_phone ?? ''));

        if ($supplierId === '' && $supplierName === '') {
            return response()->json([
                'error' => 'Please select a supplier or enter a supplier name.',
            ], 422);
        }

        try {
            DB::beginTransaction();

            if ($supplierId !== '') {
                $supplier = Supplier::where('id', $supplierId)
                    ->where('store_id', $request->store_id)
                    ->first();

                if (!$supplier) {
                    DB::rollBack();
                    return response()->json([
                        'error' => 'Selected supplier was not found in the active store.',
                    ], 404);
                }
            } else {
                $supplier = Supplier::where('store_id', $request->store_id)
                    ->whereRaw('LOWER(name) = ?', [strtolower($supplierName)])
                    ->first();

                if (!$supplier) {
                    $supplier = Supplier::create([
                        'store_id' => $request->store_id,
                        'supplier_code' => 'SUP-' . strtoupper(Str::random(6)),
                        'name' => $supplierName,
                        'phone' => $supplierPhone,
                    ]);
                }
            }

            $amount = round((float) $request->amount, 2);
            $note = trim((string) ($request->note ?? ''));

            $purchase = Purchase::create([
                'store_id' => $request->store_id,
                'reference_no' => 'SUP-CR-' . strtoupper(Str::random(6)),
                'supplier_id' => $supplier->id,
                'user_id' => $request->user()->id,
                'date' => now()->toDateString(),
                'total_amount' => $amount,
                'paid_amount' => 0,
                'status' => 'Pending',
                'notes' => $note !== '' ? $note : 'Manual supplier credit record',
            ]);

            app(\App\Services\AccountingService::class)->postSupplierCreditJournal(
                $purchase,
                (string) $request->user()->id
            );

            DB::commit();

            return response()->json([
                'success' => true,
                'purchase' => $purchase,
                'supplier' => $supplier,
            ], 201);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    public function deletePurchase(Request $request, $id = null)
    {
        $purchaseId = $id ?? $request->input('purchase_id') ?? $request->input('id');
        if (!$purchaseId) {
            return response()->json(['error' => 'Purchase ID is required.'], 422);
        }

        $purchase = Purchase::with('items')->findOrFail($purchaseId);

        if (!$this->isUserAdminOrOwner($request, (string) $purchase->store_id)) {
            return response()->json([
                'error' => 'Forbidden: Only Store Owners and Admins are permitted to delete purchases.',
            ], 403);
        }

        $store = Store::find($purchase->store_id);
        $isGroceryStore = $store && $store->business_type === 'grocery_bulk';
        $isDentalStore = $this->isDentalStore($store);
        $isPharmacyStore = $this->isPharmacyStore($store);

        $purchaseItems = $purchase->items;
        $inventoryItemsById = $this->loadPurchaseTargetItems(
            $purchaseItems->pluck('item_id')->all(),
            (string) $purchase->store_id,
            $isDentalStore,
            !$isPharmacyStore,
            $isPharmacyStore
        );

        // Pre-validate stock availability before mutating anything (prevent negative inventory)
        $reversals = [];
        $pharmacyBatchReversals = [];
        $requiredByBatchId = [];
        foreach ($purchaseItems as $pi) {
            $inventoryItem = $inventoryItemsById->get($pi->item_id);
            if ($isPharmacyStore || $inventoryItem instanceof PharmacyMedicine) {
                $meta = $this->resolvePurchaseItemMeta($pi, $inventoryItem, false, false, true);
                $baseQtyToReverse = max(0.0, (float) $meta['base_quantity']);
                $batch = $this->findBatchForPurchaseItem($pi, (string) $purchase->store_id);
                if ($batch && $baseQtyToReverse > 0) {
                    $requiredByBatchId[$batch->id] = ($requiredByBatchId[$batch->id] ?? 0.0) + $baseQtyToReverse;
                    if (((float) $batch->current_stock_base + 0.0005) < $requiredByBatchId[$batch->id]) {
                        $medName = $inventoryItem instanceof PharmacyMedicine ? $inventoryItem->brand_name : 'Medicine';
                        return response()->json([
                            'error' => "Cannot delete purchase {$purchase->reference_no}: Batch {$batch->batch_number} for \"{$medName}\" has already been partially dispensed.",
                        ], 422);
                    }
                    $pharmacyBatchReversals[] = [
                        'batch_id' => $batch->id,
                        'base_qty_to_reverse' => $baseQtyToReverse,
                    ];
                }
                continue;
            }

            if (!$inventoryItem) {
                continue;
            }

            $itemIsDental = $inventoryItem instanceof DentalItem;
            $meta = $this->resolvePurchaseItemMeta($pi, $inventoryItem, $isGroceryStore, $itemIsDental);
            $baseQtyToReverse = max(0.0, (float) $meta['base_quantity']);
            if ($baseQtyToReverse <= 0) {
                continue;
            }

            $currentStock = $this->getStockQty($inventoryItem);
            $baseUnitLabel = $isGroceryStore ? ($inventoryItem->base_unit ?: 'KG') : ($itemIsDental ? 'Unit' : 'Piece');

            if (($currentStock + 0.0005) < $baseQtyToReverse) {
                return response()->json([
                    'error' => "Cannot delete purchase {$purchase->reference_no}: Stock for \"{$inventoryItem->name}\" has already been sold or depleted (Requires reversing {$baseQtyToReverse} {$baseUnitLabel}, but only {$currentStock} {$baseUnitLabel} in stock).",
                ], 422);
            }

            $reversals[] = [
                'inventory_item' => $inventoryItem,
                'base_qty_to_reverse' => $baseQtyToReverse,
                'is_dental' => $itemIsDental,
            ];
        }

        try {
            DB::beginTransaction();

            // 1. Reverse inventory quantities
            foreach ($reversals as $rev) {
                /** @var Item|DentalItem $invItem */
                $invItem = $rev['inventory_item'];
                $newStock = max(0.0, $this->getStockQty($invItem) - (float) $rev['base_qty_to_reverse']);
                $precision = $isGroceryStore ? 3 : (!empty($rev['is_dental']) ? 2 : 0);
                $this->setStockQty($invItem, round($newStock, $precision));
                $invItem->save();
            }

            // 1b. Reverse Pharmacy FEFO batch quantities
            foreach ($pharmacyBatchReversals as $rev) {
                $batch = PharmacyBatch::find($rev['batch_id']);
                if ($batch) {
                    $newStock = max(0.0, round((float) $batch->current_stock_base - (float) $rev['base_qty_to_reverse'], 3));
                    $batch->current_stock_base = $newStock;
                    $batch->initial_quantity_base = max(0.0, round((float) $batch->initial_quantity_base - (float) $rev['base_qty_to_reverse'], 3));
                    if ($newStock <= 0) {
                        $batch->status = 'depleted';
                    }
                    $batch->save();
                }
            }

            // 2. Reverse linked Expense records (Cash Flow / Payment Account adjustment)
            $userId = $request->user()?->id ?? auth()->id();
            $linkedExpenses = Expense::withoutGlobalScope(\App\Models\Scopes\StaffActivityScope::class)
                ->where('store_id', $purchase->store_id)
                ->where('note', 'like', '%' . $purchase->reference_no . '%')
                ->get();

            foreach ($linkedExpenses as $exp) {
                if ($exp->status !== 'reversed') {
                    $exp->update([
                        'status' => 'reversed',
                        'refund_reason' => "Purchase {$purchase->reference_no} deleted and reversed",
                        'refund_amount' => $exp->amount,
                        'refunded_at' => now(),
                        'refunded_by' => $userId,
                    ]);
                }
            }

            // 3. Post GL reversal entry & delete purchase operational rows
            app(\App\Services\AccountingService::class)->postPurchaseDeleteReversalJournal(
                $purchase,
                $userId ? (string) $userId : null
            );

            PurchaseItem::where('purchase_id', $purchase->id)->delete();
            $purchase->delete();

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => "Purchase {$purchase->reference_no} deleted and inventory/financial records reversed.",
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => 'Failed to delete purchase: ' . $e->getMessage()], 500);
        }
    }

    public function returnPurchase(Request $request, $id = null)
    {
        $purchaseId = $id ?? $request->input('purchase_id') ?? $request->input('id');
        if (!$purchaseId) {
            return response()->json(['error' => 'Purchase ID is required.'], 422);
        }

        $request->validate([
            'items' => 'required|array|min:1',
            'items.*.purchase_item_id' => 'required|string',
            'items.*.return_quantity' => 'required|numeric|min:0.001',
            'items.*.return_unit_type' => 'nullable|string|in:base,wholesale,pharmacy',
            'items.*.return_conversion_factor' => 'nullable|numeric|min:0.001',
            'reason' => 'nullable|string|max:500',
        ]);

        $purchase = Purchase::with('items')->findOrFail($purchaseId);

        if (!$this->isUserAdminOrOwner($request, (string) $purchase->store_id)) {
            return response()->json([
                'error' => 'Forbidden: Only Store Owners and Admins are permitted to process purchase returns.',
            ], 403);
        }

        $store = Store::find($purchase->store_id);
        $isGroceryStore = $store && $store->business_type === 'grocery_bulk';
        $isDentalStore = $this->isDentalStore($store);
        $isPharmacyStore = $this->isPharmacyStore($store);

        $purchaseItemsById = $purchase->items->keyBy('id');
        $inventoryItemsById = $this->loadPurchaseTargetItems(
            $purchase->items->pluck('item_id')->all(),
            (string) $purchase->store_id,
            $isDentalStore,
            !$isPharmacyStore,
            $isPharmacyStore
        );
        $hasExtendedColumns = Schema::hasColumn('purchase_items', 'base_quantity');

        $plannedReturns = [];
        $totalReturnFinancialValue = 0.0;

        foreach ($request->items as $reqItem) {
            $returnQty = (float) ($reqItem['return_quantity'] ?? 0);
            if ($returnQty <= 0) {
                continue;
            }

            /** @var PurchaseItem|null $pi */
            $pi = $purchaseItemsById->get($reqItem['purchase_item_id']);
            if (!$pi) {
                return response()->json(['error' => 'Invalid purchase line item selected for return.'], 422);
            }

            /** @var Item|DentalItem|PharmacyMedicine|null $inventoryItem */
            $inventoryItem = $inventoryItemsById->get($pi->item_id);
            if (!$inventoryItem) {
                return response()->json(['error' => 'Associated inventory product not found.'], 422);
            }

            $itemIsPharmacy = $isPharmacyStore || ($inventoryItem instanceof PharmacyMedicine);
            $itemIsDental = !$itemIsPharmacy && ($inventoryItem instanceof DentalItem);
            $qtyPrecision = ($isGroceryStore || $itemIsPharmacy) ? 3 : ($itemIsDental ? 2 : 0);
            if (!$isGroceryStore && !$itemIsPharmacy) {
                $returnQty = round($returnQty, $qtyPrecision);
            }

            $meta = $this->resolvePurchaseItemMeta($pi, $inventoryItem, $isGroceryStore, $itemIsDental, $itemIsPharmacy);
            $lineUnitType = $meta['unit_type'];
            $lineFactor = max(0.001, (float) $meta['conversion_factor']);
            $lineRemainingBaseQty = max(0.0, (float) $meta['base_quantity']);
            $itemWholesaleFactor = max(0.001, (float) ($inventoryItem->conversion_factor ?? 1.0));
            $baseUnitLabel = $meta['base_unit_label'] ?? ($isGroceryStore ? ($inventoryItem->base_unit ?: 'KG') : ($itemIsDental ? 'Unit' : 'Piece'));

            $supportsWholesaleUnit = !$itemIsDental && !$itemIsPharmacy && ($isGroceryStore || !empty($inventoryItem->wholesale_unit) || $lineUnitType === 'wholesale');
            $returnUnitType = $supportsWholesaleUnit
                ? ($reqItem['return_unit_type'] ?? $lineUnitType)
                : ($itemIsPharmacy ? $lineUnitType : 'base');

            $returnFactor = $itemIsPharmacy
                ? max(0.001, (float) ($reqItem['return_conversion_factor'] ?? $lineFactor))
                : (($supportsWholesaleUnit && $returnUnitType === 'wholesale' && (!empty($inventoryItem->wholesale_unit) || $lineFactor > 1.0))
                    ? ($itemWholesaleFactor > 1.0 ? $itemWholesaleFactor : $lineFactor)
                    : 1.0);

            $returnBaseQty = round($returnQty * $returnFactor, $qtyPrecision);
            $displayName = $inventoryItem instanceof PharmacyMedicine ? $inventoryItem->brand_name : $inventoryItem->name;

            if (($returnBaseQty - 0.0005) > $lineRemainingBaseQty) {
                return response()->json([
                    'error' => "Return quantity for \"{$displayName}\" ({$returnBaseQty} {$baseUnitLabel}) exceeds the remaining purchased quantity ({$lineRemainingBaseQty} {$baseUnitLabel}).",
                ], 422);
            }

            $linkedBatch = null;
            if ($itemIsPharmacy) {
                $linkedBatch = $this->findBatchForPurchaseItem($pi, (string) $purchase->store_id);
                if ($linkedBatch && ((float) $linkedBatch->current_stock_base + 0.0005) < $returnBaseQty) {
                    return response()->json([
                        'error' => "Cannot return {$returnBaseQty} {$baseUnitLabel} of \"{$displayName}\": Only {$linkedBatch->current_stock_base} {$baseUnitLabel} remaining in Batch {$linkedBatch->batch_number}.",
                    ], 422);
                }
            } else {
                $currentStock = $this->getStockQty($inventoryItem);
                if (($currentStock + 0.0005) < $returnBaseQty) {
                    return response()->json([
                        'error' => "Cannot return {$returnBaseQty} {$baseUnitLabel} of \"{$displayName}\": Only {$currentStock} {$baseUnitLabel} currently in stock.",
                    ], 422);
                }
            }

            // Compute unit cost per base unit on this purchase line
            $baseUnitCost = $lineFactor > 0
                ? (((float) $pi->cost_price) / $lineFactor)
                : (float) $pi->cost_price;

            $lineReturnAmount = round($returnBaseQty * $baseUnitCost, 2);
            $lineQtyReductionInPurchaseUnit = $lineFactor > 0
                ? round($returnBaseQty / $lineFactor, $qtyPrecision)
                : $returnBaseQty;

            $totalReturnFinancialValue += $lineReturnAmount;

            $plannedReturns[] = [
                'purchase_item' => $pi,
                'inventory_item' => $inventoryItem,
                'linked_batch' => $linkedBatch,
                'is_pharmacy' => $itemIsPharmacy,
                'return_base_qty' => $returnBaseQty,
                'line_qty_reduction' => $lineQtyReductionInPurchaseUnit,
                'line_return_amount' => $lineReturnAmount,
                'remaining_base_qty_before' => $lineRemainingBaseQty,
                'line_unit_type' => $lineUnitType,
                'line_unit_name' => $meta['unit_name'],
                'line_factor' => $lineFactor,
                'qty_precision' => $qtyPrecision,
            ];
        }

        if (empty($plannedReturns)) {
            return response()->json(['error' => 'Please enter a valid return quantity for at least one item.'], 422);
        }

        try {
            DB::beginTransaction();

            foreach ($plannedReturns as $plan) {
                /** @var PurchaseItem $pi */
                $pi = $plan['purchase_item'];
                $precision = (int) ($plan['qty_precision'] ?? 0);

                if (!empty($plan['is_pharmacy'])) {
                    /** @var PharmacyBatch|null $batch */
                    $batch = $plan['linked_batch'];
                    if ($batch) {
                        $freshBatch = PharmacyBatch::find($batch->id);
                        if ($freshBatch) {
                            $newStock = max(0.0, round((float) $freshBatch->current_stock_base - (float) $plan['return_base_qty'], 3));
                            $freshBatch->current_stock_base = $newStock;
                            if ($newStock <= 0) {
                                $freshBatch->status = 'depleted';
                            }
                            $freshBatch->save();
                        }
                    }
                } else {
                    /** @var Item|DentalItem $invItem */
                    $invItem = $plan['inventory_item'];
                    // 1. Reduce inventory stock in base units
                    $newStock = max(0.0, $this->getStockQty($invItem) - (float) $plan['return_base_qty']);
                    $this->setStockQty($invItem, round($newStock, $precision));
                    $invItem->save();
                }

                // 2. Update purchase line item quantities and subtotals
                $newLineQty = max(0.0, round((float) $pi->quantity - (float) $plan['line_qty_reduction'], $precision));
                $newLineSubtotal = max(0.0, round((float) $pi->subtotal - (float) $plan['line_return_amount'], 2));
                $newBaseQty = max(0.0, round((float) $plan['remaining_base_qty_before'] - (float) $plan['return_base_qty'], $precision));

                $piUpdates = [
                    'quantity' => $newLineQty,
                    'subtotal' => $newLineSubtotal,
                ];

                if ($hasExtendedColumns) {
                    $piUpdates['unit_type'] = $plan['line_unit_type'];
                    $piUpdates['unit_name'] = $plan['line_unit_name'];
                    $piUpdates['conversion_factor'] = $plan['line_factor'];
                    $piUpdates['base_quantity'] = $newBaseQty;
                    $piUpdates['returned_quantity'] = round(((float) ($pi->returned_quantity ?? 0)) + (float) $plan['line_qty_reduction'], $precision);
                    $piUpdates['returned_base_quantity'] = round(((float) ($pi->returned_base_quantity ?? 0)) + (float) $plan['return_base_qty'], $precision);
                }

                $pi->update($piUpdates);
            }

            // 3. Financial adjustment on Purchase & linked Expenses
            $newTotalAmount = max(0.0, round((float) $purchase->total_amount - $totalReturnFinancialValue, 2));
            $currentPaid = (float) $purchase->paid_amount;
            $refundedCashAmount = 0.0;

            if ($currentPaid > $newTotalAmount) {
                $refundedCashAmount = round($currentPaid - $newTotalAmount, 2);
                $currentPaid = $newTotalAmount;
            }

            $newStatus = $newTotalAmount <= 0
                ? 'Returned'
                : ($currentPaid >= $newTotalAmount ? 'Completed' : 'Pending');

            $reasonNote = trim((string) ($request->reason ?? ''));
            $returnSummaryNote = '[Returned ' . number_format($totalReturnFinancialValue, 2) . ($reasonNote ? ": {$reasonNote}" : '') . ']';
            $updatedNotes = trim(($purchase->notes ? $purchase->notes . ' ' : '') . $returnSummaryNote);

            $purchase->update([
                'total_amount' => $newTotalAmount,
                'paid_amount' => $currentPaid,
                'status' => $newStatus,
                'notes' => $updatedNotes,
            ]);

            if ($refundedCashAmount > 0) {
                $userId = $request->user()?->id ?? auth()->id();
                $linkedExpenses = Expense::withoutGlobalScope(\App\Models\Scopes\StaffActivityScope::class)
                    ->where('store_id', $purchase->store_id)
                    ->where('note', 'like', '%' . $purchase->reference_no . '%')
                    ->where('status', '!=', 'reversed')
                    ->orderBy('created_at', 'desc')
                    ->get();

                $remainingToRefund = $refundedCashAmount;
                foreach ($linkedExpenses as $exp) {
                    if ($remainingToRefund <= 0) {
                        break;
                    }
                    $expAmt = (float) $exp->amount;
                    if ($remainingToRefund >= ($expAmt - 0.005)) {
                        $exp->update([
                            'status' => 'reversed',
                            'refund_reason' => $reasonNote ?: "Purchase Return on {$purchase->reference_no}",
                            'refund_amount' => $expAmt,
                            'refunded_at' => now(),
                            'refunded_by' => $userId,
                        ]);
                        $remainingToRefund = round($remainingToRefund - $expAmt, 2);
                    } else {
                        $exp->update([
                            'amount' => round($expAmt - $remainingToRefund, 2),
                            'refund_amount' => round(((float) ($exp->refund_amount ?? 0)) + $remainingToRefund, 2),
                            'refund_reason' => $reasonNote ?: "Partial Purchase Return on {$purchase->reference_no}",
                            'note' => trim($exp->note . " (Adjusted -{$remainingToRefund} for Purchase Return)"),
                        ]);
                        $remainingToRefund = 0.0;
                    }
                }
            }

            app(\App\Services\AccountingService::class)->postPurchaseReturnJournal(
                $purchase,
                (float) $totalReturnFinancialValue,
                (float) $refundedCashAmount,
                'purchase_return_' . substr((string) Str::uuid(), 0, 8),
                $reasonNote ?: null,
                ($request->user()?->id ?? auth()->id()) ? (string) ($request->user()?->id ?? auth()->id()) : null
            );

            DB::commit();

            $updatedPurchase = Purchase::with('items')->find($purchase->id);
            $remainingSupplierBalance = max(0.0, round((float) $updatedPurchase->total_amount - (float) $updatedPurchase->paid_amount, 2));
            $payableReduction = max(0.0, round((float) $totalReturnFinancialValue - (float) $refundedCashAmount, 2));

            return response()->json([
                'success' => true,
                'message' => 'Purchase return processed successfully.',
                'purchase' => $updatedPurchase,
                'return_summary' => [
                    'returned_amount' => round((float) $totalReturnFinancialValue, 2),
                    'refunded_cash_amount' => round((float) $refundedCashAmount, 2),
                    'payable_reduction' => $payableReduction,
                    'remaining_supplier_balance' => $remainingSupplierBalance,
                ],
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['error' => 'Failed to process purchase return: ' . $e->getMessage()], 500);
        }
    }
}
