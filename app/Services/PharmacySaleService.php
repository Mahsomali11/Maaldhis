<?php

namespace App\Services;

use App\Models\Payment;
use App\Models\PharmacySale;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class PharmacySaleService
{
    /**
     * Resolve the matching payment_accounts ID for a pharmacy sale payment method.
     */
    public static function resolvePaymentAccountId(string $storeId, ?string $paymentAccountId, ?string $paymentMethod): ?string
    {
        if (!Schema::hasTable('payment_accounts')) {
            return $paymentAccountId;
        }

        if (!empty($paymentAccountId)) {
            $exists = DB::table('payment_accounts')
                ->where('id', $paymentAccountId)
                ->where('store_id', $storeId)
                ->exists();
            if ($exists) {
                return $paymentAccountId;
            }
        }

        $method = strtolower((string) ($paymentMethod ?? 'cash'));
        $baseQuery = DB::table('payment_accounts')->where('store_id', $storeId);

        if (str_contains($method, 'mobile') || str_contains($method, 'mpesa') || str_contains($method, 'evc') || str_contains($method, 'zaad') || str_contains($method, 'edahab')) {
            $matched = (clone $baseQuery)
                ->where('is_active', true)
                ->where(function ($q) {
                    $q->where('account_type', 'Mobile Money')
                      ->orWhere('account_name', 'like', '%Mobile%')
                      ->orWhere('account_name', 'like', '%M-Pesa%')
                      ->orWhere('account_name', 'like', '%EVC%')
                      ->orWhere('account_name', 'like', '%Zaad%')
                      ->orWhere('account_name', 'like', '%eDahab%');
                })
                ->value('id');
            if ($matched) {
                return $matched;
            }
        } elseif (str_contains($method, 'card')) {
            $matched = (clone $baseQuery)
                ->where('is_active', true)
                ->where('account_type', 'Card')
                ->value('id');
            if ($matched) {
                return $matched;
            }
        } elseif (str_contains($method, 'bank')) {
            $matched = (clone $baseQuery)
                ->where('is_active', true)
                ->where('account_type', 'Bank')
                ->value('id');
            if ($matched) {
                return $matched;
            }
        } else {
            $matched = (clone $baseQuery)
                ->where('is_active', true)
                ->where(function ($q) {
                    $q->where('account_type', 'Cash')
                      ->orWhere('account_name', 'like', '%Cash%');
                })
                ->value('id');
            if ($matched) {
                return $matched;
            }
        }

        return DB::table('payment_accounts')
            ->where('store_id', $storeId)
            ->orderByDesc('is_active')
            ->orderBy('created_at', 'asc')
            ->value('id');
    }

    /**
     * Normalize method label to fit payments.method convention.
     */
    public static function normalizePaymentMethod(?string $method): string
    {
        $m = strtolower(trim((string) ($method ?? 'cash')));
        if ($m === '' || str_contains($m, 'cash')) {
            return 'cash';
        }
        if (str_contains($m, 'mobile') || str_contains($m, 'mpesa') || str_contains($m, 'm-pesa') || str_contains($m, 'evc') || str_contains($m, 'zaad') || str_contains($m, 'edahab')) {
            return 'mpesa';
        }
        if (str_contains($m, 'card')) {
            return 'card';
        }
        if (str_contains($m, 'bank')) {
            return 'bank';
        }
        if ($m === 'credit') {
            return 'cash';
        }
        return $m;
    }

    /**
     * Resolve the canonical payment method ('cash'|'mpesa'|'card'|'bank') from the linked
     * PaymentAccount when available, falling back cleanly to the normalized sale method.
     */
    public static function resolveMethodFromAccount(?string $accountId, ?string $fallbackMethod = 'cash'): string
    {
        if (!empty($accountId) && Schema::hasTable('payment_accounts')) {
            $acc = DB::table('payment_accounts')
                ->where('id', $accountId)
                ->first(['account_type', 'account_name']);
            if ($acc) {
                $combined = trim((string) (($acc->account_type ?? '') . ' ' . ($acc->account_name ?? '')));
                $lower = strtolower($combined);
                if (str_contains($lower, 'mobile') || str_contains($lower, 'mpesa') || str_contains($lower, 'm-pesa') || str_contains($lower, 'evc') || str_contains($lower, 'zaad') || str_contains($lower, 'edahab')) {
                    return 'mpesa';
                }
                if (str_contains($lower, 'card')) {
                    return 'card';
                }
                if (str_contains($lower, 'bank')) {
                    return 'bank';
                }
                return 'cash';
            }
        }
        return self::normalizePaymentMethod($fallbackMethod);
    }

    /**
     * Create or update a corresponding Cash Ledger / Payment Account entry in `payments`
     * whenever a pharmacy dispensing sale receives payment at checkout.
     * Excludes subsequent credit repayments tracked in `debt_collection` payments so
     * updating `pharmacy_sales.paid_amount` on debt settlement never double-counts inflows.
     */
    public static function syncSaleToPaymentLedger(PharmacySale $sale, ?string $actorUserId = null): ?Payment
    {
        if (!Schema::hasTable('payments')) {
            return null;
        }

        $totalPaid = (float) ($sale->paid_amount ?? 0);
        $settledDebt = 0.0;
        if (Schema::hasTable('customer_debts') && !empty($sale->invoice_number)) {
            $debts = DB::table('customer_debts')
                ->where('store_id', $sale->store_id)
                ->where('notes', 'like', '%' . $sale->invoice_number . '%')
                ->get(['original_amount', 'balance_amount']);
            foreach ($debts as $d) {
                $settledDebt += max(0.0, (float) $d->original_amount - (float) $d->balance_amount);
            }
        }

        $checkoutPaidAmount = round(max(0.0, $totalPaid - $settledDebt), 2);
        if ($checkoutPaidAmount <= 0) {
            return null;
        }

        $targetAccountId = self::resolvePaymentAccountId(
            (string) $sale->store_id,
            $sale->payment_account_id ? (string) $sale->payment_account_id : null,
            $sale->payment_method
        );

        if ($targetAccountId && empty($sale->payment_account_id)) {
            $sale->payment_account_id = $targetAccountId;
            $sale->saveQuietly();
        }

        $resolvedMethod = self::resolveMethodFromAccount($targetAccountId, $sale->payment_method);

        $existing = Payment::withoutGlobalScopes()
            ->where('store_id', $sale->store_id)
            ->where('reference', $sale->invoice_number)
            ->where('payment_type', 'pharmacy_sale')
            ->first();

        if ($existing) {
            $needsUpdate = false;
            if ($targetAccountId && empty($existing->payment_account_id)) {
                $existing->payment_account_id = $targetAccountId;
                $needsUpdate = true;
            }
            if ($resolvedMethod !== '' && $existing->method !== $resolvedMethod) {
                $existing->method = $resolvedMethod;
                $needsUpdate = true;
            }
            if (abs((float) $existing->amount - $checkoutPaidAmount) > 0.001) {
                $existing->amount = $checkoutPaidAmount;
                $needsUpdate = true;
            }
            if ($needsUpdate) {
                $existing->saveQuietly();
            }
            return $existing;
        }

        $userId = $actorUserId
            ?? Auth::id()
            ?? DB::table('stores')->where('id', $sale->store_id)->value('owner_user_id')
            ?? DB::table('users')->value('id');

        $timestamp = $sale->created_at ?? now();

        $payment = new Payment([
            'id' => (string) Str::uuid(),
            'store_id' => $sale->store_id,
            'sale_id' => null,
            'customer_id' => null,
            'supplier_id' => null,
            'payment_type' => 'pharmacy_sale',
            'direction' => 'in',
            'method' => $resolvedMethod,
            'amount' => $checkoutPaidAmount,
            'reference' => $sale->invoice_number,
            'created_by' => $userId,
            'payment_account_id' => $targetAccountId,
        ]);
        $payment->created_at = $timestamp;
        $payment->updated_at = $sale->updated_at ?? $timestamp;
        $payment->saveQuietly();

        return $payment;
    }

    /**
     * Backfill all completed/paid pharmacy_sales missing a matching payments ledger entry.
     */
    public static function syncMissingPharmacySalesPayments(): int
    {
        if (!Schema::hasTable('pharmacy_sales') || !Schema::hasTable('payments')) {
            return 0;
        }

        $syncedCount = 0;
        $sales = PharmacySale::where('paid_amount', '>', 0)->get();

        foreach ($sales as $sale) {
            $hadPayment = Payment::withoutGlobalScopes()
                ->where('store_id', $sale->store_id)
                ->where('reference', $sale->invoice_number)
                ->where('payment_type', 'pharmacy_sale')
                ->exists();

            $payment = self::syncSaleToPaymentLedger($sale, null);
            if ($payment && !$hadPayment) {
                $syncedCount++;
            }
        }

        return $syncedCount;
    }
}

