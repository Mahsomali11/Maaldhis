<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\License;
use App\Models\LicenseExtensionLog;
use App\Models\Plan;
use App\Services\LicenseAuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;

/**
 * Admin endpoints for license billing/extension/upgrade audit history and manual actions.
 */
class AdminLicenseController extends Controller
{
    public function __construct(protected LicenseAuditService $auditService)
    {
    }

    /**
     * Return per-license payment, extension, and upgrade summary metrics for all licenses.
     */
    public function summaries(): JsonResponse
    {
        $licenses = License::select('id', 'owner_user_id', 'store_id', 'plan_id', 'expiry_date', 'status')->get();
        return response()->json([
            'summaries' => $this->auditService->getAuditSummariesForLicenses($licenses),
        ]);
    }

    /**
     * Return summary counters and full chronological audit history for one license.
     */
    public function history(string $id): JsonResponse
    {
        $license = License::with('plans:id,name')->findOrFail($id);
        return response()->json($this->auditService->getLicenseHistory($license));
    }

    /**
     * Extend a license with mandatory Paid / Credit / Warning Extend billing classification.
     */
    public function extend(Request $request, string $id): JsonResponse
    {
        $license = License::findOrFail($id);

        $validated = $request->validate([
            'new_expiry_date' => 'required|date',
            'billing_status' => 'required|in:paid,credit,warning_extend',
            'amount' => 'nullable|numeric|min:0',
            'duration_label' => 'nullable|string|max:120',
            'notes' => 'nullable|string|max:1000',
        ]);

        try {
            $result = $this->auditService->extendLicense($license, $validated, $request->user());
            return response()->json($result, 200);
        } catch (InvalidArgumentException $e) {
            return response()->json([
                'message' => $e->getMessage(),
                'errors' => ['billing_status' => [$e->getMessage()]],
            ], 422);
        }
    }

    /**
     * Change/upgrade a license's plan and append upgrade audit history.
     */
    public function changePlan(Request $request, string $id): JsonResponse
    {
        $license = License::findOrFail($id);

        $validated = $request->validate([
            'plan_id' => 'required|exists:plans,id',
            'new_expiry_date' => 'required|date',
            'billing_status' => 'nullable|in:paid,credit,warning_extend',
            'amount' => 'nullable|numeric|min:0',
            'notes' => 'nullable|string|max:1000',
        ]);

        $newPlan = Plan::findOrFail($validated['plan_id']);

        try {
            $result = $this->auditService->changePlan($license, $newPlan, $validated, $request->user());
            return response()->json($result, 200);
        } catch (InvalidArgumentException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * Dedicated License Billing feed (payments, paid/credit/warning renewals & extensions)
     * strictly separated from general audit history.
     */
    public function billingIndex(Request $request): JsonResponse
    {
        $storesById = DB::table('stores')->pluck('store_name', 'id')->all();
        $plansById = DB::table('plans')->pluck('name', 'id')->all();
        $usersById = DB::table('users')->select('id', 'full_name', 'name', 'email')->get()->keyBy('id');
        $licensesById = License::select('id', 'license_key', 'store_id', 'plan_id', 'owner_user_id', 'status', 'expiry_date')->get()->keyBy('id');
        $accountsById = Schema::hasTable('platform_payment_accounts')
            ? DB::table('platform_payment_accounts')->pluck('account_name', 'id')->all()
            : [];

        $rows = collect();

        if (Schema::hasTable('license_extension_logs')) {
            $extLogs = DB::table('license_extension_logs')->orderByDesc('created_at')->limit(400)->get();
            foreach ($extLogs as $ext) {
                $lic = !empty($ext->license_id) ? $licensesById->get($ext->license_id) : null;
                $storeId = $ext->store_id ?? $lic?->store_id;
                $planId = $ext->plan_id ?? $lic?->plan_id;
                $owner = $lic?->owner_user_id ? $usersById->get($lic->owner_user_id) : null;
                $amount = (float) ($ext->amount ?? 0);
                $status = $ext->billing_status ?? 'paid';
                $paidAmount = ($status === 'paid' && (float) ($ext->paid_amount ?? 0) == 0 && $amount > 0)
                    ? $amount
                    : (float) ($ext->paid_amount ?? 0);
                $remainingBalance = $status === 'credit' ? round(max(0.0, $amount - $paidAmount), 2) : 0.0;
                $accId = $ext->platform_payment_account_id ?? null;

                $rows->push([
                    'id' => 'ext_' . $ext->id,
                    'log_id' => $ext->id,
                    'source' => 'license_extension',
                    'reference' => 'LICEXT-' . $ext->id,
                    'license_id' => $ext->license_id ?? null,
                    'license_key' => $lic?->license_key ?? '—',
                    'store_id' => $storeId,
                    'store_name' => $storeId ? ($storesById[$storeId] ?? 'Store') : '—',
                    'owner_name' => $owner ? ($owner->full_name ?: ($owner->name ?: $owner->email)) : '—',
                    'plan_name' => $planId ? ($plansById[$planId] ?? 'Plan') : '—',
                    'billing_status' => $status,
                    'action_type' => $ext->action_type ?? $ext->event_type ?? 'extension',
                    'amount' => $amount,
                    'paid_amount' => round($paidAmount, 2),
                    'remaining_balance' => $remainingBalance,
                    'platform_payment_account_id' => $accId,
                    'payment_account_name' => $accId ? ($accountsById[$accId] ?? null) : null,
                    'payment_reference' => $ext->payment_reference ?? null,
                    'settled_at' => $ext->settled_at ?? null,
                    'duration_label' => $ext->duration_label ?? '—',
                    'new_expiry_date' => $ext->new_expiry_date ?? null,
                    'notes' => $ext->notes ?? null,
                    'billed_at' => (string) $ext->created_at,
                ]);
            }
        }

        if (Schema::hasTable('platform_payments')) {
            $pPayments = DB::table('platform_payments')->orderByDesc('created_at')->limit(300)->get();
            foreach ($pPayments as $pp) {
                $ref = (string) ($pp->reference ?? $pp->reference_number ?? $pp->transaction_id ?? $pp->id);
                if (str_starts_with($ref, 'LICEXT-') || !empty($pp->license_extension_log_id)) {
                    continue; // Already represented above
                }
                $storeId = $pp->store_id ?? null;
                $planId = $pp->plan_id ?? null;
                $owner = !empty($pp->user_id) ? $usersById->get($pp->user_id) : null;
                $accId = $pp->platform_payment_account_id ?? null;
                $amount = (float) ($pp->amount ?? 0);

                $rows->push([
                    'id' => 'pp_' . $pp->id,
                    'log_id' => null,
                    'source' => 'platform_payment',
                    'reference' => $ref,
                    'license_id' => $pp->license_id ?? null,
                    'license_key' => ($pp->license_id && $licensesById->get($pp->license_id)) ? $licensesById->get($pp->license_id)->license_key : '—',
                    'store_id' => $storeId,
                    'store_name' => $storeId ? ($storesById[$storeId] ?? 'Store') : '—',
                    'owner_name' => $owner ? ($owner->full_name ?: ($owner->name ?: $owner->email)) : '—',
                    'plan_name' => $planId ? ($plansById[$planId] ?? 'Plan') : '—',
                    'billing_status' => strtolower((string) ($pp->status ?? 'paid')) === 'completed' ? 'paid' : ($pp->status ?? 'paid'),
                    'action_type' => $pp->payment_method ?? 'payment',
                    'amount' => $amount,
                    'paid_amount' => $amount,
                    'remaining_balance' => 0.0,
                    'platform_payment_account_id' => $accId,
                    'payment_account_name' => $accId ? ($accountsById[$accId] ?? null) : ($pp->payment_method ?? null),
                    'payment_reference' => $pp->reference_number ?? null,
                    'settled_at' => (string) $pp->created_at,
                    'duration_label' => $pp->billing_cycle ?? '—',
                    'new_expiry_date' => null,
                    'notes' => $pp->notes ?? null,
                    'billed_at' => (string) $pp->created_at,
                ]);
            }
        }

        $sorted = $rows->sortByDesc('billed_at')->values();

        return response()->json([
            'billing_records' => $sorted,
            'stores' => DB::table('stores')->select('id', 'store_name')->orderBy('store_name')->get(),
        ]);
    }

    /**
     * Settle (full or partial) a CREDIT license extension/upgrade against a Platform Payment Account.
     */
    public function settleCredit(Request $request, string $logId): JsonResponse
    {
        $log = LicenseExtensionLog::findOrFail($logId);

        $validated = $request->validate([
            'platform_payment_account_id' => 'required|uuid|exists:platform_payment_accounts,id',
            'amount' => 'nullable|numeric|min:0',
            'payment_date' => 'nullable|date',
            'payment_reference' => 'nullable|string|max:120',
            'notes' => 'nullable|string|max:1000',
        ]);

        try {
            $result = $this->auditService->settleCreditExtension($log, $validated, $request->user());
            return response()->json($result, 200);
        } catch (InvalidArgumentException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * Return a complete per-license billing & payment statement.
     */
    public function statement(string $id): JsonResponse
    {
        $license = License::with('plans:id,name,price')->findOrFail($id);
        return response()->json($this->auditService->getLicenseStatement($license));
    }
}

