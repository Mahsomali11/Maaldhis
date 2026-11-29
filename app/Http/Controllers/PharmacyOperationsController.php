<?php

namespace App\Http\Controllers;

use App\Models\PharmacyBatch;
use App\Models\PharmacyMedicine;
use App\Services\AccountingService;
use App\Support\PharmacyPermissionHelper;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PharmacyOperationsController extends Controller
{
    public function reconciliations(Request $request)
    {
        $storeId = (string) $request->query('store_id', '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }
        if ($deny = PharmacyPermissionHelper::authorize($request, $storeId, 'view the controlled drug log')) {
            return $deny;
        }

        $rows = DB::table('pharmacy_stock_reconciliations')
            ->where('store_id', $storeId)
            ->orderBy('created_at', 'desc')
            ->limit(100)
            ->get();

        return response()->json(['reconciliations' => $rows]);
    }

    public function storeReconciliation(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'batch_id' => 'required|string',
            'counted_qty_base' => 'required|numeric|min:0',
            'reason_code' => 'nullable|string|max:100',
            'notes' => 'nullable|string',
        ]);

        $user = $request->user();
        $storeId = (string) $validated['store_id'];
        if ($deny = PharmacyPermissionHelper::authorize($request, $storeId, 'post stock reconciliations')) {
            return $deny;
        }
        $staffName = $user?->full_name ?? $user?->name ?? 'Pharmacist';

        try {
            $record = DB::transaction(function () use ($validated, $storeId, $staffName, $user) {
                $batch = PharmacyBatch::where('id', $validated['batch_id'])
                    ->where('store_id', $storeId)
                    ->lockForUpdate()
                    ->first();

                if (!$batch) {
                    throw new \InvalidArgumentException('Batch not found for this store.');
                }

                $medicine = PharmacyMedicine::find($batch->medicine_id);
                $systemQty = (float) $batch->current_stock_base;
                $countedQty = round((float) $validated['counted_qty_base'], 3);
                $variance = round($countedQty - $systemQty, 3);

                if (abs($variance) > 0.0001 && empty(trim((string) ($validated['reason_code'] ?? '')))) {
                    throw new \InvalidArgumentException('A reason code is required when physical count differs from system stock.');
                }

                $unitCost = (float) ($batch->cost_per_base_unit ?? 0);
                $varianceValue = round($variance * $unitCost, 2);
                $reasonCode = trim((string) ($validated['reason_code'] ?? 'Count Verified'));

                $batch->current_stock_base = $countedQty;
                if ($countedQty <= 0 && $batch->status === 'active') {
                    $batch->status = 'depleted';
                } elseif ($countedQty > 0 && $batch->status === 'depleted') {
                    $isExp = !empty($batch->expiry_date) && Carbon::parse($batch->expiry_date)->startOfDay()->lte(now()->startOfDay());
                    if (!$isExp) {
                        $batch->status = 'active';
                    }
                }
                $batch->save();

                $reconId = (string) Str::uuid();
                $row = [
                    'id' => $reconId,
                    'store_id' => $storeId,
                    'medicine_id' => $batch->medicine_id,
                    'batch_id' => $batch->id,
                    'medicine_name' => $medicine?->brand_name ?? 'Medicine',
                    'batch_number' => $batch->batch_number,
                    'system_qty_base' => $systemQty,
                    'counted_qty_base' => $countedQty,
                    'variance_base' => $variance,
                    'unit_cost' => $unitCost,
                    'variance_value' => $varianceValue,
                    'reason_code' => $reasonCode,
                    'notes' => $validated['notes'] ?? null,
                    'reconciled_by' => $staffName,
                    'created_at' => now(),
                    'updated_at' => now(),
                ];
                DB::table('pharmacy_stock_reconciliations')->insert($row);

                if ($medicine && ($medicine->is_controlled || $medicine->is_high_alert) && abs($variance) > 0.0001) {
                    DB::table('pharmacy_controlled_logs')->insert([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'medicine_id' => $medicine->id,
                        'batch_id' => $batch->id,
                        'medicine_name' => $medicine->brand_name,
                        'batch_number' => $batch->batch_number,
                        'event_type' => 'adjustment',
                        'quantity_base' => $variance,
                        'unit_name' => 'Base Unit',
                        'unit_quantity' => $variance,
                        'staff_name' => $staffName,
                        'notes' => "Stock Reconciliation ({$reasonCode})",
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }

                if (abs($varianceValue) >= 0.005) {
                    $accounting = app(AccountingService::class);
                    $accounting->postInventoryAdjustmentJournal(
                        $storeId,
                        $reconId,
                        $varianceValue,
                        "Pharmacy stock count adjustment ({$medicine?->brand_name} / {$batch->batch_number}: {$reasonCode})",
                        $user?->id ? (string) $user->id : null
                    );
                }

                return $row;
            });

            return response()->json(['success' => true, 'reconciliation' => $record], 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage(), 'message' => $e->getMessage()], 422);
        }
    }

    public function controlledLogs(Request $request)
    {
        $storeId = (string) $request->query('store_id', '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }
        if ($deny = PharmacyPermissionHelper::authorize($request, $storeId, 'view the controlled drug log')) {
            return $deny;
        }

        $query = DB::table('pharmacy_controlled_logs')->where('store_id', $storeId);
        if ($request->filled('date')) {
            $query->whereDate('created_at', $request->query('date'));
        }
        if ($request->filled('q')) {
            $q = '%' . trim((string) $request->query('q')) . '%';
            $query->where(function ($sub) use ($q) {
                $sub->where('medicine_name', 'like', $q)
                    ->orWhere('patient_name', 'like', $q)
                    ->orWhere('prescriber_name', 'like', $q)
                    ->orWhere('staff_name', 'like', $q)
                    ->orWhere('batch_number', 'like', $q);
            });
        }

        $logs = $query->orderBy('created_at', 'desc')->limit(200)->get();
        return response()->json(['logs' => $logs]);
    }

    public function batchTransfers(Request $request)
    {
        $storeId = (string) $request->query('store_id', '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }
        if ($deny = PharmacyPermissionHelper::authorize($request, $storeId, 'view the controlled drug log')) {
            return $deny;
        }

        $transfers = DB::table('pharmacy_batch_transfers')
            ->where('store_id', $storeId)
            ->orderBy('created_at', 'desc')
            ->limit(100)
            ->get();

        return response()->json(['transfers' => $transfers]);
    }

    public function storeBatchTransfer(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'from_batch_id' => 'required|string',
            'to_location' => 'required|string|max:120',
            'quantity_base' => 'required|numeric|min:0.001',
            'unit_name' => 'nullable|string',
            'unit_quantity' => 'nullable|numeric|min:0.001',
            'notes' => 'nullable|string',
        ]);

        $user = $request->user();
        $storeId = (string) $validated['store_id'];
        $toLocation = trim((string) $validated['to_location']);
        $staffName = $user?->full_name ?? $user?->name ?? 'Pharmacist';

        try {
            $transfer = DB::transaction(function () use ($validated, $storeId, $toLocation, $staffName) {
                $fromBatch = PharmacyBatch::where('id', $validated['from_batch_id'])
                    ->where('store_id', $storeId)
                    ->lockForUpdate()
                    ->first();

                if (!$fromBatch) {
                    throw new \InvalidArgumentException('Source batch not found for this store.');
                }

                $isExpired = !empty($fromBatch->expiry_date)
                    && Carbon::parse($fromBatch->expiry_date)->startOfDay()->lte(now()->startOfDay());
                if ($fromBatch->status === 'expired' || $fromBatch->status === 'quarantined' || $isExpired) {
                    throw new \InvalidArgumentException(
                        "Transfer blocked: Batch {$fromBatch->batch_number} is expired or quarantined and cannot be transferred into active stock."
                    );
                }

                $qtyBase = round((float) $validated['quantity_base'], 3);
                if ((float) $fromBatch->current_stock_base < $qtyBase) {
                    throw new \InvalidArgumentException(
                        "Insufficient stock in Batch {$fromBatch->batch_number} ({$fromBatch->current_stock_base} base units available)."
                    );
                }

                $fromLocation = $fromBatch->location_bin ?: 'Main Dispensary';
                if (strcasecmp($fromLocation, $toLocation) === 0) {
                    throw new \InvalidArgumentException('Destination location must differ from source location.');
                }

                $fromBatch->current_stock_base = round((float) $fromBatch->current_stock_base - $qtyBase, 3);
                if ($fromBatch->current_stock_base <= 0) {
                    $fromBatch->status = 'depleted';
                }
                $fromBatch->save();

                // Find or create matching destination batch preserving expiry_date & cost_per_base_unit
                $toBatch = PharmacyBatch::where('store_id', $storeId)
                    ->where('medicine_id', $fromBatch->medicine_id)
                    ->where('batch_number', $fromBatch->batch_number)
                    ->where('location_bin', $toLocation)
                    ->lockForUpdate()
                    ->first();

                if ($toBatch) {
                    $toBatch->current_stock_base = round((float) $toBatch->current_stock_base + $qtyBase, 3);
                    if ($toBatch->status === 'depleted') {
                        $toBatch->status = 'active';
                    }
                    $toBatch->save();
                } else {
                    $toBatch = PharmacyBatch::create([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'medicine_id' => $fromBatch->medicine_id,
                        'batch_number' => $fromBatch->batch_number,
                        'expiry_date' => $fromBatch->expiry_date,
                        'current_stock_base' => $qtyBase,
                        'cost_per_base_unit' => $fromBatch->cost_per_base_unit,
                        'supplier_name' => $fromBatch->supplier_name,
                        'location_bin' => $toLocation,
                        'status' => 'active',
                    ]);
                }

                $medicine = PharmacyMedicine::find($fromBatch->medicine_id);
                $transferId = (string) Str::uuid();
                $row = [
                    'id' => $transferId,
                    'store_id' => $storeId,
                    'medicine_id' => $fromBatch->medicine_id,
                    'from_batch_id' => $fromBatch->id,
                    'to_batch_id' => $toBatch->id,
                    'from_location' => $fromLocation,
                    'to_location' => $toLocation,
                    'medicine_name' => $medicine?->brand_name ?? 'Medicine',
                    'batch_number' => $fromBatch->batch_number,
                    'quantity_base' => $qtyBase,
                    'unit_name' => $validated['unit_name'] ?? 'Base Unit',
                    'unit_quantity' => (float) ($validated['unit_quantity'] ?? $qtyBase),
                    'notes' => $validated['notes'] ?? null,
                    'transferred_by' => $staffName,
                    'created_at' => now(),
                    'updated_at' => now(),
                ];
                DB::table('pharmacy_batch_transfers')->insert($row);

                return $row;
            });

            return response()->json(['success' => true, 'transfer' => $transfer], 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage(), 'message' => $e->getMessage()], 422);
        }
    }

    public function shiftSummary(Request $request)
    {
        $storeId = (string) $request->query('store_id', '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }

        $date = (string) ($request->query('date') ?: now()->toDateString());

        $sales = DB::table('pharmacy_sales')
            ->where('store_id', $storeId)
            ->whereDate('created_at', $date)
            ->get();

        $returns = DB::table('pharmacy_returns')
            ->where('store_id', $storeId)
            ->whereDate('created_at', $date)
            ->get();

        $rxDispensed = DB::table('prescriptions')
            ->where('store_id', $storeId)
            ->whereIn('status', ['dispensed', 'partially_dispensed'])
            ->whereDate('dispensed_at', $date)
            ->count();

        $grossSales = round($sales->sum(fn ($s) => (float) ($s->total_amount ?? 0)), 2);
        $discounts = round($sales->sum(fn ($s) => (float) ($s->discount_amount ?? 0)), 2);
        $netSales = round($sales->sum(fn ($s) => (float) ($s->net_amount ?? 0)), 2);
        $cashCollected = round($sales->sum(fn ($s) => (float) ($s->paid_amount ?? 0)), 2);
        $creditIssued = round($sales->sum(fn ($s) => (float) ($s->balance_amount ?? 0)), 2);
        $returnsRefunded = round($returns->where('action_type', 'refund')->sum(fn ($r) => (float) ($r->total_refund_amount ?? 0)), 2);
        $expectedCash = round($cashCollected - $returnsRefunded, 2);

        $recentCloses = DB::table('pharmacy_shift_closes')
            ->where('store_id', $storeId)
            ->orderBy('created_at', 'desc')
            ->limit(15)
            ->get();

        return response()->json([
            'store_id' => $storeId,
            'shift_date' => $date,
            'total_receipts' => $sales->count(),
            'prescriptions_dispensed' => $rxDispensed,
            'gross_sales' => $grossSales,
            'discounts' => $discounts,
            'net_sales' => $netSales,
            'cash_collected' => $cashCollected,
            'credit_issued' => $creditIssued,
            'returns_refunded' => $returnsRefunded,
            'expected_cash' => $expectedCash,
            'recent_closes' => $recentCloses,
        ]);
    }

    public function closeShift(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'shift_date' => 'required|date',
            'counted_cash' => 'required|numeric|min:0',
            'notes' => 'nullable|string',
        ]);

        if ($deny = PharmacyPermissionHelper::authorize($request, (string) $validated['store_id'], 'close the shift')) {
            return $deny;
        }

        $summaryRes = $this->shiftSummary(new Request([
            'store_id' => $validated['store_id'],
            'date' => $validated['shift_date'],
        ]));
        $summary = json_decode($summaryRes->getContent(), true);

        $user = $request->user();
        $counted = round((float) $validated['counted_cash'], 2);
        $expected = round((float) ($summary['expected_cash'] ?? 0), 2);
        $variance = round($counted - $expected, 2);

        $closeId = (string) Str::uuid();
        $row = [
            'id' => $closeId,
            'store_id' => (string) $validated['store_id'],
            'shift_date' => $validated['shift_date'],
            'total_receipts' => (int) ($summary['total_receipts'] ?? 0),
            'gross_sales' => (float) ($summary['gross_sales'] ?? 0),
            'discounts' => (float) ($summary['discounts'] ?? 0),
            'net_sales' => (float) ($summary['net_sales'] ?? 0),
            'cash_collected' => (float) ($summary['cash_collected'] ?? 0),
            'credit_issued' => (float) ($summary['credit_issued'] ?? 0),
            'returns_refunded' => (float) ($summary['returns_refunded'] ?? 0),
            'expected_cash' => $expected,
            'counted_cash' => $counted,
            'cash_variance' => $variance,
            'notes' => $validated['notes'] ?? null,
            'closed_by' => $user?->full_name ?? $user?->name ?? 'Manager',
            'created_at' => now(),
            'updated_at' => now(),
        ];

        DB::table('pharmacy_shift_closes')->insert($row);

        return response()->json(['success' => true, 'shift_close' => $row], 201);
    }

    public function writeOffs(Request $request)
    {
        $storeId = (string) $request->query('store_id', '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }

        $rows = DB::table('pharmacy_write_offs')
            ->where('store_id', $storeId)
            ->orderBy('created_at', 'desc')
            ->limit(100)
            ->get();

        return response()->json(['write_offs' => $rows]);
    }

    public function storeWriteOff(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'batch_id' => 'required|string',
            'quantity_base' => 'required|numeric|min:0.001',
            'reason_code' => 'required|string|max:100',
            'notes' => 'nullable|string',
        ]);

        $storeId = (string) $validated['store_id'];
        if ($deny = PharmacyPermissionHelper::authorize($request, $storeId, 'write off expired or damaged stock')) {
            return $deny;
        }

        $user = $request->user();
        $staffName = $user?->full_name ?? $user?->name ?? 'Pharmacist';

        try {
            $record = DB::transaction(function () use ($validated, $storeId, $staffName, $user) {
                $batch = PharmacyBatch::where('id', $validated['batch_id'])
                    ->where('store_id', $storeId)
                    ->lockForUpdate()
                    ->first();

                if (!$batch) {
                    throw new \InvalidArgumentException('Batch not found for this store.');
                }

                $qtyBase = round((float) $validated['quantity_base'], 3);
                if ((float) $batch->current_stock_base < $qtyBase) {
                    throw new \InvalidArgumentException(
                        "Write-off quantity ({$qtyBase}) exceeds available batch stock ({$batch->current_stock_base})."
                    );
                }

                $medicine = PharmacyMedicine::find($batch->medicine_id);
                $unitCost = (float) ($batch->cost_per_base_unit ?? 0);
                $totalValue = round($qtyBase * $unitCost, 2);

                $batch->current_stock_base = round((float) $batch->current_stock_base - $qtyBase, 3);
                if ($batch->current_stock_base <= 0) {
                    $batch->status = 'depleted';
                }
                $batch->save();

                $writeOffId = (string) Str::uuid();
                $row = [
                    'id' => $writeOffId,
                    'store_id' => $storeId,
                    'medicine_id' => $batch->medicine_id,
                    'batch_id' => $batch->id,
                    'medicine_name' => $medicine?->brand_name ?? 'Medicine',
                    'batch_number' => $batch->batch_number,
                    'expiry_date' => $batch->expiry_date,
                    'quantity_base' => $qtyBase,
                    'unit_cost' => $unitCost,
                    'total_value' => $totalValue,
                    'reason_code' => trim((string) $validated['reason_code']),
                    'notes' => $validated['notes'] ?? null,
                    'written_off_by' => $staffName,
                    'created_at' => now(),
                    'updated_at' => now(),
                ];
                DB::table('pharmacy_write_offs')->insert($row);

                if ($medicine && ($medicine->is_controlled || $medicine->is_high_alert)) {
                    DB::table('pharmacy_controlled_logs')->insert([
                        'id' => (string) Str::uuid(),
                        'store_id' => $storeId,
                        'medicine_id' => $medicine->id,
                        'batch_id' => $batch->id,
                        'medicine_name' => $medicine->brand_name,
                        'batch_number' => $batch->batch_number,
                        'event_type' => 'write_off',
                        'quantity_base' => -$qtyBase,
                        'unit_name' => 'Base Unit',
                        'unit_quantity' => -$qtyBase,
                        'staff_name' => $staffName,
                        'notes' => "Write-Off ({$validated['reason_code']})",
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }

                if ($totalValue >= 0.005) {
                    $accounting = app(AccountingService::class);
                    $accounting->postInventoryAdjustmentJournal(
                        $storeId,
                        $writeOffId,
                        -$totalValue,
                        "Pharmacy write-off ({$medicine?->brand_name} / {$batch->batch_number}: {$validated['reason_code']})",
                        $user?->id ? (string) $user->id : null
                    );
                }

                return $row;
            });

            return response()->json(['success' => true, 'write_off' => $record], 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage(), 'message' => $e->getMessage()], 422);
        }
    }
}

