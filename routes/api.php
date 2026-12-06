<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use App\Http\Controllers\DynamicApiController;
use App\Http\Controllers\AuthController;
use App\Http\Middleware\AdminMiddleware;

// ============================================================
// PUBLIC API AUTH ROUTES — No authentication required
// ============================================================

// Normal user API login (token-based, for mobile/external clients)
Route::post('/login', [AuthController::class, 'login']);
Route::post('/signup', [AuthController::class, 'signup']);
Route::post('/auth/v1/signup/send-otp', [AuthController::class, 'sendRegistrationOtp']);
Route::post('/auth/v1/signup/verify-otp', [AuthController::class, 'verifyRegistrationOtp']);
Route::post('/auth/v1/signup-with-store', [AuthController::class, 'signupWithStore']);
Route::post('/auth/v1/logout', [AuthController::class, 'logout'])->middleware('auth:sanctum');

// Public endpoint to retrieve system branding (name, logo, favicon)
Route::get('/system-branding', function () {
    return response()->json(\App\Support\PerformanceCache::getSystemBranding());
});

// Public endpoint to retrieve active business models for registration & onboarding
Route::get('/business-models', [\App\Http\Controllers\Admin\AdminBusinessModelController::class, 'publicIndex']);

// Public endpoints for standalone Maaldhis Landing Page (sanitized, zero tenant data)
Route::get('/public/landing-config', [\App\Http\Controllers\Admin\AdminLandingController::class, 'publicConfig']);
Route::get('/public/plans', [\App\Http\Controllers\Admin\AdminLandingController::class, 'publicPlans']);

// Universal Biometric Device Push / Webhook Ingestion & ZKTeco ADMS Polling Endpoints
Route::post('/biometric/v1/push', [\App\Http\Controllers\HrmAttendanceController::class, 'ingestBiometricWebhook']);
Route::post('/hrm/biometric/push', [\App\Http\Controllers\HrmAttendanceController::class, 'ingestBiometricWebhook']);
Route::post('/iclock/cdata', [\App\Http\Controllers\HrmAttendanceController::class, 'ingestBiometricWebhook']);
Route::get('/iclock/getrequest', [\App\Http\Controllers\HrmAttendanceController::class, 'zktecoGetRequest']);
Route::post('/iclock/devicecmd', [\App\Http\Controllers\HrmAttendanceController::class, 'zktecoDeviceCmd']);

// ============================================================
// AUTHENTICATED USER API ROUTES
// ============================================================

Route::middleware(['auth:sanctum'])->group(function () {

    // Returns current user profile + computed role (cached)
    Route::get('/user', function (Request $request) {
        $user = $request->user();
        $access = \App\Support\PerformanceCache::getUserAccessContext($user->id, $user->email);

        return array_merge($user->only(['id', 'name', 'full_name', 'email', 'phone', 'created_at']), [
            'role'              => $access['role'],
            'admin_role'        => $access['admin_role'],
            'is_admin'          => (bool) ($access['is_admin'] ?? false),
            'is_super_admin'    => (bool) ($access['is_admin'] ?? false),
            'assigned_store_id' => $access['assigned_store_id'],
            'email'             => $user->email,
            'full_name'         => $user->full_name ?? $user->name,
        ]);
    });

    // Create staff user
    Route::post('/auth/v1/create-staff', [AuthController::class, 'createStaff']);
    Route::post('/auth/v1/update-staff-password', [AuthController::class, 'updateStaffPassword']);
    Route::post('/auth/v1/transfer-staff/{id}', [AuthController::class, 'transferStaff']);

    // Store creation policy (per-user multi-store allowance & mode)
    Route::get('/store-creation-policy', function (Request $request) {
        return response()->json(\App\Support\StoreAccessHelper::getStoreCreationPolicy($request->user()));
    });

    // Store-scoped administrative activity & audit log
    Route::get('/store/audit-logs', function (Request $request) {
        $storeId = (string) ($request->query('store_id') ?? '');
        if (!$storeId) {
            return response()->json(['error' => 'store_id is required'], 400);
        }
        if (!\App\Support\StoreAccessHelper::canManageStoreStaff($request->user(), $storeId)) {
            return response()->json(['error' => 'Forbidden: Store management permission required.'], 403);
        }

        $query = \App\Models\AuditLog::where('store_id', $storeId)->orderByDesc('created_at');
        if ($request->filled('action')) {
            $query->where('action', (string) $request->query('action'));
        }
        if ($request->filled('from')) {
            $query->whereDate('created_at', '>=', (string) $request->query('from'));
        }
        if ($request->filled('to')) {
            $query->whereDate('created_at', '<=', (string) $request->query('to'));
        }

        return response()->json($query->limit(300)->get());
    });

    Route::get('/announcements/active', [\App\Http\Controllers\Admin\AdminGovernanceController::class, 'activeAnnouncements']);
    Route::get('/owner/stores-summary', [\App\Http\Controllers\Admin\AdminGovernanceController::class, 'ownerStoresSummary']);
    Route::post('/user/active-store', [\App\Http\Controllers\WebAuthController::class, 'setActiveStore']);

    // Full Restaurant Pro API endpoints (strictly store_id isolated)
    Route::prefix('restaurant')->group(function () {
        Route::get('/dashboard', [\App\Http\Controllers\RestaurantController::class, 'dashboard']);
        Route::get('/floor', [\App\Http\Controllers\RestaurantController::class, 'floorIndex']);
        Route::post('/zones', [\App\Http\Controllers\RestaurantController::class, 'saveZone']);
        Route::post('/tables', [\App\Http\Controllers\RestaurantController::class, 'saveTable']);
        Route::patch('/tables/{id}/status', [\App\Http\Controllers\RestaurantController::class, 'updateTableStatus']);
        Route::post('/tables/transfer', [\App\Http\Controllers\RestaurantController::class, 'transferTable']);

        Route::get('/menu', [\App\Http\Controllers\RestaurantController::class, 'menuIndex']);
        Route::post('/menu/categories', [\App\Http\Controllers\RestaurantController::class, 'saveCategory']);
        Route::post('/menu/items', [\App\Http\Controllers\RestaurantController::class, 'saveMenuItem']);
        Route::patch('/menu/items/{id}/availability', [\App\Http\Controllers\RestaurantController::class, 'toggleAvailability']);
        Route::delete('/menu/items/{id}', [\App\Http\Controllers\RestaurantController::class, 'deleteMenuItem']);

        Route::get('/orders', [\App\Http\Controllers\RestaurantController::class, 'ordersIndex']);
        Route::post('/orders', [\App\Http\Controllers\RestaurantController::class, 'storeOrder']);
        Route::patch('/orders/{id}/status', [\App\Http\Controllers\RestaurantController::class, 'updateOrderStatus']);
        Route::post('/orders/{id}/checkout', [\App\Http\Controllers\RestaurantController::class, 'checkoutOrder']);
        Route::post('/orders/{id}/toggle-rush', [\App\Http\Controllers\RestaurantController::class, 'toggleOrderRush']);
        Route::post('/orders/{id}/notify-ready', [\App\Http\Controllers\RestaurantController::class, 'notifyOrderReady']);

        Route::post('/menu/items/{id}/portions', [\App\Http\Controllers\RestaurantController::class, 'updateMenuPortions']);
        Route::get('/public-menu-settings', [\App\Http\Controllers\RestaurantController::class, 'publicMenuSettings']);
        Route::post('/public-menu-settings', [\App\Http\Controllers\RestaurantController::class, 'savePublicMenuSettings']);
        Route::get('/analytics', [\App\Http\Controllers\RestaurantController::class, 'analytics']);

        Route::get('/wastage', [\App\Http\Controllers\RestaurantController::class, 'wastageIndex']);
        Route::post('/wastage', [\App\Http\Controllers\RestaurantController::class, 'storeWastage']);
    });
    Route::get('/shift-close/summary', [\App\Http\Controllers\StoreShiftCloseController::class, 'summary']);
    Route::post('/shift-close', [\App\Http\Controllers\StoreShiftCloseController::class, 'store']);

    // Stock Transfer Details & Completion Workflow
    Route::get('/rest/v1/stock-transfers/{id}/details', [\App\Http\Controllers\StockTransferController::class, 'details']);
    Route::post('/rest/v1/stock-transfers/{id}/accept', [\App\Http\Controllers\StockTransferController::class, 'accept']);
    Route::post('/rest/v1/stock-transfers/{id}/reject', [\App\Http\Controllers\StockTransferController::class, 'reject']);

    // Process Return, Purchase, Transfers, and Expense Reversals
    Route::post('/rest/v1/complete-sale', [\App\Http\Controllers\SaleController::class, 'store']);
    Route::get('/rest/v1/quotations', [\App\Http\Controllers\SaleController::class, 'listQuotations']);
    Route::post('/rest/v1/quotations', [\App\Http\Controllers\SaleController::class, 'storeQuotation']);
    Route::patch('/rest/v1/quotations/{id}/convert', [\App\Http\Controllers\SaleController::class, 'convertQuotation']);
    Route::get('/rest/v1/inventory-valuation', [\App\Http\Controllers\StockReportController::class, 'valuationAndDeadStock']);
    Route::get('/rest/v1/item-reconciliations', [\App\Http\Controllers\StockReportController::class, 'listReconciliations']);
    Route::post('/rest/v1/item-reconciliations', [\App\Http\Controllers\StockReportController::class, 'storeReconciliation']);
    Route::post('/rest/v1/process-return', [\App\Http\Controllers\ReturnController::class, 'processReturn']);
    Route::post('/rest/v1/process-purchase', [\App\Http\Controllers\PurchaseController::class, 'processPurchase']);
    Route::post('/rest/v1/return-purchase', [\App\Http\Controllers\PurchaseController::class, 'returnPurchase']);
    Route::post('/rest/v1/purchases/{id}/return', [\App\Http\Controllers\PurchaseController::class, 'returnPurchase']);
    Route::post('/rest/v1/delete-purchase', [\App\Http\Controllers\PurchaseController::class, 'deletePurchase']);
    Route::delete('/rest/v1/purchases/{id}', [\App\Http\Controllers\PurchaseController::class, 'deletePurchase']);
    Route::post('/rest/v1/pay-supplier-debt', [\App\Http\Controllers\PurchaseController::class, 'paySupplierDebt']);
    Route::post('/rest/v1/supplier-credits', [\App\Http\Controllers\PurchaseController::class, 'addSupplierCredit']);
    Route::post('/rest/v1/process-transfer', [\App\Http\Controllers\TransferController::class, 'processTransfer']);
    Route::post('/rest/v1/refund-expense', [\App\Http\Controllers\ExpenseController::class, 'refundExpense']);
    Route::post('/rest/v1/expenses/{id}/refund', [\App\Http\Controllers\ExpenseController::class, 'refundExpense']);
    Route::patch('/rest/v1/expenses/{id}', [\App\Http\Controllers\ExpenseController::class, 'update']);
    Route::delete('/rest/v1/expenses/{id}', [\App\Http\Controllers\ExpenseController::class, 'destroy']);
    // Receipt Details Lookup (by ID, receipt_no RCP-..., or customer debt)
    Route::get('/rest/v1/receipt-details/{identifier}', [\App\Http\Controllers\SaleController::class, 'getReceiptDetails']);
    Route::get('/receipt-details/{identifier}', [\App\Http\Controllers\SaleController::class, 'getReceiptDetails']);

    // Dynamic REST API — protected by store access check for normal users
    // Admin users bypass store scoping (they can access all data)
    Route::middleware([
        \App\Http\Middleware\CheckStoreAccess::class,
        \App\Http\Middleware\CheckFeatureAccess::class
    ])->group(function () {
        
        // Fast cached store license & feature check endpoint
        Route::post('/rest/v1/rpc/get_store_license', function (Request $request) {
            $storeId = $request->input('_store_id') ?? $request->input('store_id');
            if (!$storeId) return response()->json(['error' => 'Store ID is required'], 400);

            $licenseCtx = \App\Support\PerformanceCache::getStoreLicenseContext($storeId);
            $licenseStatusObj = [
                'status' => $licenseCtx['status'] ?? 'none',
                'plan_name' => $licenseCtx['plan_name'] ?? 'Free',
                'expiry_date' => $licenseCtx['expiry_date'] ?? null,
                'days_remaining' => $licenseCtx['days_remaining'] ?? 999,
                'max_users' => $licenseCtx['max_users'] ?? null,
                'max_devices' => $licenseCtx['max_devices'] ?? null,
                'features' => $licenseCtx['features'] ?? [],
            ];
            return response()->json([
                'status' => $licenseStatusObj,
                'features' => $licenseCtx['features'] ?? [],
            ]);
        });

        // Fast optimized endpoint to get all store data in one request
        Route::post('/rest/v1/rpc/get_store_data', function (Request $request) {
            $storeId = $request->input('_store_id') ?? $request->input('store_id');
            if (!$storeId) return response()->json(['error' => 'Store ID is required'], 400);

            // Fetch only lightweight or necessary historical data (limit to recent 500 to prevent bloat)
            $recentSales = \App\Models\Sale::where('store_id', $storeId)->orderByRaw('COALESCE(sold_at, created_at) desc')->take(500)->get();
            $recentSalesIds = $recentSales->pluck('id');
            $purchases = \App\Models\Purchase::where('store_id', $storeId)->orderBy('created_at', 'desc')->take(200)->get();
            $purchaseIds = $purchases->pluck('id');
            $licenseCtx = \App\Support\PerformanceCache::getStoreLicenseContext($storeId);
            $licenseStatusObj = [
                'status' => $licenseCtx['status'] ?? 'none',
                'plan_name' => $licenseCtx['plan_name'] ?? 'Free',
                'expiry_date' => $licenseCtx['expiry_date'] ?? null,
                'days_remaining' => $licenseCtx['days_remaining'] ?? 999,
                'max_users' => $licenseCtx['max_users'] ?? null,
                'max_devices' => $licenseCtx['max_devices'] ?? null,
                'features' => $licenseCtx['features'] ?? [],
            ];

            $hasPatients = \Illuminate\Support\Facades\Schema::hasTable('patients');
            $hasServices = \Illuminate\Support\Facades\Schema::hasTable('dental_services');
            $hasDentalItems = \Illuminate\Support\Facades\Schema::hasTable('dental_items');
            $hasTreatments = \Illuminate\Support\Facades\Schema::hasTable('treatments');
            $hasAppointments = \Illuminate\Support\Facades\Schema::hasTable('appointments');
            $hasDentalCharts = \Illuminate\Support\Facades\Schema::hasTable('dental_charts');
            $hasDoctors = \Illuminate\Support\Facades\Schema::hasTable('doctors');
            $hasPharmacyMedicines = \Illuminate\Support\Facades\Schema::hasTable('pharmacy_medicines');
            $hasPharmacyUnits = \Illuminate\Support\Facades\Schema::hasTable('pharmacy_units');
            $hasPharmacyBatches = \Illuminate\Support\Facades\Schema::hasTable('pharmacy_batches');
            $hasPrescriptions = \Illuminate\Support\Facades\Schema::hasTable('prescriptions');
            $hasPrescriptionItems = \Illuminate\Support\Facades\Schema::hasTable('prescription_items');
            $hasPharmacySales = \Illuminate\Support\Facades\Schema::hasTable('pharmacy_sales');
            $hasPharmacySaleItems = \Illuminate\Support\Facades\Schema::hasTable('pharmacy_sale_items');

            $recentPrescriptions = $hasPrescriptions ? \App\Models\Prescription::where('store_id', $storeId)->orderBy('created_at', 'desc')->take(300)->get() : collect();
            $recentPrescriptionIds = $recentPrescriptions->pluck('id');
            $recentPharmSales = $hasPharmacySales ? \App\Models\PharmacySale::where('store_id', $storeId)->orderBy('created_at', 'desc')->take(300)->get() : collect();
            $recentPharmSaleIds = $recentPharmSales->pluck('id');

            return response()->json([
                'items' => \App\Models\Item::with(['subCategory:id,store_id,name,parent_id'])->where('store_id', $storeId)->get(),
                'customers' => \App\Models\Customer::where('store_id', $storeId)->get(),
                'suppliers' => \App\Models\Supplier::where('store_id', $storeId)->get(),
                'expenses' => \App\Models\Expense::with(['user:id,name,full_name', 'refunder:id,name,full_name'])->where('store_id', $storeId)->orderBy('created_at', 'desc')->take(500)->get(),
                'sales' => $recentSales,
                // sale_items doesn't have store_id directly, get via sales
                'saleItems' => $recentSalesIds->isEmpty() ? [] : \App\Models\SaleItem::whereIn('sale_id', $recentSalesIds)->get(),
                'customerDebts' => \App\Models\CustomerDebt::where('store_id', $storeId)->get(),
                'payments' => \App\Models\Payment::with('user:id,name,full_name')->where('store_id', $storeId)->orderBy('created_at', 'desc')->take(500)->get(),
                'returns' => \App\Models\ReturnModel::where('store_id', $storeId)->orderBy('created_at', 'desc')->take(200)->get(),
                'staffAccounts' => \App\Models\StaffAccount::where('store_id', $storeId)->get(),
                'stockTransfers' => \App\Models\StockTransfer::where(function($q) use ($storeId) {
                    $q->where('source_store_id', $storeId)->orWhere('destination_store_id', $storeId);
                })->orderBy('created_at', 'desc')->take(200)->get(),
                'categories' => \App\Models\Category::where('store_id', $storeId)->orderBy('created_at', 'asc')->get(),
                'purchases' => $purchases,
                'purchaseItems' => $purchaseIds->isEmpty() ? [] : \App\Models\PurchaseItem::whereIn('purchase_id', $purchaseIds)->get(),
                'accountTransfers' => \App\Models\AccountTransfer::where('store_id', $storeId)->orderBy('created_at', 'desc')->take(200)->get(),
                'paymentAccounts' => \App\Models\PaymentAccount::where('store_id', $storeId)->get(),
                'patients' => $hasPatients ? \App\Models\Patient::where('store_id', $storeId)->orderBy('created_at', 'desc')->get() : [],
                'dentalServices' => $hasServices ? \App\Models\DentalService::where('store_id', $storeId)->get() : [],
                'dentalItems' => $hasDentalItems ? \App\Models\DentalItem::where('store_id', $storeId)->get() : [],
                'treatments' => $hasTreatments ? \App\Models\Treatment::where('store_id', $storeId)->orderBy('created_at', 'desc')->take(300)->get() : [],
                'appointments' => $hasAppointments ? \App\Models\Appointment::where('store_id', $storeId)->orderBy('appointment_date', 'asc')->get() : [],
                'dentalCharts' => $hasDentalCharts ? \App\Models\DentalChart::where('store_id', $storeId)->get() : [],
                'doctors' => $hasDoctors ? \App\Models\Doctor::where('store_id', $storeId)->get() : [],
                'pharmacyMedicines' => $hasPharmacyMedicines ? \App\Models\PharmacyMedicine::where('store_id', $storeId)->get() : [],
                'pharmacyUnits' => $hasPharmacyUnits ? \App\Models\PharmacyUnit::where('store_id', $storeId)->get() : [],
                'pharmacyBatches' => $hasPharmacyBatches ? \App\Models\PharmacyBatch::where('store_id', $storeId)->orderBy('expiry_date', 'asc')->get() : [],
                'prescriptions' => $recentPrescriptions,
                'prescriptionItems' => $hasPrescriptionItems && $recentPrescriptionIds->isNotEmpty() ? \App\Models\PrescriptionItem::whereIn('prescription_id', $recentPrescriptionIds)->get() : [],
                'pharmacySales' => $recentPharmSales,
                'pharmacySaleItems' => $hasPharmacySaleItems && $recentPharmSaleIds->isNotEmpty() ? \App\Models\PharmacySaleItem::whereIn('pharmacy_sale_id', $recentPharmSaleIds)->get() : [],
                'licenseStatus' => $licenseStatusObj,
                'storeFeatures' => $licenseCtx['features'] ?? [],
            ]);
        });

        Route::get('/dental/doctors', [\App\Http\Controllers\DoctorController::class, 'index']);
        Route::post('/dental/doctors', [\App\Http\Controllers\DoctorController::class, 'store']);
        Route::put('/dental/doctors/{id}', [\App\Http\Controllers\DoctorController::class, 'update']);
        Route::delete('/dental/doctors/{id}', [\App\Http\Controllers\DoctorController::class, 'destroy']);

        Route::get('/dental/services', [\App\Http\Controllers\DentalCatalogController::class, 'getServices']);
        Route::post('/dental/services', [\App\Http\Controllers\DentalCatalogController::class, 'storeService']);
        Route::put('/dental/services/{id}', [\App\Http\Controllers\DentalCatalogController::class, 'updateService']);
        Route::delete('/dental/services/{id}', [\App\Http\Controllers\DentalCatalogController::class, 'destroyService']);

        Route::get('/dental/items', [\App\Http\Controllers\DentalCatalogController::class, 'getItems']);
        Route::post('/dental/items', [\App\Http\Controllers\DentalCatalogController::class, 'storeItem']);
        Route::put('/dental/items/{id}', [\App\Http\Controllers\DentalCatalogController::class, 'updateItem']);
        Route::delete('/dental/items/{id}', [\App\Http\Controllers\DentalCatalogController::class, 'destroyItem']);

        Route::get('/dental/patients/{id}', [\App\Http\Controllers\PatientController::class, 'show']);
        Route::put('/dental/patients/{id}', [\App\Http\Controllers\PatientController::class, 'update']);
        Route::post('/dental/treatments/checkout', [\App\Http\Controllers\DentalBillingController::class, 'checkout']);
        Route::post('/dental/treatments/{id}/collect', [\App\Http\Controllers\DentalBillingController::class, 'collectBalance']);
        Route::post('/dental/charts/upsert', [\App\Http\Controllers\DentalBillingController::class, 'upsertChart']);
        Route::get('/dental/charts/history', [\App\Http\Controllers\DentalBillingController::class, 'toothHistory']);
        Route::get('/dental/reports/summary', [\App\Http\Controllers\DentalBillingController::class, 'reportsSummary']);

        Route::post('/pharmacy/dispense', [\App\Http\Controllers\PharmacyPosController::class, 'store']);
        Route::get('/pharmacy/sales-report', [\App\Http\Controllers\PharmacyPosController::class, 'salesReport']);
        Route::get('/pharmacy/analytics', [\App\Http\Controllers\PharmacyPosController::class, 'analytics']);
        Route::get('/pharmacy/returns', [\App\Http\Controllers\PharmacyReturnController::class, 'index']);
        Route::post('/pharmacy/returns', [\App\Http\Controllers\PharmacyReturnController::class, 'store']);
        Route::post('/pharmacy/sms-reminder', [\App\Http\Controllers\PharmacyPosController::class, 'sendSmsReminder']);
        Route::get('/pharmacy/sms-logs', [\App\Http\Controllers\PharmacyPosController::class, 'smsLogs']);
        Route::get('/pharmacy/reconciliations', [\App\Http\Controllers\PharmacyOperationsController::class, 'reconciliations']);
        Route::post('/pharmacy/reconciliations', [\App\Http\Controllers\PharmacyOperationsController::class, 'storeReconciliation']);
        Route::get('/pharmacy/controlled-logs', [\App\Http\Controllers\PharmacyOperationsController::class, 'controlledLogs']);
        Route::get('/pharmacy/batch-transfers', [\App\Http\Controllers\PharmacyOperationsController::class, 'batchTransfers']);
        Route::post('/pharmacy/batch-transfers', [\App\Http\Controllers\PharmacyOperationsController::class, 'storeBatchTransfer']);
        Route::get('/pharmacy/shift-summary', [\App\Http\Controllers\PharmacyOperationsController::class, 'shiftSummary']);
        Route::post('/pharmacy/shift-close', [\App\Http\Controllers\PharmacyOperationsController::class, 'closeShift']);
        Route::get('/pharmacy/write-offs', [\App\Http\Controllers\PharmacyOperationsController::class, 'writeOffs']);
        Route::post('/pharmacy/write-offs', [\App\Http\Controllers\PharmacyOperationsController::class, 'storeWriteOff']);
        Route::get('/pharmacy/doctors', [\App\Http\Controllers\DoctorController::class, 'index']);
        Route::post('/pharmacy/doctors', [\App\Http\Controllers\DoctorController::class, 'store']);
        Route::put('/pharmacy/doctors/{id}', [\App\Http\Controllers\DoctorController::class, 'update']);
        Route::delete('/pharmacy/doctors/{id}', [\App\Http\Controllers\DoctorController::class, 'destroy']);

        // Enterprise Double-Entry Accounting Engine (direct MySQL aggregations — no 500-row limit)
        Route::prefix('accounting')->middleware(['role:admin,accountant'])->group(function () {
            Route::get('/coa', [\App\Http\Controllers\AccountingController::class, 'indexCoa']);
            Route::post('/coa', [\App\Http\Controllers\AccountingController::class, 'storeCoa']);
            Route::patch('/coa/{id}', [\App\Http\Controllers\AccountingController::class, 'updateCoa']);
            Route::delete('/coa/{id}', [\App\Http\Controllers\AccountingController::class, 'destroyCoa']);

            Route::get('/journals', [\App\Http\Controllers\AccountingController::class, 'indexJournals']);
            Route::post('/journals', [\App\Http\Controllers\AccountingController::class, 'storeManualJournal']);
            Route::post('/journals/{id}/reverse', [\App\Http\Controllers\AccountingController::class, 'reverseJournal']);

            Route::get('/ledger', [\App\Http\Controllers\AccountingController::class, 'generalLedger']);
            Route::get('/trial-balance', [\App\Http\Controllers\AccountingController::class, 'trialBalance']);
            Route::get('/profit-loss', [\App\Http\Controllers\AccountingController::class, 'profitAndLoss']);
            Route::get('/balance-sheet', [\App\Http\Controllers\AccountingController::class, 'balanceSheet']);
            Route::get('/inventory-reconciliation', [\App\Http\Controllers\AccountingController::class, 'inventoryReconciliation']);
            Route::post('/reconcile-inventory', [\App\Http\Controllers\AccountingController::class, 'reconcileInventory']);
        });

        // Historical As-Of Date Stock Valuation Report
        Route::get('/stock-report', [\App\Http\Controllers\StockReportController::class, 'index']);

        // Full HRM, Universal Biometric Connector & Smart Attendance Module
        Route::prefix('hrm')->group(function () {
            Route::get('/overview', [\App\Http\Controllers\HrmAttendanceController::class, 'overview']);
            Route::get('/reports/all', [\App\Http\Controllers\HrmAttendanceController::class, 'allReport']);
            Route::get('/reports/personal', [\App\Http\Controllers\HrmAttendanceController::class, 'personalReport']);

            Route::get('/departments', [\App\Http\Controllers\HrmAttendanceController::class, 'indexDepartments']);
            Route::post('/departments', [\App\Http\Controllers\HrmAttendanceController::class, 'storeDepartment']);
            Route::match(['put', 'patch'], '/departments/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'updateDepartment']);
            Route::delete('/departments/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'destroyDepartment']);

            Route::get('/employees/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'employeeShow']);
            Route::post('/employees', [\App\Http\Controllers\HrmAttendanceController::class, 'storeEmployee']);
            Route::post('/employees/{id}/push-biometric', [\App\Http\Controllers\HrmAttendanceController::class, 'pushEmployeeToBiometric']);
            Route::match(['put', 'patch'], '/employees/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'updateEmployee']);
            Route::delete('/employees/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'destroyEmployee']);

            Route::post('/shifts', [\App\Http\Controllers\HrmAttendanceController::class, 'storeShift']);
            Route::match(['put', 'patch'], '/shifts/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'updateShift']);
            Route::delete('/shifts/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'destroyShift']);

            Route::post('/devices', [\App\Http\Controllers\HrmAttendanceController::class, 'storeDevice']);
            Route::post('/devices/{id}/push-employees', [\App\Http\Controllers\HrmAttendanceController::class, 'pushDeviceEmployees']);
            Route::get('/devices/{id}/export-users', [\App\Http\Controllers\HrmAttendanceController::class, 'exportDeviceUsers']);
            Route::match(['put', 'patch'], '/devices/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'updateDevice']);
            Route::delete('/devices/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'destroyDevice']);

            Route::post('/attendance/manual', [\App\Http\Controllers\HrmAttendanceController::class, 'recordManualOrImportAttendance']);
            Route::post('/attendance/batch-import', [\App\Http\Controllers\HrmAttendanceController::class, 'recordManualOrImportAttendance']);

            Route::post('/leaves', [\App\Http\Controllers\HrmAttendanceController::class, 'storeLeaveRequest']);
            Route::match(['put', 'patch'], '/leaves/{id}', [\App\Http\Controllers\HrmAttendanceController::class, 'updateLeaveStatus']);
            Route::match(['put', 'patch'], '/leaves/{id}/status', [\App\Http\Controllers\HrmAttendanceController::class, 'updateLeaveStatus']);
        });

        Route::get('/rest/v1/{table}', [DynamicApiController::class, 'index']);
        Route::post('/rest/v1/{table}', [DynamicApiController::class, 'store']);
        Route::patch('/rest/v1/{table}', [DynamicApiController::class, 'update']);
        Route::delete('/rest/v1/{table}', [DynamicApiController::class, 'destroy']);

        // Super Admin API endpoints (License Audit/History/Extend/Plan & Business Models)
        Route::prefix('admin')->middleware(['admin', 'role:super_admin'])->group(function () {
            Route::get('/licenses/audit-summaries', [\App\Http\Controllers\Admin\AdminLicenseController::class, 'summaries']);
            Route::get('/licenses/billing', [\App\Http\Controllers\Admin\AdminLicenseController::class, 'billingIndex']);
            Route::post('/licenses/billing/{logId}/settle', [\App\Http\Controllers\Admin\AdminLicenseController::class, 'settleCredit']);
            Route::get('/licenses/{id}/history', [\App\Http\Controllers\Admin\AdminLicenseController::class, 'history']);
            Route::get('/licenses/{id}/statement', [\App\Http\Controllers\Admin\AdminLicenseController::class, 'statement']);
            Route::post('/licenses/{id}/extend', [\App\Http\Controllers\Admin\AdminLicenseController::class, 'extend']);
            Route::post('/licenses/{id}/change-plan', [\App\Http\Controllers\Admin\AdminLicenseController::class, 'changePlan']);

            Route::get('/payment-accounts', [\App\Http\Controllers\Admin\AdminPlatformPaymentAccountController::class, 'index']);
            Route::post('/payment-accounts', [\App\Http\Controllers\Admin\AdminPlatformPaymentAccountController::class, 'store']);
            Route::put('/payment-accounts/{id}', [\App\Http\Controllers\Admin\AdminPlatformPaymentAccountController::class, 'update']);
            Route::delete('/payment-accounts/{id}', [\App\Http\Controllers\Admin\AdminPlatformPaymentAccountController::class, 'destroy']);

            Route::get('/business-models', [\App\Http\Controllers\Admin\AdminBusinessModelController::class, 'adminIndex']);
            Route::post('/business-models', [\App\Http\Controllers\Admin\AdminBusinessModelController::class, 'store']);
            Route::patch('/business-models/{id}', [\App\Http\Controllers\Admin\AdminBusinessModelController::class, 'update']);
            Route::delete('/business-models/{id}', [\App\Http\Controllers\Admin\AdminBusinessModelController::class, 'destroy']);

            Route::get('/audit-logs', [\App\Http\Controllers\Admin\AdminGovernanceController::class, 'auditLogs']);
            Route::get('/announcements', [\App\Http\Controllers\Admin\AdminGovernanceController::class, 'announcementsIndex']);
            Route::post('/announcements', [\App\Http\Controllers\Admin\AdminGovernanceController::class, 'storeAnnouncement']);
            Route::put('/announcements/{id}', [\App\Http\Controllers\Admin\AdminGovernanceController::class, 'updateAnnouncement']);
            Route::delete('/announcements/{id}', [\App\Http\Controllers\Admin\AdminGovernanceController::class, 'destroyAnnouncement']);
            Route::get('/system-health', [\App\Http\Controllers\Admin\AdminGovernanceController::class, 'systemHealth']);
            Route::get('/landing-settings', [\App\Http\Controllers\Admin\AdminLandingController::class, 'adminShow']);
            Route::put('/landing-settings', [\App\Http\Controllers\Admin\AdminLandingController::class, 'adminUpdate']);

            Route::post('/users/{id}/multi-store-policy', function (Request $request, string $id) {
                $targetUser = \App\Models\User::findOrFail($id);

                $isUnlimited = filter_var(
                    $request->input('is_unlimited_stores', false),
                    FILTER_VALIDATE_BOOLEAN
                );
                $request->merge([
                    'is_unlimited_stores' => $isUnlimited,
                ]);

                $validated = $request->validate([
                    'max_stores_override' => 'nullable|integer|min:1|max:500',
                    'is_unlimited_stores' => 'sometimes|boolean',
                    'multi_store_mode' => 'required|in:branch_only,independent',
                ]);

                $unlimitedFlag = (bool) ($validated['is_unlimited_stores'] ?? $isUnlimited);

                $targetUser->update([
                    'max_stores_override' => $unlimitedFlag ? null : ($validated['max_stores_override'] ?? 1),
                    'is_unlimited_stores' => $unlimitedFlag,
                    'multi_store_mode' => $validated['multi_store_mode'],
                ]);

                \App\Support\PerformanceCache::forgetUserAccessContext((string) $targetUser->id);

                return response()->json([
                    'success' => true,
                    'user' => $targetUser->fresh(),
                ]);
            });
        });
        
        Route::post('/upload-image', function (Request $request) {
            $request->validate([
                'image' => [
                    'required',
                    'file',
                    'max:350',
                    function ($attribute, $value, $fail) {
                        if ($value->getSize() > 350000) {
                            $fail('Image size must not exceed 350KB.');
                            return;
                        }
                        $ext = strtolower($value->getClientOriginalExtension());
                        $allowedExts = ['jpeg', 'png', 'jpg', 'svg', 'webp', 'ico'];
                        if (!in_array($ext, $allowedExts)) {
                            $fail('The image must be a file of type: jpeg, png, jpg, svg, webp, ico.');
                        }
                    },
                ],
                'folder' => 'required|string|in:store-logos,product-images,system-branding,announcements',
            ], [
                'image.max' => 'Image size must not exceed 350KB.',
            ]);
            
            $file = $request->file('image');
            $folder = $request->input('folder');
            
            $ext = strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $file->getClientOriginalExtension()));
            // Create a unique filename
            $filename = uniqid() . '_' . time() . '.' . $ext;
            
            $rawContents = @file_get_contents($file->getRealPath());
            $mimeMap = [
                'jpg'  => 'image/jpeg',
                'jpeg' => 'image/jpeg',
                'png'  => 'image/png',
                'svg'  => 'image/svg+xml',
                'webp' => 'image/webp',
                'ico'  => 'image/x-icon',
            ];
            $mimeType = $mimeMap[$ext] ?? ($file->getMimeType() ?: 'image/png');

            $destinationDir = public_path('uploads/' . $folder);
            try {
                if (!is_dir($destinationDir)) {
                    @mkdir($destinationDir, 0777, true);
                }

                if (is_dir($destinationDir) && is_writable($destinationDir)) {
                    // Move directly to public/uploads folder to avoid storage symlink issues on shared hosting
                    $file->move($destinationDir, $filename);
                    $path = 'uploads/' . $folder . '/' . $filename;
                    return response()->json([
                        'path' => $path,
                        'url' => '/' . $path
                    ]);
                }
            } catch (\Throwable $e) {
                // Fallback to inline data URI when running inside a read-only Program Files directory
            }

            $dataUri = 'data:' . $mimeType . ';base64,' . base64_encode($rawContents ?: '');
            return response()->json([
                'path' => $dataUri,
                'url' => $dataUri,
            ]);
        });
    });

    // Diagnostic route
    Route::get('/test-data', function (Request $request) {
        $user = $request->user();
        return response()->json([
            'user'   => $user,
            'stores' => \App\Models\Store::where('owner_user_id', $user->id)->get(),
        ]);
    });
});
