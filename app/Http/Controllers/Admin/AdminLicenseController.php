<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\License;
use App\Models\Plan;
use App\Services\LicenseAuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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
}

