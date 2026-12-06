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

        $isOwnerOrAdmin = !empty($ctx['is_owner']) || !empty($ctx['is_admin']);

        // Staff Isolation: Non-owner, non-admin staff accounts are strictly locked to their assigned store_id
        if (!$isOwnerOrAdmin) {
            $assignedId = $ctx['assigned_store_id'] ?? ($allowedStoreIds[0] ?? null);
            $activeStore = $assignedId ? Store::find($assignedId) : null;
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

        $activeStore = null;

        if ($storeId && (in_array($storeId, $allowedStoreIds, true) || !empty($ctx['is_admin']))) {
            $activeStore = Store::find($storeId);
        }

        // 1b. Restore user's persisted last_active_store_id (e.g. after logout/login)
        if (!$activeStore && !empty($user->last_active_store_id)) {
            $lastId = (string) $user->last_active_store_id;
            if (in_array($lastId, $allowedStoreIds, true) || !empty($ctx['is_admin'])) {
                $activeStore = Store::find($lastId);
            }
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

        if ($bType === 'restaurant') {
            return '/restaurant/dashboard';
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
        $isRestaurant = $bType === 'restaurant';

        // Dedicated Restaurant Pro Mode Guard
        if ($isRestaurant) {
            $blockedForRestaurant = [
                '/pharmacy',
                '/dental',
                '/dental-charting',
                '/dental-billing',
                '/dental-catalog',
                '/dental-doctors',
                '/patients',
                '/appointments',
                '/doctors',
            ];
            foreach ($blockedForRestaurant as $blocked) {
                if ($path === $blocked || str_starts_with($path, $blocked . '/')) {
                    return false;
                }
            }
            return true;
        }

        // Non-restaurant stores cannot access /restaurant/*
        if (str_starts_with($path, '/restaurant')) {
            return false;
        }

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
                '/dental/reports',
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
                '/dental/reports',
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

    /**
     * Evaluate per-user multi-store creation allowance and mode (default: 1 store per user).
     */
    public static function getStoreCreationPolicy(User $user): array
    {
        $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);

        // Staff users cannot create stores
        if (empty($ctx['is_admin']) && empty($ctx['is_owner']) && !empty($ctx['assigned_store_id'])) {
            return [
                'allowed' => false,
                'reason' => 'Staff accounts cannot create stores. Contact your store owner.',
                'current_count' => 0,
                'max_stores' => 0,
                'is_unlimited' => false,
                'multi_store_mode' => 'branch_only',
                'first_store_name' => null,
                'first_business_type' => null,
                'first_has_pharmacy_module' => false,
            ];
        }

        $ownedStores = Store::where('owner_user_id', $user->id)
            ->orderBy('created_at', 'asc')
            ->get(['id', 'store_name', 'business_type', 'has_pharmacy_module']);

        $currentCount = $ownedStores->count();
        $firstStore = $ownedStores->first();

        $isAdmin = !empty($ctx['is_admin']);
        $isUnlimited = $isAdmin || (bool) ($user->is_unlimited_stores ?? false);
        $overrideMax = $user->max_stores_override !== null ? (int) $user->max_stores_override : null;
        $maxStores = $isUnlimited ? null : (($overrideMax !== null && $overrideMax >= 1) ? $overrideMax : 1);
        $mode = ($user->multi_store_mode === 'independent' || $isAdmin) ? 'independent' : 'branch_only';

        // Default rule: 1 store for every new user; 2nd store requires Super Admin override or upgrade
        $allowed = $currentCount === 0 || $isUnlimited || ($maxStores !== null && $currentCount < $maxStores);
        $reason = null;
        if (!$allowed) {
            $reason = "Your account is limited to {$maxStores} store. Creating additional stores requires Super Admin authorization or an enterprise multi-store upgrade.";
        }

        return [
            'allowed' => $allowed,
            'reason' => $reason,
            'current_count' => $currentCount,
            'max_stores' => $maxStores,
            'is_unlimited' => $isUnlimited,
            'multi_store_mode' => $mode,
            'first_store_name' => $firstStore?->store_name,
            'first_business_type' => $firstStore?->business_type,
            'first_has_pharmacy_module' => (bool) ($firstStore?->has_pharmacy_module ?? false),
        ];
    }

    /**
     * Generate a real 14-day active trial license attached to a newly registered store.
     */
    public static function createTrialLicenseForStore(Store $store, User $owner): ?\App\Models\License
    {
        $existing = \App\Models\License::where('owner_user_id', $owner->id)
            ->where(function ($q) use ($store) {
                $q->where('store_id', $store->id)->orWhereNull('store_id');
            })
            ->first();

        if ($existing) {
            return $existing;
        }

        $plan = \App\Models\Plan::whereRaw('LOWER(name) = ?', ['free'])
            ->orWhereRaw('LOWER(name) LIKE ?', ['%trial%'])
            ->first()
            ?? \App\Models\Plan::orderBy('monthly_price', 'asc')->first();

        if (!$plan) {
            $plan = \App\Models\Plan::create([
                'name' => 'free',
                'max_users' => 10,
                'max_devices' => 5,
                'max_stores' => 1,
                'storage_limit' => 1000,
                'price' => 0,
                'monthly_price' => 0,
                'yearly_price' => 0,
                'duration' => 14,
                'features' => [
                    'pos' => true,
                    'inventory' => true,
                    'customers' => true,
                    'suppliers' => true,
                    'expenses' => true,
                    'reports' => true,
                    'stock_transfers' => true,
                    'staff_accounts' => true,
                    'accounting' => true,
                    'hrm_attendance' => true,
                    'payment_integrations' => true,
                    'dental' => true,
                    'pharmacy' => true,
                ],
                'is_active' => true,
            ]);
        }

        $trialFeatures = [
            'pos' => true,
            'inventory' => true,
            'customers' => true,
            'suppliers' => true,
            'expenses' => true,
            'reports' => true,
            'stock_transfers' => true,
            'staff_accounts' => true,
            'accounting' => true,
            'hrm_attendance' => true,
            'payment_integrations' => true,
            'dental' => true,
            'pharmacy' => true,
        ];

        $license = \App\Models\License::create([
            'license_key' => 'TRIAL-' . strtoupper(\Illuminate\Support\Str::random(10)),
            'owner_user_id' => $owner->id,
            'store_id' => $store->id,
            'plan_id' => $plan->id,
            'max_users' => max(10, (int) ($plan->max_users ?? 10)),
            'max_devices' => max(5, (int) ($plan->max_devices ?? 5)),
            'start_date' => now()->toDateString(),
            'expiry_date' => now()->addDays(14)->toDateString(),
            'status' => 'active',
            'features_enabled' => $trialFeatures,
        ]);

        PerformanceCache::forgetStoreLicenseContext((string) $store->id);

        return $license;
    }

    /**
     * Check whether the authenticated user is authorized to access/mutate a given store_id.
     */
    public static function canUserAccessStore(?User $user, ?string $storeId): bool
    {
        if (!$user || !$storeId) {
            return false;
        }

        $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
        if (!empty($ctx['is_admin'])) {
            return true;
        }

        $allowed = array_values(array_unique(array_filter(array_merge(
            $ctx['owned_store_ids'] ?? [],
            array_keys($ctx['staff_roles_by_store'] ?? []),
            !empty($ctx['assigned_store_id']) ? [$ctx['assigned_store_id']] : []
        ))));

        return in_array((string) $storeId, array_map('strval', $allowed), true);
    }

    /**
     * Check whether the authenticated user has store management authority (owner/admin/manager) for a store.
     */
    public static function canManageStoreStaff(?User $user, ?string $storeId): bool
    {
        if (!$user || !$storeId) {
            return false;
        }

        $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
        if (!empty($ctx['is_admin'])) {
            return true;
        }

        if (!self::canUserAccessStore($user, $storeId)) {
            return false;
        }

        $ownedIds = array_map('strval', $ctx['owned_store_ids'] ?? []);
        if (in_array((string) $storeId, $ownedIds, true) || Store::where('id', $storeId)->where('owner_user_id', $user->id)->exists()) {
            return true;
        }

        $staffRole = strtolower((string) ($ctx['staff_roles_by_store'][$storeId] ?? ''));
        if ($staffRole === '') {
            $staff = \App\Models\StaffAccount::where('store_id', $storeId)
                ->where('is_active', true)
                ->where(function ($q) use ($user) {
                    $q->where('user_id', $user->id)->orWhere('email', $user->email);
                })
                ->first();
            $staffRole = strtolower((string) ($staff->role ?? ''));
        }

        return in_array($staffRole, ['admin', 'clinic_admin', 'pharmacy_manager'], true);
    }

    /**
     * Return whitelisted assignable staff roles for a store's business_type.
     */
    public static function allowedRolesForStore(?Store $store): array
    {
        $bType = $store?->business_type ?? 'standard_retail';
        $isDental = in_array($bType, ['dental_clinic', 'dental'], true);
        $isPharmacy = $bType === 'pharmacy' || (!empty($store?->has_pharmacy_module) && !$isDental);

        if ($isPharmacy) {
            return ['pharmacy_manager', 'pharmacist', 'doctor', 'resident_doctor', 'dispensary_tech', 'hr_manager', 'hrm_officer', 'hrm_staff'];
        }
        if ($isDental) {
            return ['clinic_admin', 'admin', 'dentist', 'dental_doctor', 'receptionist', 'front_desk', 'cashier', 'billing_clerk', 'hr_manager', 'hrm_officer', 'hrm_staff'];
        }
        if ($bType === 'hrm') {
            return ['admin', 'hr_manager', 'hrm_officer', 'hrm_staff'];
        }

        return ['admin', 'accountant', 'inventory_manager', 'cashier', 'staff', 'hr_manager', 'hrm_officer', 'hrm_staff'];
    }
}

