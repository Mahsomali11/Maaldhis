<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Illuminate\Support\Facades\Auth;
use App\Support\PerformanceCache;
use App\Support\StoreAccessHelper;

/**
 * StoreRouteGuardMiddleware
 * Strictly guards multi-tenant store routing boundaries based on immutable store business_type.
 * Prevents Pharmacy stores from viewing or rendering Retail POS or Dental components.
 */
class StoreRouteGuardMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!Auth::check()) {
            return $next($request);
        }

        $user = Auth::user();
        $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);

        // Platform Admins have bypass across all routes
        if (!empty($ctx['is_admin'])) {
            return $next($request);
        }

        $activeStore = StoreAccessHelper::resolveActiveStore($request, $user, $ctx);
        $userStoreRole = !empty($ctx['is_owner']) ? 'owner' : ($ctx['role'] ?? 'staff');
        $path = '/' . ltrim($request->path(), '/');

        // Enforce strict HRM-only boundary for HR Officer / hr_manager staff accounts on any store
        if (StoreAccessHelper::isHrmOnlyRole($userStoreRole)) {
            if (!StoreAccessHelper::isRouteAllowedForRole($path, $userStoreRole)) {
                if ($request->expectsJson()) {
                    return response()->json([
                        'error' => 'Forbidden: Your account is scoped to HRM & Attendance only.',
                        'redirect' => '/hrm/attendance',
                    ], 403);
                }
                return redirect('/hrm/attendance');
            }
            return $next($request);
        }

        if (!$activeStore) {
            return $next($request);
        }

        // Strict License Enforcement: block stores with No License or Expired/Suspended/Cancelled license
        $licenseBypassPaths = [
            '/license-blocked',
            '/upgrade',
            '/create-store',
            '/select-store',
            '/profile',
            '/help',
            '/learning-center',
            '/logout',
        ];
        if (!in_array($path, $licenseBypassPaths, true)) {
            $licCtx = PerformanceCache::getStoreLicenseContext((string) $activeStore->id);
            $licStatus = strtolower((string) ($licCtx['status'] ?? 'none'));
            $daysLeft = $licCtx['days_remaining'] ?? -1;
            $isLicValid = $licCtx
                && !empty($licCtx['has_license'])
                && $licStatus === 'active'
                && (int) $daysLeft >= 0;

            if (!$isLicValid) {
                if ($request->expectsJson()) {
                    return response()->json([
                        'error' => 'Your store license is missing or expired. Please renew or upgrade your plan to continue.',
                        'redirect' => '/license-blocked',
                    ], 403);
                }
                return redirect('/license-blocked');
            }
        }

        // Handle generic /dashboard landing route strictly:
        if ($path === '/dashboard' || $path === '/') {
            $landingRoute = StoreAccessHelper::getLandingRouteForStore($activeStore);
            if ($landingRoute !== '/dashboard' && $landingRoute !== $path) {
                return redirect($landingRoute);
            }
            return $next($request);
        }

        // Handle /dental/dashboard
        if ($path === '/dental/dashboard') {
            $bType = $activeStore->business_type;
            if (!in_array($bType, ['dental_clinic', 'dental'], true)) {
                $target = StoreAccessHelper::getLandingRouteForStore($activeStore);
                if ($target !== $path) {
                    return redirect($target);
                }
            }
            return $next($request);
        }

        // Handle /pharmacy and /pharmacy/dashboard
        if ($path === '/pharmacy' || $path === '/pharmacy/dashboard') {
            $bType = $activeStore->business_type;
            $isDental = in_array($bType, ['dental_clinic', 'dental'], true);
            $isPharmacy = $bType === 'pharmacy' || (!empty($activeStore->has_pharmacy_module) && !$isDental);
            if (!$isPharmacy) {
                $target = StoreAccessHelper::getLandingRouteForStore($activeStore);
                if ($target !== $path) {
                    return redirect($target);
                }
            }
            return $next($request);
        }

        // Check if current route is allowed for the active store's business type
        if (!StoreAccessHelper::isRouteAllowedForStore($path, $activeStore)) {
            $target = StoreAccessHelper::getLandingRouteForStore($activeStore);
            if ($target === $path) {
                return $next($request);
            }
            if ($request->expectsJson()) {
                return response()->json([
                    'error' => 'Forbidden: This module is not available for your store business type.',
                    'redirect' => $target,
                ], 403);
            }
            return redirect($target)->with('error', 'This module is not available for your current store.');
        }

        return $next($request);
    }
}

