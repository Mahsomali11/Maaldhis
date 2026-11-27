<?php

namespace App\Support;

use Illuminate\Http\Request;
use App\Models\User;
use App\Models\Store;

class StoreAccessHelper
{
    /**
     * Resolve the active store for the given request and user.
     */
    public static function resolveActiveStore(Request $request, ?User $user = null, ?array $ctx = null): ?Store
    {
        if ($request->attributes->has('resolved_active_store')) {
            return $request->attributes->get('resolved_active_store');
        }

        if (!$user) {
            $user = $request->user();
        }
        if (!$user) {
            return null;
        }

        if (!$ctx) {
            $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
        }

        // 1. Check cookie or raw $_COOKIE or session or header
        $storeId = $request->cookie('active_store_id') 
            ?? ($_COOKIE['active_store_id'] ?? null)
            ?? ($request->hasSession() ? $request->session()->get('active_store_id') : null)
            ?? $request->header('X-Store-Id');

        $allowedStoreIds = array_values(array_unique(array_filter(array_merge(
            $ctx['owned_store_ids'] ?? [],
            array_keys($ctx['staff_roles_by_store'] ?? [])
        ))));

        $activeStore = null;

        if ($storeId && (in_array($storeId, $allowedStoreIds, true) || !empty($ctx['is_admin']))) {
            $activeStore = Store::find($storeId);
        }

        // 2. Fallback to assigned store
        if (!$activeStore && !empty($ctx['assigned_store_id'])) {
            $activeStore = Store::find($ctx['assigned_store_id']);
        }

        // 3. Fallback to best populated owned store (preferring stores with actual data over empty "My Store" placeholders)
        if (!$activeStore && !empty($ctx['owned_store_ids'])) {
            $activeStore = self::selectPreferredOwnedStore($ctx['owned_store_ids']);
        }

        // 4. Contextual Route Awareness:
        // If user is accessing a module-specific URL but activeStore doesn't match the module,
        // automatically switch to the user's matching store for that module if they have one.
        $path = '/' . ltrim($request->path(), '/');

        if (str_starts_with($path, '/pharmacy')) {
            if (!$activeStore || ($activeStore->business_type !== 'pharmacy' && empty($activeStore->has_pharmacy_module))) {
                $pharmacyStore = Store::whereIn('id', $allowedStoreIds)
                    ->where(function ($q) {
                        $q->where('business_type', 'pharmacy')
                          ->orWhere('has_pharmacy_module', true);
                    })
                    ->first();
                if ($pharmacyStore) {
                    $activeStore = $pharmacyStore;
                }
            }
        } elseif (str_starts_with($path, '/dental') || in_array($path, ['/patients', '/appointments', '/doctors', '/dental-doctors'], true)) {
            if (!$activeStore || !in_array($activeStore->business_type, ['dental_clinic', 'dental'], true)) {
                $dentalStore = Store::whereIn('id', $allowedStoreIds)
                    ->whereIn('business_type', ['dental_clinic', 'dental'])
                    ->first();
                if ($dentalStore) {
                    $activeStore = $dentalStore;
                }
            }
        } elseif (in_array($path, ['/start-sale', '/pos', '/inventory', '/categories', '/sales-report'], true)) {
            if ($activeStore && in_array($activeStore->business_type, ['pharmacy', 'dental_clinic', 'dental', 'hrm'], true)) {
                $retailStore = Store::whereIn('id', $allowedStoreIds)
                    ->whereNotIn('business_type', ['pharmacy', 'dental_clinic', 'dental', 'hrm'])
                    ->first();
                if ($retailStore) {
                    $activeStore = $retailStore;
                }
            }
        }

        if ($activeStore) {
            $request->attributes->set('resolved_active_store', $activeStore);
            if ($request->hasSession()) {
                $request->session()->put('active_store_id', $activeStore->id);
            }
            try {
                cookie()->queue('active_store_id', $activeStore->id, 525600, '/', null, false, false);
            } catch (\Throwable $_) {}
        }

        return $activeStore;
    }

    /**
     * Pick the most populated/active owned store instead of an empty "My Store" placeholder.
     */
    public static function selectPreferredOwnedStore(array $ownedStoreIds): ?Store
    {
        $stores = Store::whereIn('id', $ownedStoreIds)->orderBy('created_at')->get();
        if ($stores->count() <= 1) {
            return $stores->first();
        }

        $ids = $stores->pluck('id')->all();
        $scores = array_fill_keys($ids, 0);

        $countTables = ['items', 'sales', 'pharmacy_medicines', 'patients', 'employees'];
        foreach ($countTables as $table) {
            try {
                if (\Illuminate\Support\Facades\Schema::hasTable($table)) {
                    $rows = \Illuminate\Support\Facades\DB::table($table)
                        ->select('store_id', \Illuminate\Support\Facades\DB::raw('COUNT(*) as cnt'))
                        ->whereIn('store_id', $ids)
                        ->groupBy('store_id')
                        ->get();
                    foreach ($rows as $r) {
                        $scores[$r->store_id] = ($scores[$r->store_id] ?? 0) + (int) $r->cnt;
                    }
                }
            } catch (\Throwable $_) {}
        }

        return $stores->sort(function (Store $a, Store $b) use ($scores) {
            $aScore = $scores[$a->id] ?? 0;
            $bScore = $scores[$b->id] ?? 0;
            $aHasData = $aScore > 0 ? 1 : 0;
            $bHasData = $bScore > 0 ? 1 : 0;
            if ($aHasData !== $bHasData) {
                return $bHasData <=> $aHasData;
            }
            if ($aScore !== $bScore) {
                return $bScore <=> $aScore;
            }
            $aIsPlaceholder = strtolower(trim((string) $a->store_name)) === 'my store' ? 1 : 0;
            $bIsPlaceholder = strtolower(trim((string) $b->store_name)) === 'my store' ? 1 : 0;
            if ($aIsPlaceholder !== $bIsPlaceholder) {
                return $aIsPlaceholder <=> $bIsPlaceholder;
            }
            return strcmp((string) $a->created_at, (string) $b->created_at);
        })->first();
    }

    /**
     * Determine whether a store role is strictly scoped to HRM & Biometric Attendance.
     */
    public static function isHrmOnlyRole(?string $role): bool
    {
        return in_array(strtolower(trim((string) $role)), ['hr_manager', 'hrm_officer', 'hrm_staff'], true);
    }

    /**
     * Check if a route is allowed for an HRM-only staff role on any store type.
     */
    public static function isRouteAllowedForRole(string $pathname, ?string $role): bool
    {
        if (!self::isHrmOnlyRole($role)) {
            return true;
        }

        $path = '/' . ltrim($pathname, '/');
        $allowedPrefixes = [
            '/hrm/attendance',
            '/hrm-attendance',
            '/attendance',
            '/hrm/employees',
            '/hrm/departments',
            '/hrm/shifts',
            '/hrm/leaves',
            '/hrm/devices',
            '/profile',
            '/help',
            '/learning-center',
        ];

        foreach ($allowedPrefixes as $prefix) {
            if ($path === $prefix || str_starts_with($path, $prefix . '/')) {
                return true;
            }
        }

        return false;
    }

    /**
     * Get the default landing route strictly based on the store's immutable business type and user role.
     */
    public static function getLandingRouteForStore(?Store $store, ?string $role = null): string
    {
        if (self::isHrmOnlyRole($role)) {
            return '/hrm/attendance';
        }

        if (!$store) {
            return '/dashboard';
        }

        $bType = $store->business_type;
        $isDental = in_array($bType, ['dental_clinic', 'dental'], true);
        $isPharmacy = $bType === 'pharmacy' || (!empty($store->has_pharmacy_module) && !$isDental);

        if ($isPharmacy) {
            return '/pharmacy/dashboard';
        }

        if ($isDental) {
            return '/dental/dashboard';
        }

        return '/dashboard';
    }

    /**
     * Check if a route is authorized for the given store's business type.
     */
    public static function isRouteAllowedForStore(string $pathname, ?Store $store): bool
    {
        if (!$store) {
            return true;
        }

        $path = '/' . ltrim($pathname, '/');
        $bType = $store->business_type;
        $isDental = in_array($bType, ['dental_clinic', 'dental'], true);
        $isPharmacy = $bType === 'pharmacy' || (!empty($store->has_pharmacy_module) && !$isDental);

        // Dedicated Pharmacy Mode Guard
        if ($isPharmacy) {
            $blockedForPharmacy = [
                '/start-sale',
                '/pos',
                '/sale',
                '/inventory',
                '/categories',
                '/stock-report',
                '/dental-charting',
                '/dental-billing',
                '/dental-catalog',
                '/dental-doctors',
            ];
            foreach ($blockedForPharmacy as $blocked) {
                if ($path === $blocked || str_starts_with($path, $blocked . '/')) {
                    return false;
                }
            }
            return true;
        }

        // Dental Clinic Mode Guard
        if ($isDental) {
            $blockedForDental = [
                '/start-sale',
                '/pos',
                '/sale',
                '/inventory',
                '/categories',
                '/sales-report',
                '/stock-report',
            ];
            foreach ($blockedForDental as $blocked) {
                if ($path === $blocked || str_starts_with($path, $blocked . '/')) {
                    return false;
                }
            }
            if (str_starts_with($path, '/pharmacy') && empty($store->has_pharmacy_module)) {
                return false;
            }
            return true;
        }

        // Dedicated HRM & Biometric Attendance Mode Guard
        if ($bType === 'hrm') {
            $blockedForHrm = [
                '/start-sale',
                '/pos',
                '/sale',
                '/inventory',
                '/categories',
                '/sales-report',
                '/stock-report',
                '/stock-transfers',
                '/returns',
                '/receipt-history',
                '/purchases',
                '/suppliers',
                '/customers',
                '/credit-record',
                '/expenses',
                '/cash-flow',
                '/payment-accounts',
                '/patients',
                '/appointments',
                '/doctors',
                '/dental-charting',
                '/dental-billing',
                '/dental-catalog',
                '/dental-doctors',
            ];
            foreach ($blockedForHrm as $blocked) {
                if ($path === $blocked || str_starts_with($path, $blocked . '/')) {
                    return false;
                }
            }
            if (str_starts_with($path, '/dental') || str_starts_with($path, '/pharmacy') || str_starts_with($path, '/accounting')) {
                return false;
            }
            return true;
        }

        // Retail & Grocery Mode Guard
        if (str_starts_with($path, '/dental') || in_array($path, ['/patients', '/appointments', '/doctors', '/dental-doctors'], true)) {
            return false;
        }
        if (str_starts_with($path, '/pharmacy') && !$isPharmacy) {
            return false;
        }

        return true;
    }
}

