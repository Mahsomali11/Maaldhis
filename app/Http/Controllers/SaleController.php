<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\Item;
use App\Models\Payment;
use App\Models\PaymentAccount;
use App\Models\CustomerDebt;
use App\Models\Quotation;
use App\Services\AccountingService;
use App\Services\PharmacySaleService;
use App\Support\PerformanceCache;

class SaleController extends Controller
{
    /**
     * Get full receipt details by sale ID, receipt reference number (RCP-...), or debt ID.
     */
    public function getReceiptDetails(Request $request, $identifier = null)
    {
        $target = $identifier 
            ?? $request->query('reference') 
            ?? $request->query('receipt_no') 
            ?? $request->query('sale_id') 
            ?? $request->input('reference')
            ?? $request->input('sale_id');

        if (!$target) {
            return response()->json(['error' => 'Receipt reference or sale ID is required'], 400);
        }

        // Clean target
        $target = trim($target);

        // 1. Direct match on sales table by ID or receipt_no
        $sale = Sale::withoutGlobalScopes()
            ->where(function ($q) use ($target) {
                $q->where('id', $target)
                  ->orWhere('receipt_no', $target);
            })
            ->first();

        // 2. If not found directly, check customer_debts table
        if (!$sale) {
            $debt = CustomerDebt::withoutGlobalScopes()
                ->where('id', $target)
                ->orWhere('sale_id', $target)
                ->orWhere('notes', 'like', "%{$target}%")
                ->first();

            if ($debt && !empty($debt->sale_id)) {
                $sale = Sale::withoutGlobalScopes()->where('id', $debt->sale_id)->first();
            }
        }

        // 3. Fallback: fuzzy search receipt_no (e.g. if partial number or stripped prefix)
        if (!$sale) {
            $sale = Sale::withoutGlobalScopes()
                ->where('receipt_no', 'like', "%{$target}%")
                ->first();
        }

        // 3b. Pharmacy Sales fallback: match by id or invoice_number (e.g. DISP-...)
        if (!$sale) {
            $pharmSale = \App\Models\PharmacySale::withoutGlobalScopes()
                ->where(function ($q) use ($target) {
                    $q->where('id', $target)
                      ->orWhere('invoice_number', $target);
                })
                ->first();

            if (!$pharmSale) {
                $pharmSale = \App\Models\PharmacySale::withoutGlobalScopes()
                    ->where('invoice_number', 'like', "%{$target}%")
                    ->first();
            }

            if ($pharmSale) {
                return $this->buildPharmacyReceiptResponse($request, $pharmSale);
            }
        }

        if (!$sale) {
            return response()->json([
                'success' => false,
                'error' => "Receipt details not found for reference: {$target}"
            ], 404);
        }

        // Check user access to this store
        $user = $request->user();
        if ($user) {
            $access = \App\Support\PerformanceCache::getUserAccessContext($user->id, $user->email);
            $isAdmin = $access['is_admin'];
            $isOwner = in_array($sale->store_id, $access['owned_store_ids'] ?? [], true);
            $isStaff = in_array($sale->store_id, $access['staff_store_ids'] ?? [], true);

            if (!$isAdmin && !$isOwner && !$isStaff) {
                return response()->json(['error' => 'Unauthorized access to this store receipt'], 403);
            }
        }

        // 4. Fetch line items (preload missing item names in one query instead of N+1)
        $items = DB::table('sale_items')->where('sale_id', $sale->id)->get();
        $missingItemIds = $items->filter(fn($it) => empty($it->item_name) && !empty($it->item_id))
            ->pluck('item_id')
            ->unique()
            ->values();
        $itemNamesById = $missingItemIds->isEmpty()
            ? collect()
            : DB::table('items')->whereIn('id', $missingItemIds)->pluck('name', 'id');

        $formattedItems = [];

        foreach ($items as $it) {
            $itemName = $it->item_name;
            if (empty($itemName) && !empty($it->item_id)) {
                $itemName = $itemNamesById[$it->item_id] ?? null;
            }

            $qty = (float)($it->quantity ?? 1);
            $sellPrice = (float)($it->sell_price ?? 0);
            $costPrice = (float)($it->cost_price ?? 0);
            $lineTotal = isset($it->line_total) && (float)$it->line_total > 0 
                ? (float)$it->line_total 
                : round($qty * $sellPrice, 2);

            $formattedItems[] = [
                'id' => $it->id,
                'sale_id' => $it->sale_id,
                'item_id' => $it->item_id,
                'item_name' => $itemName ?: 'Product Item',
                'quantity' => $qty,
                'sell_price' => $sellPrice,
                'cost_price' => $costPrice,
                'line_total' => $lineTotal,
                'created_at' => $it->created_at ?? null,
            ];
        }

        // 5. Fetch Customer details
        $customer = null;
        if (!empty($sale->customer_id)) {
            $customer = DB::table('customers')->where('id', $sale->customer_id)->first();
        }

        // 6. Fetch Store details
        $store = DB::table('stores')->where('id', $sale->store_id)->first();

        // 7. Fetch Cashier details
        $cashier = null;
        if (!empty($sale->staff_user_id)) {
            $cashier = DB::table('users')->where('id', $sale->staff_user_id)->select('id', 'name', 'full_name', 'email')->first();
        }
        $cashierName = $cashier ? ($cashier->full_name ?? $cashier->name) : ($user ? ($user->full_name ?? $user->name) : 'Staff');

        // 8. Fetch Associated Customer Debt (if credit / split sale)
        $debt = CustomerDebt::withoutGlobalScopes()
            ->where('sale_id', $sale->id)
            ->first();

        // 9. Fetch Payments & Settlements
        $payments = DB::table('payments')
            ->where('sale_id', $sale->id)
            ->orderBy('created_at', 'asc')
            ->get();

        // Determine payment account & method
        $account = null;
        if (!empty($sale->payment_account_id)) {
            $account = DB::table('payment_accounts')->where('id', $sale->payment_account_id)->first();
        }

        $salePayments = $payments->where('payment_type', 'sale')->values();
        $salePayment = $salePayments->first();
        if (!$account && $salePayment && !empty($salePayment->payment_account_id)) {
            $account = DB::table('payment_accounts')->where('id', $salePayment->payment_account_id)->first();
        }

        $paymentSplits = is_array($sale->payment_splits) ? $sale->payment_splits : [];
        if (empty($paymentSplits) && $salePayments->count() > 0) {
            $accIds = $salePayments->pluck('payment_account_id')->filter()->unique()->values();
            $accNames = $accIds->isEmpty()
                ? collect()
                : DB::table('payment_accounts')->whereIn('id', $accIds)->pluck('account_name', 'id');

            $paymentSplits = $salePayments->map(function ($p) use ($accNames) {
                return [
                    'payment_account_id' => $p->payment_account_id,
                    'account_name' => $p->payment_account_id ? ($accNames[$p->payment_account_id] ?? $p->method) : $p->method,
                    'method' => $p->method,
                    'amount' => (float) $p->amount,
                ];
            })->all();
        }

        if (count($paymentSplits) > 1) {
            $paymentMethod = collect($paymentSplits)
                ->map(fn ($sp) => trim((string) ($sp['account_name'] ?? $sp['method'] ?? 'Payment')))
                ->filter()
                ->implode(' + ');
        } else {
            $paymentMethod = $account
                ? $account->account_name
                : ($salePayment ? $salePayment->method : ($sale->sale_type ?: 'Cash'));
        }

        // Computed Breakdown
        $subtotal = (float)$sale->subtotal;
        $discount = (float)$sale->discount;
        $tax = (float)$sale->tax;
        $total = (float)$sale->total;
        $paidAmount = (float)$sale->paid_amount;
        $currentBalanceDue = $debt ? (float)$debt->balance_amount : (float)$sale->outstanding_amount;
        $isSettled = $currentBalanceDue <= 0.0001;

        return response()->json([
            'success' => true,
            'sale' => $sale,
            'items' => $formattedItems,
            'customer' => $customer,
            'store' => $store,
            'cashierName' => $cashierName,
            'paymentMethod' => $paymentMethod,
            'paymentSplits' => $paymentSplits,
            'payments' => $payments,
            'debt' => $debt,
            'breakdown' => [
                'subtotal' => $subtotal,
                'discount' => $discount,
                'tax' => $tax,
                'tax_rate' => (float)($sale->tax_rate ?? 0),
                'total' => $total,
                'paid_at_sale' => $paidAmount,
                'original_debt' => $debt ? (float)$debt->original_amount : (float)$sale->outstanding_amount,
                'current_balance_due' => $currentBalanceDue,
                'is_settled' => $isSettled,
                'status' => $isSettled ? 'Paid in Full' : 'Active Debt',
            ]
        ]);
    }

    /**
     * Build unified receipt-details JSON response for a PharmacySale record.
     */
    protected function buildPharmacyReceiptResponse(Request $request, \App\Models\PharmacySale $pharmSale)
    {
        $user = $request->user();
        if ($user) {
            $access = \App\Support\PerformanceCache::getUserAccessContext((string) $user->id, $user->email);
            $isAdmin = !empty($access['is_admin']);
            $isOwner = in_array($pharmSale->store_id, $access['owned_store_ids'] ?? [], true);
            $isStaff = !empty($access['staff_roles_by_store'][$pharmSale->store_id])
                || ((string) ($access['assigned_store_id'] ?? '') === (string) $pharmSale->store_id);

            if (!$isAdmin && !$isOwner && !$isStaff) {
                return response()->json(['error' => 'Unauthorized access to this store receipt'], 403);
            }
        }

        $rawItems = DB::table('pharmacy_sale_items')
            ->where('pharmacy_sale_id', $pharmSale->id)
            ->get();

        $formattedItems = $rawItems->map(function ($it) use ($pharmSale) {
            $unitSuffix = !empty($it->unit_name) ? " ({$it->unit_name})" : '';
            $qty = (float) ($it->quantity ?? 1);
            $unitPrice = (float) ($it->unit_price ?? 0);
            $lineTotal = isset($it->total_price) && (float) $it->total_price > 0
                ? (float) $it->total_price
                : round($qty * $unitPrice, 2);

            return [
                'id' => $it->id,
                'sale_id' => $pharmSale->id,
                'item_id' => $it->medicine_id,
                'item_name' => trim(($it->medicine_name ?: 'Medicine') . $unitSuffix),
                'quantity' => $qty,
                'sell_price' => $unitPrice,
                'cost_price' => 0.0,
                'line_total' => $lineTotal,
                'batch_number' => $it->batch_number ?? null,
                'expiry_date' => $it->expiry_date ?? null,
                'created_at' => $it->created_at ?? null,
            ];
        })->values()->all();

        $customer = null;
        if (!empty($pharmSale->patient_id)) {
            $pt = DB::table('patients')->where('id', $pharmSale->patient_id)->first();
            if ($pt) {
                $customer = [
                    'id' => $pt->id,
                    'name' => $pt->full_name ?? $pharmSale->patient_name ?? 'Patient',
                    'phone' => $pt->phone ?? '',
                ];
            }
        }
        if (!$customer && !empty($pharmSale->patient_name)) {
            $customer = ['name' => $pharmSale->patient_name];
        }

        $store = DB::table('stores')->where('id', $pharmSale->store_id)->first();
        $cashierName = $pharmSale->dispensed_by ?: ($user ? ($user->full_name ?? $user->name) : 'Pharmacist');

        $debt = CustomerDebt::withoutGlobalScopes()
            ->where('store_id', $pharmSale->store_id)
            ->where('notes', 'like', "%{$pharmSale->invoice_number}%")
            ->first();

        $payments = DB::table('payments')
            ->where('store_id', $pharmSale->store_id)
            ->where('reference', $pharmSale->invoice_number)
            ->orderBy('created_at', 'asc')
            ->get();

        $account = null;
        if (!empty($pharmSale->payment_account_id)) {
            $account = DB::table('payment_accounts')->where('id', $pharmSale->payment_account_id)->first();
        }
        $paymentSplits = $payments->map(function ($p) use ($account) {
            $accName = $account && $p->payment_account_id === $account->id
                ? $account->account_name
                : ($p->payment_account_id
                    ? (DB::table('payment_accounts')->where('id', $p->payment_account_id)->value('account_name') ?: $p->method)
                    : $p->method);
            return [
                'payment_account_id' => $p->payment_account_id,
                'account_name' => $accName,
                'method' => $p->method,
                'amount' => (float) $p->amount,
            ];
        })->values()->all();

        $paymentMethod = $account
            ? $account->account_name
            : ($pharmSale->payment_method ?: 'Cash');

        $subtotal = (float) ($pharmSale->total_amount ?? $pharmSale->net_amount ?? 0);
        $discount = (float) ($pharmSale->discount_amount ?? 0);
        $total = (float) ($pharmSale->net_amount ?? $pharmSale->total_amount ?? 0);
        $paidAmount = (float) ($pharmSale->paid_amount ?? 0);
        $currentBalanceDue = $debt ? (float) $debt->balance_amount : (float) ($pharmSale->balance_amount ?? 0);
        $isSettled = $currentBalanceDue <= 0.0001;

        $normalizedSale = [
            'id' => $pharmSale->id,
            'store_id' => $pharmSale->store_id,
            'receipt_no' => $pharmSale->invoice_number,
            'customer_id' => $pharmSale->patient_id,
            'patient_name' => $pharmSale->patient_name,
            'sale_type' => $currentBalanceDue > 0 ? 'credit' : ($pharmSale->payment_method ?: 'cash'),
            'subtotal' => $subtotal,
            'discount' => $discount,
            'tax' => 0.0,
            'tax_rate' => 0.0,
            'total' => $total,
            'paid_amount' => $paidAmount,
            'outstanding_amount' => $currentBalanceDue,
            'status' => 'completed',
            'payment_account_id' => $pharmSale->payment_account_id,
            'sold_at' => $pharmSale->created_at,
            'is_pharmacy_sale' => true,
        ];

        return response()->json([
            'success' => true,
            'sale' => $normalizedSale,
            'items' => $formattedItems,
            'customer' => $customer,
            'store' => $store,
            'cashierName' => $cashierName,
            'paymentMethod' => $paymentMethod,
            'paymentSplits' => $paymentSplits,
            'payments' => $payments,
            'debt' => $debt,
            'breakdown' => [
                'subtotal' => $subtotal,
                'discount' => $discount,
                'tax' => 0.0,
                'tax_rate' => 0.0,
                'total' => $total,
                'paid_at_sale' => $paidAmount,
                'original_debt' => $debt ? (float) $debt->original_amount : (float) ($pharmSale->balance_amount ?? 0),
                'current_balance_due' => $currentBalanceDue,
                'is_settled' => $isSettled,
                'status' => $isSettled ? 'Paid in Full' : 'Active Debt',
            ],
        ]);
    }

    /**
     * Atomically complete a Retail / Wholesale POS checkout inside a DB transaction
     * with row-level locks on items and payment accounts.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'customer_id' => 'nullable|string',
            'sale_type' => 'required|string|in:cash,credit,mixed',
            'pricing_tier' => 'nullable|string|in:retail,wholesale,mixed',
            'subtotal' => 'nullable|numeric|min:0',
            'discount' => 'nullable|numeric|min:0',
            'tax' => 'nullable|numeric|min:0',
            'tax_rate' => 'nullable|numeric|min:0',
            'total' => 'nullable|numeric|min:0',
            'paid_amount' => 'required|numeric|min:0',
            'outstanding_amount' => 'nullable|numeric|min:0',
            'payment_account_id' => 'nullable|string',
            'payment_method' => 'nullable|string',
            'payment_splits' => 'nullable|array',
            'receipt_no' => 'nullable|string',
            'idempotency_key' => 'nullable|string|max:100',
            'allow_below_cost' => 'nullable|boolean',
            'items' => 'required|array|min:1',
            'items.*.item_id' => 'required|string',
            'items.*.quantity' => 'required|numeric|gt:0',
            'items.*.unit_type' => 'nullable|string|in:retail,wholesale',
            'items.*.unit_name' => 'nullable|string',
            'items.*.unit_price' => 'required|numeric|min:0',
        ]);

        $user = $request->user();
        $storeId = (string) $validated['store_id'];
        $isOwnerOrAdmin = true;

        if ($user) {
            $access = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
            $isAdmin = !empty($access['is_admin']);
            $isOwner = in_array($storeId, $access['owned_store_ids'] ?? [], true);
            $isStaff = !empty($access['staff_roles_by_store'][$storeId])
                || ((string) ($access['assigned_store_id'] ?? '') === $storeId);
            if (!$isAdmin && !$isOwner && !$isStaff) {
                return response()->json(['error' => 'Unauthorized access to this store.'], 403);
            }
            $isOwnerOrAdmin = $isAdmin || $isOwner;
        }

        $idempotencyKey = trim((string) ($validated['idempotency_key'] ?? $request->header('X-Idempotency-Key') ?? ''));
        if ($idempotencyKey !== '') {
            $existingSale = Sale::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if ($existingSale) {
                return response()->json([
                    'success' => true,
                    'deduplicated' => true,
                    'sale' => $existingSale,
                    'sale_items' => SaleItem::where('sale_id', $existingSale->id)->get(),
                    'payments' => Payment::where('sale_id', $existingSale->id)->get(),
                    'debt' => CustomerDebt::withoutGlobalScopes()->where('sale_id', $existingSale->id)->first(),
                ], 200);
            }
        }

        $allowBelowCost = !empty($validated['allow_below_cost']) && $isOwnerOrAdmin;
        $actorId = $user?->id ? (string) $user->id : null;
        $receiptNo = !empty($validated['receipt_no'])
            ? trim((string) $validated['receipt_no'])
            : ('RCP-' . round(microtime(true) * 1000) . '-' . random_int(100, 999));

        try {
            $result = DB::transaction(function () use ($validated, $storeId, $actorId, $receiptNo, $idempotencyKey, $allowBelowCost) {
                $rawItems = $validated['items'];
                $itemIds = array_values(array_unique(array_column($rawItems, 'item_id')));

                $lockedItems = Item::where('store_id', $storeId)
                    ->whereIn('id', $itemIds)
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('id');

                $accountIdsToLock = [];
                if (!empty($validated['payment_account_id'])) {
                    $accountIdsToLock[] = (string) $validated['payment_account_id'];
                }
                foreach (($validated['payment_splits'] ?? []) as $sp) {
                    if (!empty($sp['payment_account_id'])) {
                        $accountIdsToLock[] = (string) $sp['payment_account_id'];
                    }
                }
                $accountIdsToLock = array_values(array_unique($accountIdsToLock));
                if (!empty($accountIdsToLock)) {
                    PaymentAccount::where('store_id', $storeId)
                        ->whereIn('id', $accountIdsToLock)
                        ->lockForUpdate()
                        ->get();
                }

                $preparedLines = [];
                $computedSubtotal = 0.0;
                $hasRetail = false;
                $hasWholesale = false;

                foreach ($rawItems as $line) {
                    $item = $lockedItems->get($line['item_id']);
                    if (!$item) {
                        throw new \InvalidArgumentException("Item {$line['item_id']} not found in this store.");
                    }

                    $qty = round((float) $line['quantity'], 3);
                    $requestedType = ($line['unit_type'] ?? 'retail') === 'wholesale' ? 'wholesale' : 'retail';
                    $canWholesale = !empty($item->wholesale_unit) || (float) ($item->conversion_factor ?? 1) > 1.0;
                    $unitType = ($requestedType === 'wholesale' && $canWholesale) ? 'wholesale' : 'retail';

                    $factor = $unitType === 'wholesale'
                        ? max(0.001, (float) ($item->conversion_factor ?: 1.0))
                        : 1.0;

                    if ($unitType === 'wholesale') {
                        $hasWholesale = true;
                    } else {
                        $hasRetail = true;
                    }

                    $unitName = trim((string) ($line['unit_name'] ?? ''));
                    if ($unitName === '') {
                        $unitName = $unitType === 'wholesale'
                            ? ($item->wholesale_unit ?: ($item->base_unit ?: 'Pack'))
                            : ($item->base_unit ?: 'Piece');
                    }

                    $unitPrice = round((float) $line['unit_price'], 2);
                    $deductedBaseQty = round($qty * $factor, 3);
                    $isService = ($item->type ?? 'product') === 'service';

                    if (!$isService) {
                        $effectiveCost = round((float) ($item->cost_price ?? 0) * $factor, 4);
                        if (!$allowBelowCost && ($unitPrice + 0.0001 < $effectiveCost)) {
                            throw new \InvalidArgumentException("Transaction rejected: Selling price for {$item->name} is less than its cost price.");
                        }
                        if ((float) $item->quantity + 0.0001 < $deductedBaseQty) {
                            throw new \InvalidArgumentException("Insufficient stock for {$item->name}: requires {$deductedBaseQty} " . ($item->base_unit ?: 'units') . ", only {$item->quantity} available.");
                        }
                        $item->quantity = max(0, round((float) $item->quantity - $deductedBaseQty, 3));
                        $item->save();
                    }

                    $lineTotal = round($qty * $unitPrice, 2);
                    $computedSubtotal += $lineTotal;
                    $unitSuffix = $unitType === 'wholesale' && $item->wholesale_unit
                        ? " [{$item->wholesale_unit}]"
                        : (!empty($item->base_unit) && $item->base_unit !== 'Piece' ? " [{$item->base_unit}]" : '');

                    $preparedLines[] = [
                        'id' => (string) Str::uuid(),
                        'item_id' => $item->id,
                        'item_name' => $item->name . $unitSuffix,
                        'quantity' => $qty,
                        'unit_type' => $unitType,
                        'unit_name' => $unitName,
                        'conversion_factor' => $factor,
                        'deducted_base_quantity' => $deductedBaseQty,
                        'cost_price' => round((float) ($item->cost_price ?? 0) * $factor, 2),
                        'sell_price' => $unitPrice,
                        'line_total' => $lineTotal,
                    ];
                }

                $computedSubtotal = round($computedSubtotal, 2);
                $discount = round(max(0.0, (float) ($validated['discount'] ?? 0)), 2);
                $taxRate = round(max(0.0, (float) ($validated['tax_rate'] ?? 0)), 4);
                $tax = isset($validated['tax'])
                    ? round(max(0.0, (float) $validated['tax']), 2)
                    : round(max(0.0, ($computedSubtotal - $discount) * ($taxRate / 100)), 2);
                $total = round(max(0.0, $computedSubtotal - $discount + $tax), 2);
                $paidAmount = min($total, round(max(0.0, (float) $validated['paid_amount']), 2));
                $outstanding = round(max(0.0, $total - $paidAmount), 2);

                $pricingTier = $validated['pricing_tier']
                    ?? ($hasWholesale && $hasRetail ? 'mixed' : ($hasWholesale ? 'wholesale' : 'retail'));

                $resolvedPaymentAccountId = $validated['payment_account_id'] ?? null;
                if ($paidAmount > 0 && empty($resolvedPaymentAccountId)) {
                    $resolvedPaymentAccountId = PharmacySaleService::resolvePaymentAccountId(
                        $storeId,
                        null,
                        $validated['payment_method'] ?? $validated['sale_type'] ?? 'cash'
                    );
                }

                $splits = is_array($validated['payment_splits'] ?? null) ? $validated['payment_splits'] : null;

                $sale = Sale::create([
                    'id' => (string) Str::uuid(),
                    'store_id' => $storeId,
                    'receipt_no' => $receiptNo,
                    'idempotency_key' => $idempotencyKey !== '' ? $idempotencyKey : null,
                    'customer_id' => ($validated['customer_id'] ?? null) ?: null,
                    'staff_user_id' => $actorId,
                    'sale_type' => $validated['sale_type'],
                    'pricing_tier' => $pricingTier,
                    'below_cost_override' => $allowBelowCost,
                    'subtotal' => $computedSubtotal,
                    'discount' => $discount,
                    'tax' => $tax,
                    'tax_rate' => $taxRate,
                    'total' => $total,
                    'paid_amount' => $paidAmount,
                    'outstanding_amount' => $outstanding,
                    'status' => 'completed',
                    'payment_account_id' => $resolvedPaymentAccountId,
                    'payment_splits' => $splits && count($splits) > 0 ? $splits : null,
                    'sold_at' => now(),
                ]);

                $saleItemRecords = [];
                $now = now();
                foreach ($preparedLines as $pl) {
                    $row = array_merge($pl, [
                        'sale_id' => $sale->id,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    SaleItem::create($row);
                    $saleItemRecords[] = $row;
                }

                $paymentRecords = [];
                if ($splits && count($splits) > 0) {
                    foreach ($splits as $sp) {
                        $spAmt = round(max(0.0, (float) ($sp['amount'] ?? 0)), 2);
                        if ($spAmt <= 0) continue;
                        $spMethod = PharmacySaleService::normalizePaymentMethod($sp['method'] ?? 'cash');
                        $spAccId = !empty($sp['payment_account_id'])
                            ? (string) $sp['payment_account_id']
                            : PharmacySaleService::resolvePaymentAccountId($storeId, null, $spMethod);

                        $paymentRecords[] = Payment::create([
                            'id' => (string) Str::uuid(),
                            'store_id' => $storeId,
                            'sale_id' => $sale->id,
                            'customer_id' => ($validated['customer_id'] ?? null) ?: null,
                            'payment_type' => 'sale',
                            'direction' => 'in',
                            'method' => $spMethod,
                            'payment_account_id' => $spAccId,
                            'amount' => $spAmt,
                            'reference' => $receiptNo,
                            'created_by' => $actorId,
                        ]);
                    }
                } elseif ($paidAmount > 0) {
                    $method = PharmacySaleService::normalizePaymentMethod($validated['payment_method'] ?? 'cash');
                    $paymentRecords[] = Payment::create([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'sale_id' => $sale->id,
                        'customer_id' => ($validated['customer_id'] ?? null) ?: null,
                        'payment_type' => 'sale',
                        'direction' => 'in',
                        'method' => $method,
                        'payment_account_id' => $resolvedPaymentAccountId,
                        'amount' => $paidAmount,
                        'reference' => $receiptNo,
                        'created_by' => $actorId,
                    ]);
                }

                $debtRecord = null;
                if ($outstanding > 0.005 && !empty($validated['customer_id'])) {
                    $customerName = \App\Models\Customer::where('id', $validated['customer_id'])->value('name') ?? '';
                    $debtRecord = CustomerDebt::create([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'customer_id' => $validated['customer_id'],
                        'customer_name' => $customerName,
                        'sale_id' => $sale->id,
                        'original_amount' => $outstanding,
                        'balance_amount' => $outstanding,
                        'status' => 'open',
                        'notes' => "POS Credit Sale {$receiptNo}",
                    ]);
                }

                $accounting = app(AccountingService::class);
                $accounting->postSaleJournal($sale, $actorId);
                $accounting->postSaleCogsJournal((string) $sale->id, $actorId);

                return [
                    'sale' => $sale,
                    'sale_items' => $saleItemRecords,
                    'payments' => $paymentRecords,
                    'debt' => $debtRecord,
                ];
            });

            return response()->json([
                'success' => true,
                'sale' => $result['sale'],
                'sale_items' => $result['sale_items'],
                'payments' => $result['payments'],
                'debt' => $result['debt'],
            ], 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage(), 'message' => $e->getMessage()], 422);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::error('Atomic Sale Checkout Error: ' . $e->getMessage());
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    /**
     * List Quotations strictly scoped to the active store.
     */
    public function listQuotations(Request $request)
    {
        $storeId = trim((string) $request->query('store_id', ''));
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required.'], 422);
        }

        $user = $request->user();
        if ($user) {
            $access = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
            $isAdmin = !empty($access['is_admin']);
            $isOwner = in_array($storeId, $access['owned_store_ids'] ?? [], true);
            $isStaff = !empty($access['staff_roles_by_store'][$storeId])
                || ((string) ($access['assigned_store_id'] ?? '') === $storeId);
            if (!$isAdmin && !$isOwner && !$isStaff) {
                return response()->json(['error' => 'Unauthorized access to this store.'], 403);
            }
        }

        $quotations = Quotation::where('store_id', $storeId)
            ->orderByDesc('created_at')
            ->limit(200)
            ->get();

        $quotesCount = Quotation::where('store_id', $storeId)
            ->where(function ($q) {
                $q->where('doc_type', 'quote')->orWhereNull('doc_type');
            })
            ->count();
        $deliveriesCount = Quotation::where('store_id', $storeId)
            ->where('doc_type', 'delivery')
            ->count();
        $convertedCount = Quotation::where('store_id', $storeId)
            ->where('status', 'converted')
            ->count();

        return response()->json([
            'success' => true,
            'quotations' => $quotations,
            'counts' => [
                'quotes' => $quotesCount,
                'deliveries' => $deliveriesCount,
                'converted' => $convertedCount,
                'total' => $quotesCount + $deliveriesCount,
            ],
        ]);
    }

    /**
     * Save a Quotation / Proforma or Delivery Note without deducting stock or posting accounting journals.
     */
    public function storeQuotation(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'doc_type' => 'nullable|string|in:quote,delivery',
            'customer_id' => 'nullable|string',
            'customer_name' => 'nullable|string|max:255',
            'pricing_tier' => 'nullable|string|in:retail,wholesale,mixed',
            'subtotal' => 'required|numeric|min:0',
            'discount' => 'nullable|numeric|min:0',
            'tax' => 'nullable|numeric|min:0',
            'total' => 'required|numeric|min:0',
            'valid_until' => 'nullable|date',
            'notes' => 'nullable|string|max:1000',
            'items' => 'required|array|min:1',
        ]);

        $storeId = (string) $validated['store_id'];
        $user = $request->user();
        if ($user) {
            $access = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
            $isAdmin = !empty($access['is_admin']);
            $isOwner = in_array($storeId, $access['owned_store_ids'] ?? [], true);
            $isStaff = !empty($access['staff_roles_by_store'][$storeId])
                || ((string) ($access['assigned_store_id'] ?? '') === $storeId);
            if (!$isAdmin && !$isOwner && !$isStaff) {
                return response()->json(['error' => 'Unauthorized access to this store.'], 403);
            }
        }

        $docType = ($validated['doc_type'] ?? 'quote') === 'delivery' ? 'delivery' : 'quote';
        $prefix = $docType === 'delivery' ? 'DN' : 'QT';

        $itemIds = array_values(array_unique(array_filter(array_column($validated['items'], 'item_id'))));
        if (!empty($itemIds)) {
            $validCount = Item::where('store_id', $storeId)->whereIn('id', $itemIds)->count();
            if ($validCount !== count($itemIds)) {
                return response()->json(['error' => 'Cross-store items are not permitted in a store quotation or delivery note.'], 422);
            }
        }

        $quotation = Quotation::create([
            'id' => (string) Str::uuid(),
            'store_id' => $storeId,
            'quotation_no' => $prefix . '-' . date('Ymd') . '-' . random_int(1000, 9999),
            'doc_type' => $docType,
            'customer_id' => ($validated['customer_id'] ?? null) ?: null,
            'customer_name' => ($validated['customer_name'] ?? null) ?: 'Walk-in Customer',
            'staff_user_id' => $user?->id ? (string) $user->id : null,
            'pricing_tier' => $validated['pricing_tier'] ?? 'retail',
            'subtotal' => round((float) $validated['subtotal'], 2),
            'discount' => round((float) ($validated['discount'] ?? 0), 2),
            'tax' => round((float) ($validated['tax'] ?? 0), 2),
            'total' => round((float) $validated['total'], 2),
            'valid_until' => $validated['valid_until'] ?? now()->addDays(14)->toDateString(),
            'status' => $docType === 'delivery' ? 'delivery' : 'quote',
            'notes' => $validated['notes'] ?? null,
            'items' => $validated['items'],
        ]);

        return response()->json(['success' => true, 'quotation' => $quotation], 201);
    }

    /**
     * Mark a saved Quotation as converted into a Sale (scoped to store_id).
     */
    public function convertQuotation(Request $request, string $id)
    {
        $quotation = Quotation::findOrFail($id);
        $storeId = (string) $quotation->store_id;

        $user = $request->user();
        if ($user) {
            $access = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
            $isAdmin = !empty($access['is_admin']);
            $isOwner = in_array($storeId, $access['owned_store_ids'] ?? [], true);
            $isStaff = !empty($access['staff_roles_by_store'][$storeId])
                || ((string) ($access['assigned_store_id'] ?? '') === $storeId);
            if (!$isAdmin && !$isOwner && !$isStaff) {
                return response()->json(['error' => 'Unauthorized access to this store.'], 403);
            }
        }

        $quotation->status = 'converted';
        if ($request->filled('sale_id')) {
            $quotation->converted_sale_id = (string) $request->input('sale_id');
        }
        $quotation->save();

        return response()->json(['success' => true, 'quotation' => $quotation]);
    }
}
