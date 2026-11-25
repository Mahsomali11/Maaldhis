<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use App\Models\Doctor;
use App\Models\StaffAccount;
use App\Models\User;
use App\Models\Store;
use App\Support\PerformanceCache;
use App\Support\ValidationHelper;

class DoctorController extends Controller
{
    /**
     * List all doctors for the given store.
     */
    public function index(Request $request)
    {
        $storeId = $request->query('store_id') ?? $request->input('store_id');
        if (!$storeId) {
            return response()->json(['error' => 'store_id is required'], 400);
        }

        $query = Doctor::where('store_id', $storeId)
            ->orderBy('name', 'asc');

        if ($request->has('active_only') && $request->boolean('active_only')) {
            $query->where('is_active', true);
        }

        return response()->json($query->get());
    }

    /**
     * Create a new doctor profile and automatically provision a staff login
     * with the role set to 'dentist' (Dental Doctor / Dentist).
     */
    public function store(Request $request)
    {
        if ($request->filled('email')) {
            $request->merge(['email' => ValidationHelper::normalizeEmail($request->input('email'))]);
        }

        $request->validate([
            'store_id' => 'required',
            'name' => 'required|string|max:255',
            'email' => ValidationHelper::emailRules(false),
            'phone' => 'nullable|string|max:50',
            'specialization' => 'nullable|string|max:255',
            'license_number' => 'nullable|string|max:100',
            'working_hours' => 'nullable|string|max:255',
            'password' => 'nullable|string|min:6',
            'notes' => 'nullable|string',
            'create_staff_login' => 'nullable|boolean',
        ]);

        $store = Store::findOrFail($request->store_id);
        $isDental = in_array($store->business_type, ['dental_clinic', 'dental'], true);
        $isPharmacy = $store->business_type === 'pharmacy' || (!empty($store->has_pharmacy_module) && !$isDental);
        $createStaffLogin = $isPharmacy ? $request->boolean('create_staff_login', !empty($request->email)) : true;

        if (!$isPharmacy || $createStaffLogin) {
            $request->validate([
                'email' => ValidationHelper::emailRules(true),
            ]);
        }

        return DB::transaction(function () use ($request, $store, $isPharmacy, $createStaffLogin) {
            $email = $request->filled('email') ? strtolower(trim($request->email)) : null;
            $name = trim($request->name);
            $phone = trim($request->phone ?? '');
            $defaultSpec = $isPharmacy ? 'General Physician' : 'General Dentist';
            $specialization = trim($request->specialization ?? $defaultSpec) ?: $defaultSpec;
            $licenseNumber = $request->filled('license_number') ? trim($request->license_number) : null;
            $workingHours = trim($request->working_hours ?? 'Mon - Sat: 09:00 AM - 05:00 PM') ?: 'Mon - Sat: 09:00 AM - 05:00 PM';
            $staffRole = $isPharmacy ? 'doctor' : 'dentist';
            $password = $request->password ? trim($request->password) : 'Doctor@123';

            $user = null;
            $staff = null;

            if ($createStaffLogin && $email) {
                // 1. Find or create the User record
                $user = User::where('email', $email)->first();
                if (!$user) {
                    $user = User::create([
                        'id' => (string) Str::uuid(),
                        'email' => $email,
                        'password' => Hash::make($password),
                        'name' => $name,
                        'full_name' => $name,
                        'phone' => $phone,
                    ]);
                } else {
                    if ($request->filled('password')) {
                        $user->password = Hash::make($password);
                    }
                    if (empty($user->full_name)) {
                        $user->full_name = $name;
                    }
                    if (empty($user->name)) {
                        $user->name = $name;
                    }
                    $user->save();
                }

                // 2. Find or create the StaffAccount record
                $staff = StaffAccount::where('store_id', $store->id)
                    ->where(function ($q) use ($email, $user) {
                        $q->where('email', $email);
                        if ($user) {
                            $q->orWhere('user_id', $user->id);
                        }
                    })
                    ->first();

                if (!$staff) {
                    $staff = StaffAccount::create([
                        'id' => (string) Str::uuid(),
                        'user_id' => $user->id,
                        'store_id' => $store->id,
                        'full_name' => $name,
                        'email' => $email,
                        'phone' => $phone,
                        'role' => $staffRole,
                        'is_active' => true,
                    ]);
                } else {
                    $staff->update([
                        'user_id' => $user->id,
                        'full_name' => $name,
                        'phone' => $phone,
                        'role' => $staffRole,
                        'is_active' => true,
                    ]);
                }
            }

            // 3. Find or create the Doctor record
            $doctor = null;
            if ($staff || $email) {
                $doctor = Doctor::where('store_id', $store->id)
                    ->where(function ($q) use ($staff, $email) {
                        if ($staff) {
                            $q->where('staff_account_id', $staff->id);
                        }
                        if ($email) {
                            $staff ? $q->orWhere('email', $email) : $q->where('email', $email);
                        }
                    })
                    ->first();
            }

            if (!$doctor) {
                $doctor = Doctor::create([
                    'id' => (string) Str::uuid(),
                    'store_id' => $store->id,
                    'staff_account_id' => $staff?->id,
                    'user_id' => $user?->id,
                    'name' => $name,
                    'specialization' => $specialization,
                    'license_number' => $licenseNumber,
                    'phone' => $phone,
                    'email' => $email,
                    'working_hours' => $workingHours,
                    'notes' => $request->notes ?? null,
                    'is_active' => true,
                ]);
            } else {
                $doctor->update([
                    'staff_account_id' => $staff?->id ?? $doctor->staff_account_id,
                    'user_id' => $user?->id ?? $doctor->user_id,
                    'name' => $name,
                    'specialization' => $specialization ?: $doctor->specialization,
                    'license_number' => $licenseNumber ?? $doctor->license_number,
                    'phone' => $phone,
                    'email' => $email ?? $doctor->email,
                    'working_hours' => $workingHours ?: $doctor->working_hours,
                    'notes' => $request->notes ?? $doctor->notes,
                    'is_active' => true,
                ]);
            }

            if ($user) {
                PerformanceCache::forgetUserAccessContext($user->id);
            }

            return response()->json([
                'doctor' => $doctor,
                'staff' => $staff,
                'user' => $user ? [
                    'id' => $user->id,
                    'email' => $user->email,
                    'name' => $user->full_name,
                ] : null,
                'initial_password' => $createStaffLogin ? $password : null,
            ], 201);
        });
    }

    /**
     * Update doctor profile and synchronize with staff_accounts and users.
     */
    public function update(Request $request, $id)
    {
        $doctor = Doctor::findOrFail($id);

        if ($request->filled('email')) {
            $request->merge(['email' => ValidationHelper::normalizeEmail($request->input('email'))]);
        }

        $request->validate([
            'name' => 'sometimes|required|string|max:255',
            'email' => ValidationHelper::emailRules(false),
            'phone' => 'nullable|string|max:50',
            'specialization' => 'nullable|string|max:255',
            'license_number' => 'nullable|string|max:100',
            'working_hours' => 'nullable|string|max:255',
            'password' => 'nullable|string|min:6',
            'is_active' => 'nullable|boolean',
            'notes' => 'nullable|string',
        ]);

        return DB::transaction(function () use ($request, $doctor) {
            $name = $request->filled('name') ? trim($request->name) : $doctor->name;
            $email = $request->has('email')
                ? ($request->filled('email') ? strtolower(trim($request->email)) : null)
                : $doctor->email;
            $phone = $request->has('phone') ? trim($request->phone ?? '') : $doctor->phone;
            $specialization = $request->has('specialization') ? trim($request->specialization ?? '') : $doctor->specialization;
            $licenseNumber = $request->has('license_number') ? (trim($request->license_number ?? '') ?: null) : $doctor->license_number;
            $workingHours = $request->has('working_hours') ? trim($request->working_hours ?? '') : $doctor->working_hours;
            $isActive = $request->has('is_active') ? $request->boolean('is_active') : $doctor->is_active;

            $doctor->update([
                'name' => $name,
                'email' => $email,
                'phone' => $phone,
                'specialization' => $specialization,
                'license_number' => $licenseNumber,
                'working_hours' => $workingHours,
                'notes' => $request->has('notes') ? $request->notes : $doctor->notes,
                'is_active' => $isActive,
            ]);

            // Update linked staff account
            if ($doctor->staff_account_id && $email) {
                $staff = StaffAccount::find($doctor->staff_account_id);
                if ($staff) {
                    $staff->update([
                        'full_name' => $name,
                        'email' => $email,
                        'phone' => $phone,
                        'is_active' => $isActive,
                    ]);
                }
            }

            // Update user if password was provided or email changed
            if ($doctor->user_id && $email) {
                $user = User::find($doctor->user_id);
                if ($user) {
                    if ($request->filled('password')) {
                        $user->password = Hash::make(trim($request->password));
                    }
                    $user->name = $name;
                    $user->full_name = $name;
                    $user->email = $email;
                    $user->phone = $phone;
                    $user->save();

                    PerformanceCache::forgetUserAccessContext($user->id);
                }
            }

            return response()->json($doctor);
        });
    }

    /**
     * Delete or deactivate doctor profile safely.
     */
    public function destroy($id)
    {
        $doctor = Doctor::findOrFail($id);

        return DB::transaction(function () use ($doctor) {
            // Check if doctor has clinical history (appointments or prescriptions)
            $hasAppointments = DB::table('appointments')->where('doctor_id', $doctor->id)->exists();
            $hasPrescriptions = DB::table('prescriptions')
                ->where('store_id', $doctor->store_id)
                ->where(function ($q) use ($doctor) {
                    $q->where('doctor_id', $doctor->id)
                      ->orWhere('doctor_name', $doctor->name);
                })
                ->exists();
            $hasHistory = $hasAppointments || $hasPrescriptions;

            if ($doctor->staff_account_id) {
                $staff = StaffAccount::find($doctor->staff_account_id);
                if ($staff) {
                    if ($hasHistory) {
                        $staff->update(['is_active' => false]);
                    } else {
                        $staff->delete();
                    }
                }
            }

            if ($hasHistory) {
                $doctor->update(['is_active' => false]);
                return response()->json(['message' => 'Doctor has clinical or prescription history and was marked as inactive.']);
            }

            $doctor->delete();
            return response()->json(['message' => 'Doctor deleted successfully.']);
        });
    }
}

