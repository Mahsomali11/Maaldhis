<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\License;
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

        $rows = collect();

        if (Schema::hasTable('license_extension_logs')) {
            $extLogs = DB::table('license_extension_logs')->orderByDesc('created_at')->limit(400)->get();
            foreach ($extLogs as $ext) {
                $lic = !empty($ext->license_id) ? $licensesById->get($ext->license_id) : null;
                $storeId = $ext->store_id ?? $lic?->store_id;
                $planId = $ext->plan_id ?? $lic?->plan_id;
                $owner = $lic?->owner_user_id ? $usersById->get($lic->owner_user_id) : null;

                $rows->push([
                    'id' => 'ext_' . $ext->id,
                    'source' => 'license_extension',
                    'reference' => 'LICEXT-' . $ext->id,
                    'license_id' => $ext->license_id ?? null,
                    'license_key' => $lic?->license_key ?? '—',
                    'store_id' => $storeId,
                    'store_name' => $storeId ? ($storesById[$storeId] ?? 'Store') : '—',
                    'owner_name' => $owner ? ($owner->full_name ?: ($owner->name ?: $owner->email)) : '—',
                    'plan_name' => $planId ? ($plansById[$planId] ?? 'Plan') : '—',
                    'billing_status' => $ext->billing_status ?? 'paid',
                    'action_type' => $ext->action_type ?? 'extension',
                    'amount' => (float) ($ext->amount ?? 0),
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
                $ref = (string) ($pp->reference ?? $pp->transaction_id ?? $pp->id);
                if (str_starts_with($ref, 'LICEXT-')) {
                    continue; // Already represented above
                }
                $storeId = $pp->store_id ?? null;
                $planId = $pp->plan_id ?? null;
                $owner = !empty($pp->user_id) ? $usersById->get($pp->user_id) : null;

                $rows->push([
                    'id' => 'pp_' . $pp->id,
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
                    'amount' => (float) ($pp->amount ?? 0),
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
}

