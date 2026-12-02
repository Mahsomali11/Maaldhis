<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use App\Support\PerformanceCache;
use App\Support\StoreAccessHelper;
use App\Support\StoreAuditHelper;
use App\Support\ValidationHelper;
use App\Services\RegistrationOtpService;
use Illuminate\Support\Facades\DB;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'password' => 'required'
        ]);

        $user = User::where('email', $request->email)->first();

        if (! $user || ! Hash::check($request->password, $user->password)) {
            return response()->json([
                'error' => 'invalid_credentials',
                'error_description' => 'Invalid login credentials'
            ], 400);
        }

        $token = $user->createToken('auth_token')->plainTextToken;

        $access = \App\Support\PerformanceCache::getUserAccessContext((string) $user->id, $user->email);

        return response()->json([
            'access_token' => $token,
            'token_type' => 'bearer',
            'user' => array_merge($user->toArray(), [
                'role' => $access['role'],
                'admin_role' => $access['admin_role'],
                'is_admin' => (bool) ($access['is_admin'] ?? false),
                'is_super_admin' => (bool) ($access['is_admin'] ?? false),
                'assigned_store_id' => $access['assigned_store_id'],
            ])
        ]);
    }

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
            $rules['password'] = 'required|min:6';
        }

        $request->validate($rules);

        $result = $otpService->sendOtp($email, (string) $request->input('fullName', ''), $isResend);
        return response()->json($result, $result['status'] ?? 200);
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
                'errors' => ['otp' => [$result['message']]],
            ], $result['status'] ?? 422);
        }

        return response()->json([
            'verified' => true,
            'email' => $email,
            'verification_token' => $result['verification_token'],
            'message' => 'Email verified successfully.',
        ], 200);
    }

    public function signup(Request $request, RegistrationOtpService $otpService)
    {
        $email = ValidationHelper::normalizeEmail($request->input('email'));
        $request->merge(['email' => $email]);

        $request->validate([
            'email' => ValidationHelper::emailRules(true, 'unique:users,email'),
            'password' => 'required|min:6',
            'verification_token' => 'required|string',
        ]);

        $verifiedRecord = $otpService->findValidVerifiedRecord($email, (string) $request->input('verification_token'));
        if (!$verifiedRecord) {
            return response()->json([
                'message' => 'Please verify your email address with the 6-digit verification code before creating an account.',
                'errors' => [
                    'email' => ['Please verify your email address with the 6-digit verification code before creating an account.'],
                ],
            ], 422);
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
            ]);

            $verifiedRecord->delete();
            return $createdUser;
        });

        PerformanceCache::forgetUserAccessContext((string) $user->id);
        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'access_token' => $token,
            'token_type' => 'bearer',
            'user' => array_merge($user->toArray(), [
                'role' => 'owner', // signups are always owners initially
                'assigned_store_id' => null
            ])
        ]);
    }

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
            'verification_token' => 'required|string',
        ]);

        $verifiedRecord = $otpService->findValidVerifiedRecord($email, (string) $request->input('verification_token'));
        if (!$verifiedRecord) {
            return response()->json([
                'message' => 'Please verify your email address with the 6-digit verification code before creating your account.',
                'errors' => [
                    'email' => ['Please verify your email address with the 6-digit verification code before creating your account.'],
                ],
            ], 422);
        }

        $rawBusinessType = $request->input('businessType', $request->input('business_type', ''));
        $resolvedModel = PerformanceCache::resolveActiveBusinessModel(is_string($rawBusinessType) ? $rawBusinessType : null, false);
        if (!$resolvedModel) {
            $msg = 'Selected business model is invalid or inactive. Please choose an available business model.';
            return response()->json([
                'message' => $msg,
                'errors' => ['businessType' => [$msg]],
            ], 422);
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

            \App\Support\StoreAccessHelper::createTrialLicenseForStore($createdStore, $createdUser);

            $verifiedRecord->delete();
            return [$createdUser, $createdStore];
        });

        PerformanceCache::forgetUserAccessContext((string) $user->id);
        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'access_token' => $token,
            'token_type' => 'bearer',
            'user' => array_merge($user->toArray(), [
                'role' => 'owner',
                'assigned_store_id' => null
            ]),
            'store' => $store
        ]);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();
        return response()->json(['message' => 'Logged out'], 200);
    }

    public function createStaff(Request $request)
    {
        $email = ValidationHelper::normalizeEmail($request->input('email'));
        $request->merge(['email' => $email]);

        $request->validate([
            'email' => ValidationHelper::emailRules(true, 'unique:users,email'),
            'password' => 'required|min:6',
            'full_name' => 'required',
            'store_id' => 'required|uuid|exists:stores,id',
            'role' => 'required|string|max:64',
        ]);

        $authUser = $request->user();
        $storeId = (string) $request->store_id;
        if (!StoreAccessHelper::canManageStoreStaff($authUser, $storeId)) {
            return response()->json(['error' => 'Forbidden: You do not have permission to create staff for this store.'], 403);
        }

        $store = \App\Models\Store::find($storeId);
        $requestedRole = strtolower(trim((string) $request->role));
        $ctx = PerformanceCache::getUserAccessContext((string) $authUser->id, $authUser->email ?? null);
        $isSuperAdmin = !empty($ctx['is_admin']);
        $allowedRoles = StoreAccessHelper::allowedRolesForStore($store);
        if ($requestedRole === 'super_admin' || (!$isSuperAdmin && !in_array($requestedRole, $allowedRoles, true))) {
            return response()->json(['error' => 'Invalid or unauthorized role for this store type.'], 422);
        }

        return \Illuminate\Support\Facades\DB::transaction(function () use ($request, $email, $authUser, $store, $requestedRole) {
            // Create the user
            $user = User::create([
                'id' => (string) \Illuminate\Support\Str::uuid(),
                'email' => $email,
                'password' => Hash::make($request->password),
                'name' => $request->full_name,
                'full_name' => $request->full_name,
                'phone' => $request->phone ?? '',
            ]);

            // Create the staff account
            $staff = \App\Models\StaffAccount::create([
                'id' => (string) \Illuminate\Support\Str::uuid(),
                'user_id' => $user->id,
                'store_id' => $request->store_id,
                'full_name' => $request->full_name,
                'email' => $email,
                'phone' => $request->phone ?? '',
                'role' => $requestedRole,
                'is_active' => true,
            ]);

            PerformanceCache::forgetUserAccessContext((string) $user->id);

            StoreAuditHelper::record(
                (string) $request->store_id,
                $authUser,
                'staff_created',
                'staff_account',
                (string) $staff->id,
                ['full_name' => $staff->full_name, 'email' => $staff->email, 'role' => $staff->role],
                $request->ip()
            );

            // If the store is a dental clinic or pharmacy and staff role is a clinical prescriber/doctor, automatically create Doctor profile
            $isDental = $store && in_array($store->business_type, ['dental_clinic', 'dental'], true);
            $isPharmacy = $store && ($store->business_type === 'pharmacy' || (!empty($store->has_pharmacy_module) && !$isDental));

            if ($isDental && in_array($staff->role, ['dentist', 'dental_doctor'], true)) {
                \App\Models\Doctor::firstOrCreate(
                    ['store_id' => $store->id, 'email' => $staff->email],
                    [
                        'id' => (string) \Illuminate\Support\Str::uuid(),
                        'staff_account_id' => $staff->id,
                        'user_id' => $user->id,
                        'name' => $staff->full_name,
                        'specialization' => 'General Dentist',
                        'phone' => $staff->phone ?? '',
                        'working_hours' => 'Mon - Sat: 09:00 AM - 05:00 PM',
                        'is_active' => true,
                    ]
                );
            } elseif ($isPharmacy && in_array($staff->role, ['doctor', 'resident_doctor'], true)) {
                \App\Models\Doctor::firstOrCreate(
                    ['store_id' => $store->id, 'email' => $staff->email],
                    [
                        'id' => (string) \Illuminate\Support\Str::uuid(),
                        'staff_account_id' => $staff->id,
                        'user_id' => $user->id,
                        'name' => $staff->full_name,
                        'specialization' => 'General Physician',
                        'phone' => $staff->phone ?? '',
                        'working_hours' => 'Mon - Sat: 09:00 AM - 05:00 PM',
                        'is_active' => true,
                    ]
                );
            }

            return response()->json(['user' => $user, 'staff' => $staff], 201);
        });
    }

    public function updateStaffPassword(Request $request)
    {
        $request->validate([
            'staff_id' => 'required',
            'password' => 'required|min:6',
        ]);

        $staff = \App\Models\StaffAccount::find($request->staff_id);
        if (!$staff) return response()->json(['message' => 'Staff not found'], 404);

        $authUser = $request->user() ?? auth()->user();
        if (!$authUser || !StoreAccessHelper::canManageStoreStaff($authUser, (string) $staff->store_id)) {
            return response()->json(['error' => 'Forbidden: You do not have permission to reset passwords for this store.'], 403);
        }
        if ($authUser) {
            $isSelf = ($staff->user_id && (string) $staff->user_id === (string) $authUser->id)
                || ($staff->email && strtolower(trim($staff->email)) === strtolower(trim((string) $authUser->email)));
            if ($isSelf) {
                return response()->json([
                    'error' => 'Forbidden: You cannot modify your own staff account from Staff Management.',
                    'message' => 'Forbidden: You cannot modify your own staff account from Staff Management.',
                ], 403);
            }
        }

        $user = User::where('email', $staff->email)->orWhere('id', $staff->user_id)->first();
        
        if ($user) {
            $user->password = Hash::make($request->password);
            $user->save();
            StoreAuditHelper::record(
                (string) $staff->store_id,
                $authUser,
                'staff_password_reset',
                'staff_account',
                (string) $staff->id,
                ['full_name' => $staff->full_name, 'email' => $staff->email],
                $request->ip()
            );
            return response()->json(['message' => 'Password updated'], 200);
        }

        return response()->json(['message' => 'User not found'], 404);
    }

    /**
     * Transfer a staff member from one store to another store owned by the same owner.
     */
    public function transferStaff(Request $request, string $id)
    {
        $validated = $request->validate([
            'target_store_id' => 'required|uuid',
            'role' => 'nullable|string|max:64',
        ]);

        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $staff = \App\Models\StaffAccount::find($id);
        if (!$staff) {
            return response()->json(['error' => 'Staff account not found.'], 404);
        }

        $isSelf = ($staff->user_id && (string) $staff->user_id === (string) $authUser->id)
            || ($staff->email && strtolower(trim($staff->email)) === strtolower(trim((string) $authUser->email)));
        if ($isSelf) {
            return response()->json(['error' => 'Forbidden: You cannot transfer your own account.'], 403);
        }

        $targetStoreId = (string) $validated['target_store_id'];
        if ($targetStoreId === (string) $staff->store_id) {
            return response()->json(['error' => 'Staff member is already assigned to that store.'], 422);
        }

        $ctx = PerformanceCache::getUserAccessContext((string) $authUser->id, $authUser->email ?? null);
        $isAdmin = !empty($ctx['is_admin']);

        $sourceStore = \App\Models\Store::find($staff->store_id);
        $targetStore = \App\Models\Store::find($targetStoreId);

        if (!$targetStore) {
            return response()->json(['error' => 'Target store not found.'], 404);
        }

        if (!$isAdmin) {
            $ownsSource = $sourceStore && (string) $sourceStore->owner_user_id === (string) $authUser->id;
            $ownsTarget = (string) $targetStore->owner_user_id === (string) $authUser->id;
            if (!$ownsSource || !$ownsTarget) {
                return response()->json(['error' => 'Forbidden: You can only transfer staff between stores you own.'], 403);
            }
        }

        $oldStoreId = (string) $staff->store_id;

        DB::transaction(function () use ($staff, $targetStoreId, $validated) {
            $updates = ['store_id' => $targetStoreId];
            if (!empty($validated['role'])) {
                $updates['role'] = trim((string) $validated['role']);
            }
            $staff->update($updates);

            \App\Models\Doctor::where('staff_account_id', $staff->id)
                ->update(['is_active' => false]);
        });

        if (!empty($staff->user_id)) {
            PerformanceCache::forgetUserAccessContext((string) $staff->user_id);
        }

        $freshStaff = $staff->fresh();
        StoreAuditHelper::record(
            $oldStoreId,
            $authUser,
            'staff_transferred_out',
            'staff_account',
            (string) $staff->id,
            ['full_name' => $freshStaff->full_name, 'to_store_id' => $targetStoreId, 'role' => $freshStaff->role],
            $request->ip()
        );
        StoreAuditHelper::record(
            $targetStoreId,
            $authUser,
            'staff_transferred_in',
            'staff_account',
            (string) $staff->id,
            ['full_name' => $freshStaff->full_name, 'from_store_id' => $oldStoreId, 'role' => $freshStaff->role],
            $request->ip()
        );

        return response()->json([
            'success' => true,
            'staff' => $freshStaff,
            'old_store_id' => $oldStoreId,
            'new_store_id' => $targetStoreId,
        ]);
    }
}
