<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PharmacyPermissionHelper
{
    public const ALLOWED_ROLES = [
        'admin',
        'owner',
        'pharmacy_manager',
        'pharmacist',
        'clinic_admin',
        'inventory_manager',
        'accountant',
    ];

    public static function authorize(Request $request, string $storeId, string $actionLabel): ?JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email);
        if (!empty($ctx['is_admin']) || !empty($ctx['is_owner']) || in_array($storeId, $ctx['owned_store_ids'] ?? [], true)) {
            return null;
        }

        $role = strtolower((string) (
            $request->attributes->get('store_role')
            ?? ($ctx['staff_roles_by_store'][$storeId] ?? null)
            ?? ($ctx['role'] ?? 'staff')
        ));

        if (in_array($role, self::ALLOWED_ROLES, true)) {
            return null;
        }

        return response()->json([
            'error' => "Forbidden: Your role ({$role}) does not have permission to {$actionLabel}.",
            'message' => "Forbidden: Your role ({$role}) does not have permission to {$actionLabel}.",
        ], 403);
    }
}

