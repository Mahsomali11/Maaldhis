<?php

namespace App\Http\Controllers;

use App\Models\Store;
use App\Models\StoreShiftClose;
use App\Support\StoreAccessHelper;
use App\Support\StoreAuditHelper;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class StoreShiftCloseController extends Controller
{
    public function summary(Request $request)
    {
        $storeId = (string) ($request->query('store_id') ?? '');
        if ($storeId === '') {
            return response()->json(['error' => 'store_id is required'], 400);
        }
        if (!StoreAccessHelper::canUserAccessStore($request->user(), $storeId)) {
            return response()->json(['error' => 'Forbidden: Unauthorized store access.'], 403);
        }

        $date = (string) ($request->query('date') ?: now()->toDateString());
        $data = $this->computeSummary($storeId, $date);

        $data['recent_closes'] = StoreShiftClose::where('store_id', $storeId)
            ->orderByDesc('created_at')
            ->limit(20)
            ->get();

        return response()->json($data);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'store_id' => 'required|uuid|exists:stores,id',
            'shift_date' => 'required|date',
            'counted_cash' => 'required|numeric|min:0',
            'notes' => 'nullable|string|max:1000',
        ]);

        $storeId = (string) $validated['store_id'];
        $user = $request->user();
        if (!StoreAccessHelper::canUserAccessStore($user, $storeId)) {
            return response()->json(['error' => 'Forbidden: Unauthorized store access.'], 403);
        }

        $summary = $this->computeSummary($storeId, (string) $validated['shift_date']);
        $countedCash = round((float) $validated['counted_cash'], 2);
        $expectedCash = (float) $summary['expected_cash'];
        $variance = round($countedCash - $expectedCash, 2);

        $close = StoreShiftClose::create([
            'id' => (string) Str::uuid(),
            'store_id' => $storeId,
            'business_type' => $summary['business_type'],
            'shift_date' => $validated['shift_date'],
            'total_transactions' => $summary['total_transactions'],
            'gross_sales' => $summary['gross_sales'],
            'discounts' => $summary['discounts'],
            'net_sales' => $summary['net_sales'],
            'cash_collected' => $summary['cash_collected'],
            'mobile_card_collected' => $summary['mobile_card_collected'],
            'credit_sales' => $summary['credit_sales'],
            'expenses_total' => $summary['expenses_total'],
            'refunds_total' => $summary['refunds_total'],
            'expected_cash' => $expectedCash,
            'counted_cash' => $countedCash,
            'variance' => $variance,
            'notes' => $validated['notes'] ?? null,
            'closed_by' => $user?->id ? (string) $user->id : null,
            'closed_by_name' => $user?->full_name ?: ($user?->name ?? $user?->email ?? 'Staff'),
        ]);

        StoreAuditHelper::record(
            $storeId,
            $user,
            'shift_closed',
            'store_shift_close',
            (string) $close->id,
            [
                'shift_date' => $validated['shift_date'],
                'expected_cash' => $expectedCash,
                'counted_cash' => $countedCash,
                'variance' => $variance,
            ],
            $request->ip()
        );

        return response()->json($close, 201);
    }

    protected function computeSummary(string $storeId, string $date): array
    {
        $store = Store::find($storeId);
        $bType = $store?->business_type ?? 'standard_retail';
        $isDental = in_array($bType, ['dental_clinic', 'dental'], true);

        $totalTransactions = 0;
        $grossSales = 0.0;
        $discounts = 0.0;
        $netSales = 0.0;
        $creditSales = 0.0;
        $refundsTotal = 0.0;

        if ($isDental && Schema::hasTable('treatments')) {
            $treatments = DB::table('treatments')
                ->where('store_id', $storeId)
                ->whereDate(DB::raw('COALESCE(performed_at, created_at)'), $date)
                ->get();
            $totalTransactions = $treatments->count();
            $grossSales = round($treatments->sum(fn ($t) => (float) ($t->cost ?? $t->total_amount ?? 0)), 2);
            $discounts = round($treatments->sum(fn ($t) => (float) ($t->discount ?? 0)), 2);
            $netSales = round($treatments->sum(fn ($t) => (float) ($t->total_amount ?? 0)), 2);
            $creditSales = round($treatments->sum(fn ($t) => (float) ($t->balance_amount ?? 0)), 2);
        } elseif (Schema::hasTable('sales')) {
            $sales = DB::table('sales')
                ->where('store_id', $storeId)
                ->whereDate(DB::raw('COALESCE(sold_at, created_at)'), $date)
                ->get();
            $totalTransactions = $sales->count();
            $discounts = round($sales->sum(fn ($s) => (float) ($s->discount ?? 0)), 2);
            $netSales = round($sales->sum(fn ($s) => (float) ($s->total ?? 0)), 2);
            $grossSales = round($netSales + $discounts, 2);
            $creditSales = round($sales->sum(function ($s) {
                $total = (float) ($s->total ?? 0);
                $paid = (float) ($s->paid_amount ?? $total);
                return max(0.0, $total - $paid);
            }), 2);

            if (Schema::hasTable('returns')) {
                $refundsTotal = round((float) DB::table('returns')
                    ->where('store_id', $storeId)
                    ->whereDate('created_at', $date)
                    ->sum('refund_amount'), 2);
            }
        }

        $cashCollected = 0.0;
        $mobileCardCollected = 0.0;
        if (Schema::hasTable('payments')) {
            $payments = DB::table('payments')
                ->where('store_id', $storeId)
                ->where('direction', 'in')
                ->whereDate('created_at', $date)
                ->get();
            foreach ($payments as $p) {
                $method = strtolower((string) ($p->method ?? 'cash'));
                $amt = (float) ($p->amount ?? 0);
                if ($method === 'cash') {
                    $cashCollected += $amt;
                } else {
                    $mobileCardCollected += $amt;
                }
            }
        }

        $expensesTotal = Schema::hasTable('expenses')
            ? round((float) DB::table('expenses')->where('store_id', $storeId)->whereDate('created_at', $date)->sum('amount'), 2)
            : 0.0;

        $cashCollected = round($cashCollected, 2);
        $mobileCardCollected = round($mobileCardCollected, 2);
        $expectedCash = round($cashCollected - $refundsTotal - $expensesTotal, 2);

        return [
            'store_id' => $storeId,
            'business_type' => $bType,
            'shift_date' => $date,
            'total_transactions' => $totalTransactions,
            'gross_sales' => $grossSales,
            'discounts' => $discounts,
            'net_sales' => $netSales,
            'cash_collected' => $cashCollected,
            'mobile_card_collected' => $mobileCardCollected,
            'credit_sales' => $creditSales,
            'expenses_total' => $expensesTotal,
            'refunds_total' => $refundsTotal,
            'expected_cash' => $expectedCash,
        ];
    }
}

