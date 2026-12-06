<?php

use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

// ============================================================
// PUBLIC ROUTES — No authentication required
// ============================================================

Route::get('/', function () {
    if (\Illuminate\Support\Facades\Auth::check()) {
        $user = \Illuminate\Support\Facades\Auth::user();
        $ctx = \App\Support\PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
        if (!empty($ctx['is_admin'])) {
            return redirect('/admin/dashboard');
        }
        $activeStore = \App\Support\StoreAccessHelper::resolveActiveStore(request(), $user, $ctx);
        return redirect(\App\Support\StoreAccessHelper::getLandingRouteForStore($activeStore));
    }
    return redirect()->route('login');
});

Route::get('/test-login', function () {
    $credentials = ['email' => 'asxaabteyda@gmail.com', 'password' => 'password123'];
    if (Auth::attempt($credentials)) {
        $request = Request::create('/dashboard', 'GET');
        $request->headers->set('X-Inertia', 'true');
        $response = app()->handle($request);
        return response($response->getContent(), $response->status());
    }
    return "Login Failed";
});

Route::middleware('guest')->group(function () {
    // Normal User Login
    Route::get('/login', function () {
        return Inertia::render('LoginPage');
    })->name('login');

    Route::post('/login', [\App\Http\Controllers\WebAuthController::class, 'login']);

    // Normal User Signup
    Route::get('/signup', function () {
        $plans = \App\Models\Plan::where('is_active', true)
            ->orderBy('monthly_price', 'asc')
            ->get(['id', 'name', 'monthly_price', 'yearly_price', 'max_users', 'max_devices', 'max_stores', 'features']);
        return Inertia::render('SignupPage', [
            'plans' => $plans,
        ]);
    })->name('signup');

    Route::post('/signup/send-otp', [\App\Http\Controllers\WebAuthController::class, 'sendRegistrationOtp']);
    Route::post('/signup/verify-otp', [\App\Http\Controllers\WebAuthController::class, 'verifyRegistrationOtp']);
    Route::post('/signup', [\App\Http\Controllers\WebAuthController::class, 'signup']);
    Route::post('/signup-with-store', [\App\Http\Controllers\WebAuthController::class, 'signupWithStore']);

    // Other public pages
    Route::post('/forgot-password', [\App\Http\Controllers\WebAuthController::class, 'forgotPassword']);
    Route::post('/reset-password', [\App\Http\Controllers\WebAuthController::class, 'resetPassword']);
    Route::get('/reset-password', fn() => Inertia::render('ResetPasswordPage'))->name('password.reset');
});

Route::get('/license-blocked', fn() => Inertia::render('LicenseBlockPage'));
Route::get('/privacy-policy', fn() => Inertia::render('PrivacyPolicyPage'))->name('privacy-policy');
Route::get('/terms-and-conditions', fn() => Inertia::render('TermsConditionsPage'))->name('terms-and-conditions');

// Per-Restaurant Public Digital Menu (no auth, strictly isolated by store slug)
Route::get('/menu/{slug}', [\App\Http\Controllers\RestaurantController::class, 'publicMenuShow'])->name('restaurant.public-menu');

// Logout (works for both, clears session)
Route::post('/logout', [\App\Http\Controllers\WebAuthController::class, 'logout'])->name('logout');
Route::get('/logout', fn () => redirect('/login'));

// ============================================================
// ADMIN ROUTES — Requires auth + admin_roles entry
// ============================================================

Route::middleware('guest')->group(function () {
    // Admin Login page (public — not protected)
    Route::get('/admin/login', function () {
        return Inertia::render('admin/AdminLoginPage');
    })->name('admin.login');

    // Admin Login POST — handled by WebAuthController
    Route::post('/admin/login', [\App\Http\Controllers\WebAuthController::class, 'adminLogin'])->name('admin.login.post');
});

// Admin Logout
Route::post('/admin/logout', [\App\Http\Controllers\WebAuthController::class, 'adminLogout'])->name('admin.logout');
Route::get('/admin/logout', fn () => redirect('/admin/login'));

// All /admin/* pages — protected by AdminMiddleware & role:super_admin
Route::prefix('admin')->middleware(['auth', 'admin', 'role:super_admin'])->group(function () {
    Route::get('/', fn() => redirect()->route('admin.dashboard'));
    Route::get('/dashboard', [\App\Http\Controllers\Admin\AdminDashboardController::class, 'index'])->name('admin.dashboard');
    Route::get('/stores', fn() => Inertia::render('admin/AdminStoresPage'));
    Route::get('/business-models', fn() => Inertia::render('admin/AdminBusinessModelsPage'));
    Route::get('/licenses', fn() => Inertia::render('admin/AdminLicensesPage'));
    Route::get('/license-billing', fn() => Inertia::render('admin/AdminLicenseBillingPage'));
    Route::get('/audit-history', fn() => Inertia::render('admin/AdminAuditHistoryPage'));
    Route::get('/subscriptions', fn() => Inertia::render('admin/AdminSubscriptionsPage'));
    Route::get('/payments', fn() => Inertia::render('admin/AdminPaymentsPage'));
    Route::get('/payment-accounts', fn() => Inertia::render('admin/AdminPaymentAccountsPage'));
    Route::get('/users', fn() => Inertia::render('admin/AdminUsersPage'));
    Route::get('/plans', fn() => Inertia::render('admin/AdminPlansPage'));
    Route::get('/analytics', fn() => Inertia::render('admin/AdminAnalyticsPage'));
    Route::get('/support', fn() => Inertia::render('admin/AdminSupportPage'));
    Route::get('/settings', fn() => Inertia::render('admin/AdminSettingsPage'));
    Route::get('/exchange-rates', fn() => Inertia::render('admin/AdminExchangeRatesPage'));
    Route::get('/mpesa-settings', fn() => Inertia::render('admin/AdminMpesaSettingsPage'));
    Route::get('/audit-logs', fn() => Inertia::render('admin/AdminAuditLogsPage'));
    Route::get('/announcements', fn() => Inertia::render('admin/AdminAnnouncementsPage'));
    Route::get('/system-health', fn() => Inertia::render('admin/AdminSystemHealthPage'));
});

// ============================================================
// NORMAL USER ROUTES — Requires auth, blocks super admin users
// ============================================================

Route::middleware(['auth', 'block_admin', 'role:owner,admin,accountant,cashier,inventory_manager,hr_manager,hrm_officer,hrm_staff,staff', 'store_guard'])->group(function () {
    Route::get('/dashboard', function () {
        $activeStore = \App\Support\StoreAccessHelper::resolveActiveStore(request());
        if ($activeStore && ($activeStore->business_type === 'pharmacy' || !empty($activeStore->has_pharmacy_module))) {
            return Inertia::render('pharmacy/PharmacyDashboardPage');
        }
        return Inertia::render('DashboardPage');
    })->name('dashboard');
    Route::get('/dental/dashboard', fn() => Inertia::render('DashboardPage'));
    Route::get('/start-sale', fn() => Inertia::render('StartSalePage'));
    Route::get('/pos', fn() => Inertia::render('StartSalePage'));
    Route::get('/customer-display', fn() => Inertia::render('CustomerDisplayPage'));
    Route::get('/receipt/{saleId}', fn($saleId) => Inertia::render('ReceiptPage', ['saleId' => $saleId]));
    Route::get('/api/receipt-details/{identifier}', [\App\Http\Controllers\SaleController::class, 'getReceiptDetails']);
    Route::get('/api/rest/v1/receipt-details/{identifier}', [\App\Http\Controllers\SaleController::class, 'getReceiptDetails']);
    Route::get('/expenses', fn() => Inertia::render('ExpensesPage'));
    Route::get('/cash-flow', fn() => Inertia::render('CashFlowPage'));
    Route::get('/credit-record', fn() => Inertia::render('CreditRecordPage'));
    Route::get('/returns', fn() => Inertia::render('ReturnsPage'));
    Route::get('/inventory', fn() => Inertia::render('InventoryPage'));
    Route::get('/categories', fn() => Inertia::render('CategoriesPage'));
    Route::get('/sales-report', fn() => Inertia::render('SalesReportPage'));
    Route::get('/customers', fn() => Inertia::render('CustomersPage'));
    Route::get('/suppliers', fn() => Inertia::render('SuppliersPage'));
    Route::get('/purchases', fn() => Inertia::render('PurchasesPage'));
    Route::get('/receipt-history', fn() => Inertia::render('ReceiptHistoryPage'));
    Route::get('/quotes-deliveries', fn() => Inertia::render('QuotationsPage'));
    Route::get('/stock-transfers', fn() => Inertia::render('StockTransfersPage'));
    Route::get('/stock-report', fn() => Inertia::render('StockReportPage'));
    Route::get('/shift-close', fn() => Inertia::render('ShiftCloseZReportPage'));
    Route::get('/patients', fn() => Inertia::render('dental/PatientsPage'));
    Route::get('/dental/patients/{id}', [\App\Http\Controllers\PatientController::class, 'showPage']);
    Route::get('/patients/{id}', [\App\Http\Controllers\PatientController::class, 'showPage']);
    Route::get('/appointments', fn() => Inertia::render('dental/AppointmentsPage'));
    Route::get('/dental-charting', fn() => Inertia::render('dental/DentalChartingPage'));
    Route::get('/dental-billing', fn() => Inertia::render('dental/DentalBillingPage'));
    Route::get('/dental-catalog', fn() => Inertia::render('dental/DentalCatalogPage'));
    Route::get('/dental-doctors', fn() => Inertia::render('dental/DoctorsPage'));
    Route::get('/doctors', fn() => Inertia::render('dental/DoctorsPage'));
    Route::get('/dental/reports/procedures', fn() => Inertia::render('dental/reports/ProcedureRevenuePage'));
    Route::get('/dental/reports/doctors', fn() => Inertia::render('dental/reports/DoctorProductionPage'));
    Route::get('/dental/reports/balances', fn() => Inertia::render('dental/reports/PatientBalancesPage'));
    Route::get('/dental/reports/supplies', fn() => Inertia::render('dental/reports/SuppliesUsagePage'));
    Route::get('/pharmacy', fn() => Inertia::render('pharmacy/PharmacyDashboardPage'));
    Route::get('/pharmacy/dashboard', fn() => Inertia::render('pharmacy/PharmacyDashboardPage'));
    Route::get('/pharmacy/pos', fn() => Inertia::render('pharmacy/PharmacyPosPage'));
    Route::get('/pharmacy/dispense', fn() => Inertia::render('pharmacy/PharmacyPosPage'));
    Route::get('/pharmacy/medicines', fn() => Inertia::render('pharmacy/MedicinesPage'));
    Route::get('/pharmacy/catalog', fn() => Inertia::render('pharmacy/MedicinesPage'));
    Route::get('/pharmacy/batches', fn() => Inertia::render('pharmacy/BatchesPage'));
    Route::get('/pharmacy/prescriptions', fn() => Inertia::render('pharmacy/PrescriptionsPage'));
    Route::get('/pharmacy/patients', fn() => Inertia::render('pharmacy/PharmacyPatientsPage'));
    Route::get('/pharmacy/doctors', fn() => Inertia::render('pharmacy/PharmacyDoctorsPage'));
    Route::get('/pharmacy/sales-report', fn() => Inertia::render('SalesReportPage'));
    Route::get('/pharmacy/stock-reconciliation', fn() => Inertia::render('pharmacy/StockReconciliationPage'));
    Route::get('/pharmacy/controlled-log', fn() => Inertia::render('pharmacy/ControlledLogPage'));
    Route::get('/pharmacy/batch-transfers', fn() => Inertia::render('pharmacy/BatchTransferPage'));
    Route::get('/pharmacy/write-offs', fn() => Inertia::render('pharmacy/WriteOffLogPage'));
    Route::get('/pharmacy/shift-close', fn() => Inertia::render('pharmacy/ShiftClosePage'));

    // Full Restaurant Pro Module
    Route::get('/restaurant', fn() => redirect('/restaurant/dashboard'));
    Route::get('/restaurant/dashboard', fn() => Inertia::render('restaurant/RestaurantDashboardPage'));
    Route::get('/restaurant/floor', fn() => Inertia::render('restaurant/RestaurantFloorPage'));
    Route::get('/restaurant/pos', fn() => Inertia::render('restaurant/RestaurantPosPage'));
    Route::get('/restaurant/kitchen', fn() => Inertia::render('restaurant/RestaurantKitchenPage'));
    Route::get('/restaurant/menu', fn() => Inertia::render('restaurant/RestaurantMenuPage'));
    Route::get('/restaurant/wastage', fn() => Inertia::render('restaurant/RestaurantWastagePage'));
    Route::get('/restaurant/shift-close', fn() => Inertia::render('ShiftCloseZReportPage'));
    Route::get('/profile', fn() => Inertia::render('ProfilePage'));
    Route::get('/help', fn() => Inertia::render('HelpPage'));
    Route::get('/learning-center', fn() => Inertia::render('LearningCenterPage'));
    Route::get('/devices', fn() => Inertia::render('DeviceManagementPage'));
    Route::get('/upgrade', fn() => Inertia::render('UpgradePage'));
    Route::get('/create-store', fn() => Inertia::render('CreateStorePage'));
    Route::get('/setup-wizard', fn() => Inertia::render('SetupWizardPage'));
    Route::get('/select-store', fn() => Inertia::render('SelectStorePage'));

    // Store Admin & Store Owner only routes
    Route::middleware(['role:admin'])->group(function () {
        Route::get('/staff-accounts', fn() => Inertia::render('StaffAccountsPage'));
        Route::get('/payment-accounts', fn() => Inertia::render('PaymentAccountsPage'));
        Route::get('/store-edit', fn() => Inertia::render('StoreEditPage'));
        Route::get('/preferences', fn() => Inertia::render('PreferencesPage'));
        Route::get('/activity-log', fn() => Inertia::render('StoreActivityLogPage'));
    });

    // HRM, Biometric Devices & Smart Attendance Module (Dedicated Individual Pages)
    Route::get('/hrm-dashboard', fn() => Inertia::render('DashboardPage'));
    Route::get('/hrm/attendance', fn() => Inertia::render('HrmAttendancePage'));
    Route::get('/hrm-attendance', fn() => Inertia::render('HrmAttendancePage'));
    Route::get('/attendance', fn() => Inertia::render('HrmAttendancePage'));
    Route::get('/hrm/employees', fn() => Inertia::render('hrm/HrmEmployeesPage'));
    Route::get('/hrm/employees/{id}', fn(string $id) => Inertia::render('hrm/HrmEmployeeDetailPage', ['employeeId' => $id]));
    Route::get('/hrm/departments', fn() => Inertia::render('hrm/HrmDepartmentsPage'));
    Route::get('/hrm/shifts', fn() => Inertia::render('hrm/HrmShiftsPage'));
    Route::get('/hrm/leaves', fn() => Inertia::render('hrm/HrmLeavesPage'));
    Route::get('/hrm/devices', fn() => Inertia::render('hrm/HrmDevicesPage'));

    // Enterprise Accounting Module (Store Owner, Admin, Pharmacy Manager, Clinic Admin, Accountant)
    Route::prefix('accounting')->middleware(['role:admin,accountant'])->group(function () {
        Route::get('/coa', fn() => Inertia::render('accounting/ChartOfAccountsPage'));
        Route::get('/journals', fn() => Inertia::render('accounting/JournalEntriesPage'));
        Route::get('/ledger', fn() => Inertia::render('accounting/GeneralLedgerPage'));
        Route::get('/trial-balance', fn() => Inertia::render('accounting/TrialBalancePage'));
        Route::get('/profit-loss', fn() => Inertia::render('accounting/ProfitLossPage'));
        Route::get('/balance-sheet', fn() => Inertia::render('accounting/BalanceSheetPage'));
    });
});

// ============================================================
// FALLBACK — Redirect unauthenticated guests to Login; 404 only for authenticated users
// ============================================================
Route::any('/{any}', function (\Illuminate\Http\Request $request) {
    if ($request->is('api/*') || ($request->expectsJson() && !$request->header('X-Inertia'))) {
        if (!\Illuminate\Support\Facades\Auth::check()) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }
        return response()->json(['message' => 'Not Found.'], 404);
    }

    if (!\Illuminate\Support\Facades\Auth::check()) {
        if ($request->is('admin*')) {
            return redirect()->guest('/admin/login');
        }
        return redirect()->guest('/login');
    }

    return Inertia::render('NotFound');
})->where('any', '.*');
