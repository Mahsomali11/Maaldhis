<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Illuminate\Support\Facades\Password;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Support\Str;
use App\Support\StoreAccessHelper;
use App\Support\PerformanceCache;
use App\Support\ValidationHelper;
use App\Services\RegistrationOtpService;

class WebAuthController extends Controller
{
    // ================================================================
    // NORMAL USER LOGIN — /login
    // Only for owners and staff. Admins are rejected.
    // ================================================================
    public function login(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required'],
        ]);

        if (Auth::attempt($credentials, $request->boolean('remember'))) {
            $request->session()->regenerate();
            $request->session()->regenerateToken();

            $userId = Auth::id();

            // Block admin users from the regular login
            $isAdmin = DB::table('admin_roles')
                ->where('user_id', $userId)
                ->where('is_active', true)
                ->exists();

            if ($isAdmin) {
                Auth::logout();
                $request->session()->invalidate();
                $request->session()->regenerateToken();
                return back()->withErrors([
                    'email' => 'This account is a platform administrator. Please use the Admin Panel login.',
                ])->onlyInput('email');
            }

            $user = Auth::user();
            PerformanceCache::forgetUserAccessContext((string) $userId);
            $ctx = PerformanceCache::getUserAccessContext((string) $userId, $user->email ?? null);
            $request->session()->forget('active_store_id');
            $request->cookies->remove('active_store_id');
            $activeStore = StoreAccessHelper::resolveActiveStore($request, $user, $ctx);
            $userStoreRole = !empty($ctx['is_owner']) ? 'owner' : ($ctx['role'] ?? null);
            $targetRoute = StoreAccessHelper::getLandingRouteForStore($activeStore, $userStoreRole);

            if ($request->header('X-Inertia')) {
                return Inertia::location($targetRoute);
            }

            return redirect($targetRoute);
        }

        return back()->withErrors([
            'email' => 'The provided credentials do not match our records.',
        ])->onlyInput('email');
    }

    // ================================================================
    // NORMAL USER LOGOUT — /logout
    // ================================================================
    public function logout(Request $request)
    {
        $userId = Auth::id();
        $user = Auth::user();
        if ($userId && $user) {
            $lastStoreId = $request->cookie('active_store_id')
                ?? ($_COOKIE['active_store_id'] ?? null)
                ?? ($request->hasSession() ? $request->session()->get('active_store_id') : null);
            if ($lastStoreId && \Illuminate\Support\Str::isUuid((string) $lastStoreId)) {
                try {
                    $ctx = PerformanceCache::getUserAccessContext((string) $userId, $user->email ?? null);
                    $allowedIds = array_values(array_unique(array_filter(array_merge(
                        $ctx['owned_store_ids'] ?? [],
                        array_keys($ctx['staff_roles_by_store'] ?? [])
                    ))));
                    if (in_array((string) $lastStoreId, $allowedIds, true) || !empty($ctx['is_admin'])) {
                        \App\Models\User::where('id', $userId)->update([
                            'last_active_store_id' => (string) $lastStoreId,
                        ]);
                    }
                } catch (\Throwable $_) {}
            }
        }
        Auth::logout();
        if ($userId) {
            PerformanceCache::forgetUserAccessContext((string) $userId);
        }
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        \Illuminate\Support\Facades\Cookie::unqueue('active_store_id');
        \Illuminate\Support\Facades\Cookie::unqueue('active_store_id', '/');
        $forgetStoreCookie = cookie('active_store_id', '', -2628000, '/', null, false, false);
        \Illuminate\Support\Facades\Cookie::queue($forgetStoreCookie);

        if ($request->header('X-Inertia')) {
            return Inertia::location('/login')->withCookie($forgetStoreCookie);
        }

        if ($request->expectsJson() && !$request->isMethod('GET')) {
            return response()->json(['redirect' => '/login'])->withCookie($forgetStoreCookie);
        }

        return redirect('/login')->withCookie($forgetStoreCookie);
    }

    /**
     * Persist the user's active store selection to DB, session, and cookie
     * so it survives logout/login and reloads cleanly.
     */
    public function setActiveStore(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|uuid',
        ]);

        $user = $request->user();
        if (!$user) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $storeId = (string) $validated['store_id'];
        $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
        $allowedIds = array_values(array_unique(array_filter(array_merge(
            $ctx['owned_store_ids'] ?? [],
            array_keys($ctx['staff_roles_by_store'] ?? [])
        ))));

        if (!in_array($storeId, $allowedIds, true) && empty($ctx['is_admin'])) {
            return response()->json(['error' => 'Forbidden: Store access denied.'], 403);
        }

        \App\Models\User::where('id', $user->id)->update([
            'last_active_store_id' => $storeId,
        ]);

        if ($request->hasSession()) {
            $request->session()->put('active_store_id', $storeId);
        }

        $cookie = cookie('active_store_id', $storeId, 525600, '/', null, false, false);
        return response()->json(['success' => true, 'store_id' => $storeId])->withCookie($cookie);
    }

    // ================================================================
    // ADMIN LOGIN — /admin/login
    // Only for users with an active entry in admin_roles.
    // ================================================================
    public function adminLogin(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required'],
        ]);

        if (Auth::attempt($credentials)) {
            $userId = Auth::id();

            // Invalidate stale cached permissions immediately
            \App\Support\PerformanceCache::forgetUserAccessContext((string) $userId);

            // Verify admin role
            $adminRow = DB::table('admin_roles')
                ->where('user_id', $userId)
                ->where('is_active', true)
                ->first();

            if (!$adminRow) {
                Auth::logout();
                $request->session()->invalidate();
                $request->session()->regenerateToken();

                return back()->withErrors([
                    'email' => 'Access denied. This login is for platform administrators only.',
                ])->onlyInput('email');
            }

            $request->session()->regenerate();
            return redirect()->intended('/admin/dashboard');
        }

        return back()->withErrors([
            'email' => 'The provided credentials do not match our records.',
        ])->onlyInput('email');
    }

    // ================================================================
    // ADMIN LOGOUT — /admin/logout
    // ================================================================
    public function adminLogout(Request $request)
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        \Illuminate\Support\Facades\Cookie::unqueue('active_store_id');
        \Illuminate\Support\Facades\Cookie::unqueue('active_store_id', '/');
        $forgetStoreCookie = cookie('active_store_id', '', -2628000, '/', null, false, false);
        \Illuminate\Support\Facades\Cookie::queue($forgetStoreCookie);
        return redirect('/admin/login')->withCookie($forgetStoreCookie);
    }

    // ================================================================
    // REGISTRATION EMAIL OTP — SEND & VERIFY
    // ================================================================
    public function sendRegistrationOtp(Request $request, RegistrationOtpService $otpService)
    {
        $email = ValidationHelper::normalizeEmail($request->input('email'));
        $request->merge(['email' => $email]);
        $isResend = $request->boolean('resend');

        $rules = [
            'email' => ValidationHelper::emailRules(true, 'unique:users,email'),
            'fullName' => 'nullable|string|max:255',
        ];
        if (!$isResend) {
            $rules['fullName'] = 'required|string|max:255';
            $rules['password'] = 'required|min:6';
        }

        $request->validate($rules);

        $result = $otpService->sendOtp($email, (string) $request->input('fullName', ''), $isResend);
        $status = $result['status'] ?? 200;

        return response()->json($result, $status);
    }

    public function verifyRegistrationOtp(Request $request, RegistrationOtpService $otpService)
    {
        $email = ValidationHelper::normalizeEmail($request->input('email'));
        $request->merge(['email' => $email]);

        $request->validate([
            'email' => ValidationHelper::emailRules(true, 'unique:users,email'),
            'otp' => 'required|string',
        ]);

        $result = $otpService->verifyOtp($email, (string) $request->input('otp', ''));
        if (empty($result['verified'])) {
            return response()->json([
                'verified' => false,
                'message' => $result['message'],
                'errors' => [
                    'otp' => [$result['message']],
                ],
            ], $result['status'] ?? 422);
        }

        $request->session()->put('registration_verified_email', [
            'email' => $email,
            'token' => $result['verification_token'],
            'verified_at' => now()->toIso8601String(),
        ]);

        return response()->json([
            'verified' => true,
            'email' => $email,
            'verification_token' => $result['verification_token'],
            'message' => 'Email verified successfully.',
        ], 200);
    }

    // ================================================================
    // SIGNUP — /signup
    // ================================================================
    public function signup(Request $request, RegistrationOtpService $otpService)
    {
        $email = ValidationHelper::normalizeEmail($request->input('email'));
        $request->merge(['email' => $email]);

        $request->validate([
            'email' => ValidationHelper::emailRules(true, 'unique:users,email'),
            'password' => 'required|min:6',
            'accepted_terms' => 'accepted',
        ], [
            'accepted_terms.accepted' => 'You must accept the Terms and Conditions and Privacy Policy to create an account.',
        ]);

        $sessionVerified = $request->session()->get('registration_verified_email');
        $token = $request->input('verification_token')
            ?? ((is_array($sessionVerified) && ($sessionVerified['email'] ?? '') === $email) ? ($sessionVerified['token'] ?? null) : null);

        $verifiedRecord = $otpService->findValidVerifiedRecord($email, is_string($token) ? $token : null);
        if (!$verifiedRecord) {
            $msg = 'Please verify your email address with the 6-digit verification code before creating an account.';
            if ($request->expectsJson() && !$request->header('X-Inertia')) {
                return response()->json(['message' => $msg, 'errors' => ['email' => [$msg]]], 422);
            }
            return back()->withErrors(['email' => $msg])->onlyInput('email');
        }

        $data = $request->all();
        $options = $data['options']['data'] ?? [];

        $user = DB::transaction(function () use ($email, $request, $options, $verifiedRecord) {
            $createdUser = User::create([
                'email' => $email,
                'password' => Hash::make($request->password),
                'name' => $options['full_name'] ?? '',
                'full_name' => $options['full_name'] ?? '',
                'phone' => $options['phone'] ?? '',
                'email_verified_at' => $verifiedRecord->verified_at ?? now(),
                'terms_accepted_at' => now(),
            ]);

            $verifiedRecord->delete();

            return $createdUser;
        });

        $request->session()->forget('registration_verified_email');
        Auth::login($user);
        $request->session()->regenerate();
        $request->session()->regenerateToken();
        PerformanceCache::forgetUserAccessContext((string) $user->id);

        if ($request->header('X-Inertia')) {
            return Inertia::location('/dashboard');
        }

        return redirect('/dashboard');
    }

    // ================================================================
    // SIGNUP WITH STORE — /signup-with-store
    // ================================================================
    public function signupWithStore(Request $request, RegistrationOtpService $otpService)
    {
        $email = ValidationHelper::normalizeEmail($request->input('email'));
        $request->merge(['email' => $email]);

        $request->validate([
            'email' => ValidationHelper::emailRules(true, 'unique:users,email'),
            'password' => 'required|min:6',
            'storeName' => 'required|string|max:255',
            'storePhone' => ValidationHelper::phoneRules(false),
            'phone' => ValidationHelper::phoneRules(false),
            'accepted_terms' => 'accepted',
        ], [
            'accepted_terms.accepted' => 'You must accept the Terms and Conditions and Privacy Policy to create an account.',
        ]);

        $sessionVerified = $request->session()->get('registration_verified_email');
        $token = $request->input('verification_token')
            ?? ((is_array($sessionVerified) && ($sessionVerified['email'] ?? '') === $email) ? ($sessionVerified['token'] ?? null) : null);

        $verifiedRecord = $otpService->findValidVerifiedRecord($email, is_string($token) ? $token : null);
        if (!$verifiedRecord) {
            $msg = 'Please verify your email address with the 6-digit verification code before creating your account.';
            if ($request->expectsJson() && !$request->header('X-Inertia')) {
                return response()->json(['message' => $msg, 'errors' => ['email' => [$msg]]], 422);
            }
            return back()->withErrors(['email' => $msg])->onlyInput('email');
        }

        $rawBusinessType = $request->input('businessType', $request->input('business_type', ''));
        $resolvedModel = PerformanceCache::resolveActiveBusinessModel(is_string($rawBusinessType) ? $rawBusinessType : null, false);
        if (!$resolvedModel) {
            $msg = 'Selected business model is invalid or inactive. Please choose an available business model.';
            if ($request->expectsJson() && !$request->header('X-Inertia')) {
                return response()->json(['message' => $msg, 'errors' => ['businessType' => [$msg]]], 422);
            }
            return back()->withErrors(['businessType' => $msg])->onlyInput('email', 'fullName', 'storeName');
        }
        $businessType = $resolvedModel['slug'];
        $hasPharmacyModule = ($businessType === 'pharmacy') || !empty($resolvedModel['has_pharmacy_module']);

        [$user, $store] = DB::transaction(function () use ($email, $request, $businessType, $hasPharmacyModule, $verifiedRecord) {
            $createdUser = User::create([
                'email' => $email,
                'password' => Hash::make($request->password),
                'name' => $request->fullName ?? '',
                'full_name' => $request->fullName ?? '',
                'phone' => $request->phone ?? '',
                'email_verified_at' => $verifiedRecord->verified_at ?? now(),
                'terms_accepted_at' => now(),
            ]);

            $createdStore = \App\Models\Store::create([
                'owner_user_id' => $createdUser->id,
                'store_name' => $request->storeName,
                'phone' => ValidationHelper::normalizePhone($request->storePhone ?? ''),
                'location' => $request->storeLocation ?? '',
                'currency' => '$',
                'business_type' => $businessType,
                'has_pharmacy_module' => $hasPharmacyModule,
            ]);

            StoreAccessHelper::createTrialLicenseForStore($createdStore, $createdUser);

            $verifiedRecord->delete();

            return [$createdUser, $createdStore];
        });

        $request->session()->forget('registration_verified_email');
        Auth::login($user);
        $request->session()->regenerate();
        $request->session()->regenerateToken();
        PerformanceCache::forgetUserAccessContext((string) $user->id);
        $ctx = PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
        StoreAccessHelper::resolveActiveStore($request, $user, $ctx);

        $targetRoute = StoreAccessHelper::getLandingRouteForStore($store);
        $selectedPlanId = trim((string) $request->input('selected_plan_id', ''));
        if ($selectedPlanId !== '' && $selectedPlanId !== 'trial') {
            $targetRoute = '/upgrade?plan=' . urlencode($selectedPlanId);
        }
        if ($request->header('X-Inertia')) {
            return Inertia::location($targetRoute);
        }

        return redirect($targetRoute);
    }

    // ================================================================
    // PASSWORD RESET
    // ================================================================
    public function forgotPassword(Request $request)
    {
        $request->validate(['email' => 'required|email']);
        
        $status = Password::broker()->sendResetLink(
            $request->only('email')
        );
        
        return $status === Password::RESET_LINK_SENT
                    ? response()->json(['success' => true, 'message' => __($status)])
                    : response()->json(['error' => __($status)], 400);
    }

    public function resetPassword(Request $request)
    {
        $request->validate([
            'token' => 'required',
            'email' => 'required|email',
            'password' => 'required|min:6',
        ]);

        $status = Password::broker()->reset(
            $request->only('email', 'password', 'password_confirmation', 'token'),
            function ($user, $password) {
                $user->forceFill([
                    'password' => Hash::make($password)
                ])->setRememberToken(Str::random(60));

                $user->save();
                event(new PasswordReset($user));
            }
        );

        return $status === Password::PASSWORD_RESET
                    ? response()->json(['success' => true, 'message' => __($status)])
                    : response()->json(['error' => __($status)], 400);
    }
}
