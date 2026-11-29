<?php

namespace App\Http\Controllers;

use App\Models\PharmacyBatch;
use App\Models\PharmacyMedicine;
use App\Models\PharmacySale;
use App\Models\PharmacySaleItem;
use App\Models\Prescription;
use App\Models\PrescriptionItem;
use App\Services\PharmacySaleService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PharmacyPosController extends Controller
{
    /**
     * Complete a pharmacy dispensing checkout with atomic FEFO stock deduction
     * and automatic payment account ledger sync.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'prescription_id' => 'nullable|string',
            'patient_id' => 'nullable|string',
            'patient_name' => 'nullable|string',
            'invoice_number' => 'nullable|string',
            'total_amount' => 'required|numeric|min:0',
            'discount_amount' => 'nullable|numeric|min:0',
            'net_amount' => 'required|numeric|min:0',
            'paid_amount' => 'required|numeric|min:0',
            'balance_amount' => 'nullable|numeric|min:0',
            'payment_status' => 'nullable|string',
            'payment_method' => 'nullable|string',
            'payment_account_id' => 'nullable|string',
            'dispensed_by' => 'nullable|string',
            'notes' => 'nullable|string',
            'items' => 'nullable|array',
        ]);

        $user = $request->user();
        $storeId = $validated['store_id'];
        $invoiceNumber = !empty($validated['invoice_number'])
            ? $validated['invoice_number']
            : ('DISP-' . date('Y') . '-' . random_int(1000, 9999));

        $resolvedAccountId = PharmacySaleService::resolvePaymentAccountId(
            $storeId,
            $validated['payment_account_id'] ?? null,
            $validated['payment_method'] ?? 'cash'
        );

        try {
            $sale = DB::transaction(function () use ($validated, $storeId, $invoiceNumber, $resolvedAccountId, $user) {
                $netAmount = (float) $validated['net_amount'];
                $paidAmount = (float) $validated['paid_amount'];
                $balanceAmount = isset($validated['balance_amount'])
                    ? (float) $validated['balance_amount']
                    : max(0, $netAmount - $paidAmount);

                $paymentStatus = $validated['payment_status']
                    ?? ($balanceAmount <= 0 ? 'paid' : ($paidAmount > 0 ? 'partial' : 'unpaid'));

                // Validate batches BEFORE creating sale so expired/quarantined/insufficient batches are blocked atomically
                if (!empty($validated['items'])) {
                    foreach ($validated['items'] as $item) {
                        if (!empty($item['batch_id'])) {
                            $batch = PharmacyBatch::where('id', $item['batch_id'])->lockForUpdate()->first();
                            if (!$batch) {
                                throw new \InvalidArgumentException("Batch not found for {$item['medicine_name']}.");
                            }
                            $isExpiredDate = !empty($batch->expiry_date)
                                && \Carbon\Carbon::parse($batch->expiry_date)->startOfDay()->lte(now()->startOfDay());
                            if ($batch->status === 'expired' || $isExpiredDate) {
                                if ($batch->status !== 'expired') {
                                    $batch->status = 'expired';
                                    $batch->save();
                                }
                                throw new \InvalidArgumentException(
                                    "Expired item blocked: {$item['medicine_name']} (Batch {$batch->batch_number}, expired {$batch->expiry_date}) cannot be sold."
                                );
                            }
                            if ($batch->status === 'quarantined') {
                                throw new \InvalidArgumentException(
                                    "Quarantined batch blocked: {$item['medicine_name']} (Batch {$batch->batch_number}) cannot be sold."
                                );
                            }
                            $deduct = (float) ($item['base_quantity_deducted'] ?? 0);
                            if ((float) $batch->current_stock_base < $deduct) {
                                throw new \InvalidArgumentException(
                                    "Insufficient stock for {$item['medicine_name']} in Batch {$batch->batch_number}."
                                );
                            }
                        }
                    }
                }

                $sale = PharmacySale::create([
                    'id' => (string) Str::uuid(),
                    'store_id' => $storeId,
                    'prescription_id' => $validated['prescription_id'] ?? null,
                    'patient_id' => $validated['patient_id'] ?? null,
                    'patient_name' => $validated['patient_name'] ?? 'Walk-in Patient',
                    'invoice_number' => $invoiceNumber,
                    'total_amount' => (float) $validated['total_amount'],
                    'discount_amount' => (float) ($validated['discount_amount'] ?? 0),
                    'net_amount' => $netAmount,
                    'paid_amount' => $paidAmount,
                    'balance_amount' => $balanceAmount,
                    'payment_status' => $paymentStatus,
                    'payment_method' => $validated['payment_method'] ?? 'cash',
                    'payment_account_id' => $resolvedAccountId,
                    'dispensed_by' => $validated['dispensed_by'] ?? ($user?->full_name ?? $user?->name ?? 'Pharmacist'),
                    'notes' => $validated['notes'] ?? null,
                ]);

                if (!empty($validated['items'])) {
                    foreach ($validated['items'] as $item) {
                        PharmacySaleItem::create([
                            'id' => (string) Str::uuid(),
                            'pharmacy_sale_id' => $sale->id,
                            'medicine_id' => $item['medicine_id'],
                            'batch_id' => $item['batch_id'] ?? null,
                            'medicine_name' => $item['medicine_name'],
                            'generic_name' => $item['generic_name'] ?? null,
                            'batch_number' => $item['batch_number'] ?? null,
                            'expiry_date' => $item['expiry_date'] ?? null,
                            'unit_name' => $item['unit_name'] ?? 'Unit',
                            'quantity' => (float) ($item['quantity'] ?? 1),
                            'multiplier_to_base' => (float) ($item['multiplier_to_base'] ?? 1),
                            'base_quantity_deducted' => (float) ($item['base_quantity_deducted'] ?? 1),
                            'unit_price' => (float) ($item['unit_price'] ?? 0),
                            'total_price' => (float) ($item['total_price'] ?? 0),
                        ]);

                        if (!empty($item['batch_id'])) {
                            $batch = PharmacyBatch::where('id', $item['batch_id'])->lockForUpdate()->first();
                            if ($batch) {
                                $deduct = (float) ($item['base_quantity_deducted'] ?? 0);
                                $newStock = max(0, (float) $batch->current_stock_base - $deduct);
                                $batch->current_stock_base = $newStock;
                                if ($newStock <= 0) {
                                    $batch->status = 'depleted';
                                }
                                $batch->save();
                            }
                        }

                        // Controlled / High-Alert audit log
                        $med = PharmacyMedicine::find($item['medicine_id']);
                        if ($med && ($med->is_controlled || $med->is_high_alert)) {
                            DB::table('pharmacy_controlled_logs')->insert([
                                'id' => (string) Str::uuid(),
                                'store_id' => $storeId,
                                'medicine_id' => $med->id,
                                'batch_id' => $item['batch_id'] ?? null,
                                'pharmacy_sale_id' => $sale->id,
                                'prescription_id' => $validated['prescription_id'] ?? null,
                                'medicine_name' => $item['medicine_name'],
                                'batch_number' => $item['batch_number'] ?? null,
                                'event_type' => 'dispense',
                                'quantity_base' => (float) ($item['base_quantity_deducted'] ?? 1),
                                'unit_name' => $item['unit_name'] ?? 'Unit',
                                'unit_quantity' => (float) ($item['quantity'] ?? 1),
                                'patient_name' => $sale->patient_name,
                                'prescriber_name' => !empty($validated['prescription_id'])
                                    ? (Prescription::where('id', $validated['prescription_id'])->value('doctor_name') ?: null)
                                    : null,
                                'staff_name' => $sale->dispensed_by,
                                'notes' => "Dispensed on {$sale->invoice_number}",
                                'created_at' => now(),
                                'updated_at' => now(),
                            ]);
                        }
                    }
                }

                if (!empty($validated['prescription_id'])) {
                    $rxId = $validated['prescription_id'];
                    $rxItems = PrescriptionItem::where('prescription_id', $rxId)->lockForUpdate()->get();

                    if ($rxItems->isNotEmpty() && !empty($validated['items'])) {
                        foreach ($validated['items'] as $item) {
                            $dispQty = (float) ($item['quantity'] ?? 0);
                            if ($dispQty <= 0) {
                                continue;
                            }
                            $rxItem = null;
                            if (!empty($item['prescription_item_id'])) {
                                $rxItem = $rxItems->firstWhere('id', $item['prescription_item_id']);
                            }
                            if (!$rxItem && !empty($item['medicine_id'])) {
                                $rxItem = $rxItems->first(function ($pi) use ($item) {
                                    return $pi->medicine_id === $item['medicine_id']
                                        && ((float) ($pi->dispensed_quantity ?? 0) + 0.0001) < (float) $pi->quantity;
                                }) ?: $rxItems->firstWhere('medicine_id', $item['medicine_id']);
                            }
                            if ($rxItem) {
                                $newDispensed = round((float) ($rxItem->dispensed_quantity ?? 0) + $dispQty, 3);
                                $rxItem->dispensed_quantity = $newDispensed;
                                $rxItem->is_dispensed = ($newDispensed + 0.0001) >= (float) $rxItem->quantity;
                                $rxItem->save();
                            }
                        }
                    }

                    $allDispensed = $rxItems->isNotEmpty() && $rxItems->every(function ($pi) {
                        return ((float) ($pi->dispensed_quantity ?? 0) + 0.0001) >= (float) $pi->quantity;
                    });
                    $anyDispensed = $rxItems->contains(function ($pi) {
                        return (float) ($pi->dispensed_quantity ?? 0) > 0;
                    });

                    $nextStatus = $allDispensed ? 'dispensed' : ($anyDispensed ? 'partially_dispensed' : 'pending');

                    Prescription::where('id', $rxId)->update([
                        'status' => $nextStatus,
                        'dispensed_at' => now(),
                        'dispensed_by' => $sale->dispensed_by,
                    ]);
                }

                PharmacySaleService::syncSaleToPaymentLedger($sale, $user?->id);
                $accounting = app(\App\Services\AccountingService::class);
                $accounting->postPharmacySaleJournal($sale, $user?->id ? (string) $user->id : null);
                $accounting->postPharmacySaleCogsJournal((string) $sale->id, $user?->id ? (string) $user->id : null);

                return $sale->fresh(['items']);
            });

            return response()->json($sale, 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage(), 'message' => $e->getMessage()], 422);
        }
    }

    /**
     * Unified sales report metrics for a pharmacy store.
     */
    public function salesReport(Request $request)
    {
        $storeId = $request->query('store_id') ?? $request->input('store_id');
        if (!$storeId) {
            return response()->json(['error' => 'store_id is required'], 400);
        }

        $sales = PharmacySale::with('items')
            ->where('store_id', $storeId)
            ->orderByDesc('created_at')
            ->get();

        return response()->json([
            'store_id' => $storeId,
            'count' => $sales->count(),
            'total_revenue' => $sales->sum(fn ($s) => (float) $s->net_amount),
            'total_paid' => $sales->sum(fn ($s) => (float) $s->paid_amount),
            'sales' => $sales,
        ]);
    }

    /**
     * Top-selling drugs, batch margin breakdown, and slow-moving / near-expiry insight.
     */
    public function analytics(Request $request)
    {
        $storeId = (string) ($request->query('store_id') ?? $request->input('store_id') ?? '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }

        $saleItems = DB::table('pharmacy_sale_items')
            ->join('pharmacy_sales', 'pharmacy_sales.id', '=', 'pharmacy_sale_items.pharmacy_sale_id')
            ->where('pharmacy_sales.store_id', $storeId)
            ->select(
                'pharmacy_sale_items.*',
                'pharmacy_sales.created_at as sold_at'
            )
            ->get();

        $batches = DB::table('pharmacy_batches')
            ->where('store_id', $storeId)
            ->get()
            ->keyBy('id');

        $medicines = DB::table('pharmacy_medicines')
            ->where('store_id', $storeId)
            ->get()
            ->keyBy('id');

        // Top-selling medicines + margin
        $byMed = [];
        $byBatch = [];
        $soldLast30ByBatch = [];
        $cutoff30 = now()->subDays(30)->timestamp;

        foreach ($saleItems as $it) {
            $medId = (string) $it->medicine_id;
            $batchId = (string) ($it->batch_id ?? '');
            $qty = (float) ($it->quantity ?? 0);
            $baseQty = (float) ($it->base_quantity_deducted ?? $qty);
            $rev = (float) ($it->total_price ?? 0);
            $batch = $batchId !== '' ? $batches->get($batchId) : null;
            $costPerBase = $batch ? (float) ($batch->cost_per_base_unit ?? 0) : 0.0;
            $cost = round($baseQty * $costPerBase, 2);

            if (!isset($byMed[$medId])) {
                $med = $medicines->get($medId);
                $byMed[$medId] = [
                    'medicine_id' => $medId,
                    'medicine_name' => $med->brand_name ?? $it->medicine_name,
                    'generic_name' => $med->generic_name ?? $it->generic_name ?? '',
                    'units_sold' => 0.0,
                    'base_units_sold' => 0.0,
                    'revenue' => 0.0,
                    'cost' => 0.0,
                    'profit' => 0.0,
                    'margin_pct' => 0.0,
                ];
            }
            $byMed[$medId]['units_sold'] += $qty;
            $byMed[$medId]['base_units_sold'] += $baseQty;
            $byMed[$medId]['revenue'] += $rev;
            $byMed[$medId]['cost'] += $cost;

            if ($batchId !== '' && $batch) {
                if (!isset($byBatch[$batchId])) {
                    $med = $medicines->get($medId);
                    $byBatch[$batchId] = [
                        'batch_id' => $batchId,
                        'batch_number' => $batch->batch_number,
                        'medicine_name' => $med->brand_name ?? $it->medicine_name,
                        'expiry_date' => $batch->expiry_date,
                        'current_stock_base' => (float) $batch->current_stock_base,
                        'base_units_sold' => 0.0,
                        'revenue' => 0.0,
                        'cost' => 0.0,
                        'profit' => 0.0,
                        'margin_pct' => 0.0,
                    ];
                }
                $byBatch[$batchId]['base_units_sold'] += $baseQty;
                $byBatch[$batchId]['revenue'] += $rev;
                $byBatch[$batchId]['cost'] += $cost;

                if (strtotime((string) $it->sold_at) >= $cutoff30) {
                    $soldLast30ByBatch[$batchId] = ($soldLast30ByBatch[$batchId] ?? 0.0) + $baseQty;
                }
            }
        }

        $topSelling = array_values(array_map(function ($row) {
            $row['revenue'] = round($row['revenue'], 2);
            $row['cost'] = round($row['cost'], 2);
            $row['profit'] = round($row['revenue'] - $row['cost'], 2);
            $row['margin_pct'] = $row['revenue'] > 0 ? round(($row['profit'] / $row['revenue']) * 100, 1) : 0.0;
            return $row;
        }, $byMed));
        usort($topSelling, fn ($a, $b) => $b['revenue'] <=> $a['revenue']);

        $batchMargins = array_values(array_map(function ($row) {
            $row['revenue'] = round($row['revenue'], 2);
            $row['cost'] = round($row['cost'], 2);
            $row['profit'] = round($row['revenue'] - $row['cost'], 2);
            $row['margin_pct'] = $row['revenue'] > 0 ? round(($row['profit'] / $row['revenue']) * 100, 1) : 0.0;
            return $row;
        }, $byBatch));
        usort($batchMargins, fn ($a, $b) => $b['profit'] <=> $a['profit']);

        // Slow-moving & near-expiry risk
        $slowMoving = [];
        $today = \Carbon\Carbon::today();
        foreach ($batches as $batch) {
            if ($batch->status !== 'active' || (float) $batch->current_stock_base <= 0) {
                continue;
            }
            $daysToExpiry = $batch->expiry_date
                ? $today->diffInDays(\Carbon\Carbon::parse($batch->expiry_date)->startOfDay(), false)
                : 999;
            if ($daysToExpiry <= 0) {
                continue;
            }
            $sold30 = (float) ($soldLast30ByBatch[$batch->id] ?? 0.0);
            if ($daysToExpiry <= 90 || $sold30 <= 0) {
                $med = $medicines->get($batch->medicine_id);
                $slowMoving[] = [
                    'batch_id' => $batch->id,
                    'medicine_id' => $batch->medicine_id,
                    'medicine_name' => $med->brand_name ?? 'Medicine',
                    'batch_number' => $batch->batch_number,
                    'expiry_date' => $batch->expiry_date,
                    'days_to_expiry' => $daysToExpiry,
                    'current_stock_base' => (float) $batch->current_stock_base,
                    'sold_last_30_days' => $sold30,
                    'stock_value_cost' => round((float) $batch->current_stock_base * (float) ($batch->cost_per_base_unit ?? 0), 2),
                    'risk_level' => $daysToExpiry <= 45 ? 'critical' : ($daysToExpiry <= 90 ? 'near_expiry' : 'slow_moving'),
                ];
            }
        }
        usort($slowMoving, fn ($a, $b) => $a['days_to_expiry'] <=> $b['days_to_expiry']);

        return response()->json([
            'store_id' => $storeId,
            'top_selling' => array_slice($topSelling, 0, 15),
            'batch_margins' => array_slice($batchMargins, 0, 20),
            'slow_moving' => array_slice($slowMoving, 0, 20),
        ]);
    }

    /**
     * Send or queue a Pharmacy SMS reminder (pickup ready or refill due).
     */
    public function sendSmsReminder(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|string',
            'phone' => 'required|string|min:5|max:40',
            'message' => 'required|string|min:3|max:500',
            'reminder_type' => 'nullable|in:pickup,refill',
            'recipient_name' => 'nullable|string',
            'patient_id' => 'nullable|string',
            'prescription_id' => 'nullable|string',
        ]);

        $user = $request->user();
        $sms = app(\App\Services\PharmacySmsService::class);
        $res = $sms->sendReminder($validated + [
            'sent_by' => $user?->full_name ?? $user?->name ?? 'Pharmacist',
        ]);

        return response()->json($res, $res['success'] ? 200 : 502);
    }

    /**
     * List recent SMS reminder logs for a store.
     */
    public function smsLogs(Request $request)
    {
        $storeId = (string) $request->query('store_id', '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }

        $logs = DB::table('pharmacy_sms_logs')
            ->where('store_id', $storeId)
            ->orderBy('created_at', 'desc')
            ->limit(50)
            ->get();

        return response()->json(['logs' => $logs]);
    }
}

