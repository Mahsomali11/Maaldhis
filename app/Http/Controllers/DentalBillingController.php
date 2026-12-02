<?php

namespace App\Http\Controllers;

use App\Models\DentalChart;
use App\Models\DentalConsent;
use App\Models\DentalItem;
use App\Models\DentalLabOrder;
use App\Models\DentalToothHistory;
use App\Models\Doctor;
use App\Models\Item;
use App\Models\Payment;
use App\Models\Treatment;
use App\Services\AccountingService;
use App\Support\StoreAccessHelper;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DentalBillingController extends Controller
{
    /**
     * Atomic Dental Treatment Checkout:
     * - Enforces store_id authorization
     * - Idempotency protection via (store_id, idempotency_key)
     * - Sequential DEN-YYYY-XXXX invoice generation under lockForUpdate
     * - Atomic dental_items stock validation & deduction
     * - Balanced AccountingService journal + COGS + Payment ledger
     */
    public function checkout(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|uuid|exists:stores,id',
            'patient_id' => 'nullable|uuid',
            'patient_name' => 'required|string|max:255',
            'appointment_id' => 'nullable|uuid',
            'tooth_numbers' => 'nullable|string|max:255',
            'procedure_name' => 'nullable|string|max:500',
            'category' => 'nullable|string|max:100',
            'cdt_codes' => 'nullable|string|max:255',
            'diagnosis' => 'nullable|string',
            'icd_codes' => 'nullable|string|max:255',
            'prescription' => 'nullable|string',
            'doctor_id' => 'nullable|uuid',
            'doctor_name' => 'nullable|string|max:255',
            'doctor_license' => 'nullable|string|max:100',
            'cost' => 'required|numeric|min:0',
            'discount' => 'nullable|numeric|min:0',
            'total_amount' => 'required|numeric|min:0',
            'paid_amount' => 'nullable|numeric|min:0',
            'payment_method' => 'nullable|string|max:50',
            'payment_account_id' => 'nullable|uuid',
            'items_detail' => 'required|array|min:1',
            'notes' => 'nullable|string',
            'idempotency_key' => 'nullable|string|max:100',
            'consent_signed' => 'nullable|boolean',
            'consent_notes' => 'nullable|string',
            'patient_signature_name' => 'nullable|string|max:255',
        ]);

        $storeId = (string) $validated['store_id'];
        $user = $request->user();
        if (!StoreAccessHelper::canUserAccessStore($user, $storeId)) {
            return response()->json(['error' => 'Forbidden: Unauthorized store access.'], 403);
        }

        $idempotencyKey = trim((string) ($validated['idempotency_key'] ?? ''));

        try {
            $result = DB::transaction(function () use ($validated, $storeId, $user, $idempotencyKey) {
                if ($idempotencyKey !== '') {
                    $existing = Treatment::where('store_id', $storeId)
                        ->where('idempotency_key', $idempotencyKey)
                        ->first();
                    if ($existing) {
                        return ['treatment' => $existing, 'deduplicated' => true];
                    }
                }

                $lines = $validated['items_detail'];
                $productLines = array_filter($lines, fn ($l) => ($l['type'] ?? 'service') === 'product' && !empty($l['item_id']));

                // Lock and deduct physical dental consumables atomically
                foreach ($productLines as $line) {
                    $itemId = (string) $line['item_id'];
                    $qty = max(0, (float) ($line['quantity'] ?? 1));
                    if ($qty <= 0) {
                        continue;
                    }

                    $dentalItem = DentalItem::where('id', $itemId)
                        ->where('store_id', $storeId)
                        ->lockForUpdate()
                        ->first();

                    if ($dentalItem) {
                        if ((float) $dentalItem->stock_quantity < $qty) {
                            throw new \RuntimeException("Insufficient stock for {$dentalItem->name} (available: {$dentalItem->stock_quantity}).");
                        }
                        $dentalItem->stock_quantity = max(0, (float) $dentalItem->stock_quantity - $qty);
                        $dentalItem->save();
                    }

                    $retailItem = Item::where('id', $itemId)
                        ->where('store_id', $storeId)
                        ->lockForUpdate()
                        ->first();
                    if ($retailItem) {
                        $retailItem->quantity = max(0, (float) $retailItem->quantity - $qty);
                        $retailItem->save();
                    }
                }

                // Generate sequential DEN-YYYY-XXXX safely under lock
                $year = now()->format('Y');
                $prefix = "DEN-{$year}-";
                $lastInvoiceNo = Treatment::where('store_id', $storeId)
                    ->where('invoice_no', 'like', $prefix . '%')
                    ->lockForUpdate()
                    ->orderByDesc('invoice_no')
                    ->value('invoice_no');

                $nextSeq = 1;
                if ($lastInvoiceNo && preg_match('/^DEN-\d{4}-(\d+)$/', (string) $lastInvoiceNo, $m)) {
                    $nextSeq = ((int) $m[1]) + 1;
                }
                $invoiceNo = $prefix . str_pad((string) $nextSeq, 4, '0', STR_PAD_LEFT);

                // Resolve doctor license if doctor_id or doctor_name provided
                $doctorLicense = $validated['doctor_license'] ?? null;
                $doctorId = $validated['doctor_id'] ?? null;
                if ((!$doctorLicense || !$doctorId) && !empty($validated['doctor_name'])) {
                    $doc = Doctor::where('store_id', $storeId)
                        ->where('name', $validated['doctor_name'])
                        ->first();
                    if ($doc) {
                        $doctorId = $doctorId ?: (string) $doc->id;
                        $doctorLicense = $doctorLicense ?: $doc->license_number;
                    }
                }

                $cost = round((float) $validated['cost'], 2);
                $discount = round((float) ($validated['discount'] ?? 0), 2);
                $totalAmount = round(max(0, (float) $validated['total_amount']), 2);
                $paidAmount = min($totalAmount, round(max(0, (float) ($validated['paid_amount'] ?? 0)), 2));
                $balanceAmount = round(max(0, $totalAmount - $paidAmount), 2);
                $paymentStatus = $balanceAmount <= 0.005 ? 'paid' : ($paidAmount > 0 ? 'partial' : 'unpaid');
                $consentSigned = !empty($validated['consent_signed']);

                $treatment = Treatment::create([
                    'id' => (string) Str::uuid(),
                    'store_id' => $storeId,
                    'patient_id' => $validated['patient_id'] ?? null,
                    'patient_name' => trim($validated['patient_name']),
                    'appointment_id' => $validated['appointment_id'] ?? null,
                    'invoice_no' => $invoiceNo,
                    'idempotency_key' => $idempotencyKey !== '' ? $idempotencyKey : null,
                    'tooth_numbers' => $validated['tooth_numbers'] ?? null,
                    'procedure_name' => $validated['procedure_name'] ?? 'Dental Treatment',
                    'category' => $validated['category'] ?? 'Clinical Procedure',
                    'cdt_codes' => $validated['cdt_codes'] ?? null,
                    'diagnosis' => $validated['diagnosis'] ?? null,
                    'icd_codes' => $validated['icd_codes'] ?? null,
                    'prescription' => $validated['prescription'] ?? null,
                    'doctor_id' => $doctorId,
                    'doctor_name' => $validated['doctor_name'] ?? null,
                    'doctor_license' => $doctorLicense,
                    'cost' => $cost,
                    'discount' => $discount,
                    'total_amount' => $totalAmount,
                    'paid_amount' => $paidAmount,
                    'balance_amount' => $balanceAmount,
                    'payment_status' => $paymentStatus,
                    'payment_method' => $validated['payment_method'] ?? 'Cash',
                    'payment_account_id' => $validated['payment_account_id'] ?? null,
                    'status' => 'completed',
                    'consent_signed' => $consentSigned,
                    'consent_signed_at' => $consentSigned ? now() : null,
                    'consent_notes' => $validated['consent_notes'] ?? null,
                    'items_detail' => $lines,
                    'notes' => $validated['notes'] ?? null,
                    'performed_at' => now(),
                    'created_by' => $user?->id ? (string) $user->id : null,
                ]);

                if ($consentSigned && !empty($validated['patient_id'])) {
                    DentalConsent::create([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'patient_id' => $validated['patient_id'],
                        'patient_name' => trim($validated['patient_name']),
                        'treatment_id' => $treatment->id,
                        'doctor_name' => $validated['doctor_name'] ?? null,
                        'procedure_summary' => $treatment->procedure_name,
                        'risks_disclosed' => $validated['consent_notes'] ?? 'Standard clinical risks, alternatives, and post-operative instructions explained and accepted.',
                        'patient_signature_name' => $validated['patient_signature_name'] ?? trim($validated['patient_name']),
                        'signed_at' => now(),
                        'status' => 'signed',
                        'created_by' => $user?->id ? (string) $user->id : null,
                    ]);
                }

                $accounting = app(AccountingService::class);
                $actorId = $user?->id ? (string) $user->id : null;
                $accounting->postTreatmentJournal($treatment, $actorId);

                if ($paidAmount > 0.005) {
                    Payment::create([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'amount' => $paidAmount,
                        'method' => strtolower((string) ($validated['payment_method'] ?? 'cash')),
                        'payment_account_id' => $validated['payment_account_id'] ?? null,
                        'payment_type' => 'dental_invoice',
                        'direction' => 'in',
                        'reference' => $invoiceNo,
                        'created_by' => $actorId,
                    ]);
                }

                return ['treatment' => $treatment, 'deduplicated' => false];
            });

            return response()->json($result['treatment'], $result['deduplicated'] ? 200 : 201);
        } catch (\RuntimeException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }

    /**
     * Atomic Balance Collection on an existing Dental Treatment Invoice.
     */
    public function collectBalance(Request $request, string $id)
    {
        $validated = $request->validate([
            'amount' => 'required|numeric|min:0.01',
            'payment_method' => 'required|string|max:50',
            'payment_account_id' => 'nullable|uuid',
        ]);

        $user = $request->user();

        try {
            $treatment = DB::transaction(function () use ($id, $validated, $user) {
                $treatment = Treatment::where('id', $id)->lockForUpdate()->firstOrFail();

                if (!StoreAccessHelper::canUserAccessStore($user, (string) $treatment->store_id)) {
                    abort(403, 'Forbidden: Unauthorized store access.');
                }

                $addPaid = round((float) $validated['amount'], 2);
                if ($addPaid > ((float) $treatment->balance_amount + 0.005)) {
                    throw new \RuntimeException('Payment amount exceeds outstanding balance.');
                }

                $newPaid = round((float) $treatment->paid_amount + $addPaid, 2);
                $newBalance = round(max(0, (float) $treatment->total_amount - $newPaid), 2);
                $newStatus = $newBalance <= 0.005 ? 'paid' : 'partial';
                $accountId = $validated['payment_account_id'] ?? $treatment->payment_account_id;

                $treatment->update([
                    'paid_amount' => $newPaid,
                    'balance_amount' => $newBalance,
                    'payment_status' => $newStatus,
                    'payment_account_id' => $accountId,
                ]);

                $actorId = $user?->id ? (string) $user->id : null;
                $payment = Payment::create([
                    'id' => (string) Str::uuid(),
                    'store_id' => $treatment->store_id,
                    'amount' => $addPaid,
                    'method' => strtolower((string) $validated['payment_method']),
                    'payment_account_id' => $accountId,
                    'payment_type' => 'dental_invoice',
                    'direction' => 'in',
                    'reference' => $treatment->invoice_no,
                    'created_by' => $actorId,
                ]);

                app(AccountingService::class)->postPaymentJournal($payment, $actorId);

                return $treatment->fresh();
            });

            return response()->json($treatment);
        } catch (\RuntimeException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }
    }

    /**
     * Safe per-(store_id, patient_id, dentition_type, tooth_number) upsert for Odontogram charting.
     */
    public function upsertChart(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|uuid|exists:stores,id',
            'patient_id' => 'required|uuid|exists:patients,id',
            'dentition_type' => 'nullable|in:adult,pediatric',
            'tooth_number' => 'required|integer',
            'tooth_code' => 'nullable|string|max:10',
            'fdi_number' => 'nullable|string|max:10',
            'tooth_name' => 'nullable|string|max:255',
            'condition_status' => 'required|string|max:50',
            'surface' => 'nullable|string|max:100',
            'surfaces' => 'nullable|array',
            'diagnosis' => 'nullable|string',
            'icd_code' => 'nullable|string|max:30',
            'treatment_plan' => 'nullable|string',
            'cdt_code' => 'nullable|string|max:30',
            'notes' => 'nullable|string',
            'radiograph_notes' => 'nullable|string',
        ]);

        if (!StoreAccessHelper::canUserAccessStore($request->user(), (string) $validated['store_id'])) {
            return response()->json(['error' => 'Forbidden: Unauthorized store access.'], 403);
        }

        $dentitionType = $validated['dentition_type'] ?? 'adult';
        $surfaces = $validated['surfaces'] ?? null;
        $surfaceStr = $validated['surface'] ?? (is_array($surfaces) ? implode(',', $surfaces) : null);

        $entry = DentalChart::updateOrCreate(
            [
                'store_id' => $validated['store_id'],
                'patient_id' => $validated['patient_id'],
                'dentition_type' => $dentitionType,
                'tooth_number' => (int) $validated['tooth_number'],
            ],
            [
                'tooth_code' => $validated['tooth_code'] ?? (string) $validated['tooth_number'],
                'fdi_number' => $validated['fdi_number'] ?? null,
                'tooth_name' => $validated['tooth_name'] ?? null,
                'condition_status' => $validated['condition_status'],
                'surface' => $surfaceStr,
                'surfaces' => $surfaces,
                'diagnosis' => $validated['diagnosis'] ?? null,
                'icd_code' => $validated['icd_code'] ?? null,
                'treatment_plan' => $validated['treatment_plan'] ?? null,
                'cdt_code' => $validated['cdt_code'] ?? null,
                'notes' => $validated['notes'] ?? null,
                'radiograph_notes' => $validated['radiograph_notes'] ?? null,
                'updated_by' => $request->user()?->id ? (string) $request->user()->id : null,
            ]
        );

        // Preserve historical charting/procedure snapshot per tooth
        DentalToothHistory::create([
            'id' => (string) Str::uuid(),
            'store_id' => $validated['store_id'],
            'patient_id' => $validated['patient_id'],
            'dentition_type' => $dentitionType,
            'tooth_number' => (int) $validated['tooth_number'],
            'tooth_code' => $validated['tooth_code'] ?? (string) $validated['tooth_number'],
            'fdi_number' => $validated['fdi_number'] ?? null,
            'condition_status' => $validated['condition_status'],
            'surface' => $surfaceStr,
            'diagnosis' => $validated['diagnosis'] ?? null,
            'icd_code' => $validated['icd_code'] ?? null,
            'treatment_plan' => $validated['treatment_plan'] ?? null,
            'cdt_code' => $validated['cdt_code'] ?? null,
            'radiograph_notes' => $validated['radiograph_notes'] ?? null,
            'clinical_notes' => $validated['notes'] ?? null,
            'recorded_by' => $request->user()?->id ? (string) $request->user()->id : null,
            'recorded_by_name' => $request->user()?->full_name ?? $request->user()?->name ?? null,
        ]);

        return response()->json($entry);
    }

    /**
     * Fetch chronological Tooth Treatment History & Radiograph notes scoped by store_id + patient_id.
     */
    public function toothHistory(Request $request)
    {
        $storeId = (string) ($request->query('store_id') ?? '');
        $patientId = (string) ($request->query('patient_id') ?? '');
        if (!$storeId || !$patientId) {
            return response()->json(['error' => 'store_id and patient_id are required'], 400);
        }
        if (!StoreAccessHelper::canUserAccessStore($request->user(), $storeId)) {
            return response()->json(['error' => 'Forbidden: Unauthorized store access.'], 403);
        }

        $query = DentalToothHistory::where('store_id', $storeId)
            ->where('patient_id', $patientId)
            ->orderByDesc('created_at');

        if ($request->filled('tooth_number')) {
            $query->where('tooth_number', (int) $request->query('tooth_number'));
        }
        if ($request->filled('dentition_type')) {
            $query->where('dentition_type', (string) $request->query('dentition_type'));
        }

        return response()->json($query->get());
    }

    /**
     * Store-scoped Dental Analytics & Reports summary.
     */
    public function reportsSummary(Request $request)
    {
        $storeId = (string) ($request->query('store_id') ?? '');
        if (!$storeId) {
            return response()->json(['error' => 'store_id is required'], 400);
        }
        if (!StoreAccessHelper::canUserAccessStore($request->user(), $storeId)) {
            return response()->json(['error' => 'Forbidden: Unauthorized store access.'], 403);
        }

        $treatments = Treatment::where('store_id', $storeId)->orderByDesc('created_at')->get();
        $dentalItems = DentalItem::where('store_id', $storeId)->where('is_active', true)->orderBy('name')->get();
        $labOrders = DentalLabOrder::where('store_id', $storeId)->orderByDesc('created_at')->get();

        $procedureBreakdown = [];
        $doctorBreakdown = [];
        $patientBalances = [];
        $suppliesUsage = [];

        foreach ($treatments as $t) {
            $procKey = $t->procedure_name ?: 'Clinical Procedure';
            if (!isset($procedureBreakdown[$procKey])) {
                $procedureBreakdown[$procKey] = ['procedure' => $procKey, 'category' => $t->category ?: 'General', 'count' => 0, 'revenue' => 0.0, 'collected' => 0.0];
            }
            $procedureBreakdown[$procKey]['count']++;
            $procedureBreakdown[$procKey]['revenue'] += (float) $t->total_amount;
            $procedureBreakdown[$procKey]['collected'] += (float) $t->paid_amount;

            $docKey = $t->doctor_name ?: 'Unassigned Doctor';
            if (!isset($doctorBreakdown[$docKey])) {
                $doctorBreakdown[$docKey] = ['doctor' => $docKey, 'treatments' => 0, 'production' => 0.0, 'collected' => 0.0, 'outstanding' => 0.0];
            }
            $doctorBreakdown[$docKey]['treatments']++;
            $doctorBreakdown[$docKey]['production'] += (float) $t->total_amount;
            $doctorBreakdown[$docKey]['collected'] += (float) $t->paid_amount;
            $doctorBreakdown[$docKey]['outstanding'] += (float) $t->balance_amount;

            if ((float) $t->balance_amount > 0.005) {
                $pKey = (string) ($t->patient_id ?: $t->patient_name);
                if (!isset($patientBalances[$pKey])) {
                    $patientBalances[$pKey] = ['patient_id' => $t->patient_id, 'patient_name' => $t->patient_name, 'invoices' => 0, 'total_billed' => 0.0, 'paid' => 0.0, 'balance' => 0.0];
                }
                $patientBalances[$pKey]['invoices']++;
                $patientBalances[$pKey]['total_billed'] += (float) $t->total_amount;
                $patientBalances[$pKey]['paid'] += (float) $t->paid_amount;
                $patientBalances[$pKey]['balance'] += (float) $t->balance_amount;
            }

            if (is_array($t->items_detail)) {
                foreach ($t->items_detail as $line) {
                    if (($line['type'] ?? 'service') === 'product') {
                        $iName = $line['name'] ?? 'Supply Item';
                        if (!isset($suppliesUsage[$iName])) {
                            $suppliesUsage[$iName] = ['name' => $iName, 'qty_used' => 0.0, 'revenue' => 0.0];
                        }
                        $suppliesUsage[$iName]['qty_used'] += (float) ($line['quantity'] ?? 1);
                        $suppliesUsage[$iName]['revenue'] += (float) ($line['total'] ?? 0);
                    }
                }
            }
        }

        return response()->json([
            'procedure_breakdown' => array_values($procedureBreakdown),
            'doctor_production' => array_values($doctorBreakdown),
            'patient_balances' => array_values($patientBalances),
            'supplies_usage' => array_values($suppliesUsage),
            'dental_items' => $dentalItems->values(),
            'low_stock_items' => $dentalItems->filter(fn ($i) => (float) $i->stock_quantity <= (float) $i->reorder_level)->values(),
            'lab_orders_count' => $labOrders->count(),
            'pending_lab_orders' => $labOrders->whereIn('status', ['pending', 'sent', 'in_lab'])->count(),
        ]);
    }
}

