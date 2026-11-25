<?php

namespace App\Http\Controllers;

use App\Models\PharmacyBatch;
use App\Models\PharmacySale;
use App\Models\PharmacySaleItem;
use App\Models\Prescription;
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

        $sale = DB::transaction(function () use ($validated, $storeId, $invoiceNumber, $resolvedAccountId, $user) {
            $netAmount = (float) $validated['net_amount'];
            $paidAmount = (float) $validated['paid_amount'];
            $balanceAmount = isset($validated['balance_amount'])
                ? (float) $validated['balance_amount']
                : max(0, $netAmount - $paidAmount);

            $paymentStatus = $validated['payment_status']
                ?? ($balanceAmount <= 0 ? 'paid' : ($paidAmount > 0 ? 'partial' : 'unpaid'));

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
                        $batch = PharmacyBatch::find($item['batch_id']);
                        if ($batch) {
                            $deduct = (float) ($item['base_quantity_deducted'] ?? 0);
                            $batch->current_stock_base = max(0, (float) $batch->current_stock_base - $deduct);
                            $batch->save();
                        }
                    }
                }
            }

            if (!empty($validated['prescription_id'])) {
                Prescription::where('id', $validated['prescription_id'])->update([
                    'status' => 'dispensed',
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
}

