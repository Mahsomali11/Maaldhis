<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Models\Sale;
use App\Models\CustomerDebt;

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
}
