<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\PlatformPaymentAccount;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Super Admin management of platform-level receiving Payment Accounts
 * used when recording/settling license & subscription payments.
 */
class AdminPlatformPaymentAccountController extends Controller
{
    public function index(): JsonResponse
    {
        $accounts = PlatformPaymentAccount::orderByDesc('is_active')
            ->orderBy('account_name')
            ->get();

        $totalsByAccount = collect();
        if (Schema::hasTable('platform_payments') && Schema::hasColumn('platform_payments', 'platform_payment_account_id')) {
            $totalsByAccount = DB::table('platform_payments')
                ->whereNotNull('platform_payment_account_id')
                ->where('status', 'completed')
                ->selectRaw('platform_payment_account_id, COUNT(*) as payments_count, COALESCE(SUM(amount), 0) as total_received')
                ->groupBy('platform_payment_account_id')
                ->get()
                ->keyBy('platform_payment_account_id');
        }

        $enriched = $accounts->map(function (PlatformPaymentAccount $acc) use ($totalsByAccount) {
            $stat = $totalsByAccount->get($acc->id);
            return [
                'id' => $acc->id,
                'account_name' => $acc->account_name,
                'account_type' => $acc->account_type,
                'provider_name' => $acc->provider_name,
                'account_number' => $acc->account_number,
                'currency' => $acc->currency ?: '$',
                'is_active' => (bool) $acc->is_active,
                'notes' => $acc->notes,
                'payments_count' => (int) ($stat->payments_count ?? 0),
                'total_received' => round((float) ($stat->total_received ?? 0), 2),
                'created_at' => (string) $acc->created_at,
                'updated_at' => (string) $acc->updated_at,
            ];
        });

        return response()->json([
            'accounts' => $enriched,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'account_name' => 'required|string|max:120',
            'account_type' => 'required|string|in:mobile_money,merchant,bank,cash,card,other',
            'provider_name' => 'nullable|string|max:120',
            'account_number' => 'nullable|string|max:120',
            'currency' => 'nullable|string|max:10',
            'is_active' => 'nullable|boolean',
            'notes' => 'nullable|string|max:1000',
        ]);

        $account = PlatformPaymentAccount::create([
            'account_name' => trim($validated['account_name']),
            'account_type' => $validated['account_type'],
            'provider_name' => trim((string) ($validated['provider_name'] ?? '')) ?: null,
            'account_number' => trim((string) ($validated['account_number'] ?? '')) ?: null,
            'currency' => '$',
            'is_active' => array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : true,
            'notes' => trim((string) ($validated['notes'] ?? '')) ?: null,
            'created_by' => $request->user()?->id,
        ]);

        AuditLog::create([
            'admin_user_id' => $request->user()?->id,
            'action' => 'platform_payment_account_created',
            'entity_type' => 'platform_payment_account',
            'entity_id' => $account->id,
            'details' => [
                'account_name' => $account->account_name,
                'account_type' => $account->account_type,
                'provider_name' => $account->provider_name,
                'account_number' => $account->account_number,
            ],
        ]);

        return response()->json(['account' => $account], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $account = PlatformPaymentAccount::findOrFail($id);

        $validated = $request->validate([
            'account_name' => 'sometimes|required|string|max:120',
            'account_type' => 'sometimes|required|string|in:mobile_money,merchant,bank,cash,card,other',
            'provider_name' => 'nullable|string|max:120',
            'account_number' => 'nullable|string|max:120',
            'is_active' => 'nullable|boolean',
            'notes' => 'nullable|string|max:1000',
        ]);

        $updates = [];
        if (array_key_exists('account_name', $validated)) {
            $updates['account_name'] = trim($validated['account_name']);
        }
        if (array_key_exists('account_type', $validated)) {
            $updates['account_type'] = $validated['account_type'];
        }
        if (array_key_exists('provider_name', $validated)) {
            $updates['provider_name'] = trim((string) ($validated['provider_name'] ?? '')) ?: null;
        }
        if (array_key_exists('account_number', $validated)) {
            $updates['account_number'] = trim((string) ($validated['account_number'] ?? '')) ?: null;
        }
        if (array_key_exists('is_active', $validated)) {
            $updates['is_active'] = (bool) $validated['is_active'];
        }
        if (array_key_exists('notes', $validated)) {
            $updates['notes'] = trim((string) ($validated['notes'] ?? '')) ?: null;
        }

        $account->update($updates);

        AuditLog::create([
            'admin_user_id' => $request->user()?->id,
            'action' => 'platform_payment_account_updated',
            'entity_type' => 'platform_payment_account',
            'entity_id' => $account->id,
            'details' => $updates,
        ]);

        return response()->json(['account' => $account->fresh()]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $account = PlatformPaymentAccount::findOrFail($id);

        $inUse = false;
        if (Schema::hasTable('platform_payments') && Schema::hasColumn('platform_payments', 'platform_payment_account_id')) {
            $inUse = DB::table('platform_payments')
                ->where('platform_payment_account_id', $account->id)
                ->exists();
        }
        if (!$inUse && Schema::hasTable('license_extension_logs') && Schema::hasColumn('license_extension_logs', 'platform_payment_account_id')) {
            $inUse = DB::table('license_extension_logs')
                ->where('platform_payment_account_id', $account->id)
                ->exists();
        }

        if ($inUse) {
            $account->update(['is_active' => false]);
            AuditLog::create([
                'admin_user_id' => $request->user()?->id,
                'action' => 'platform_payment_account_deactivated',
                'entity_type' => 'platform_payment_account',
                'entity_id' => $account->id,
                'details' => ['reason' => 'referenced_by_payments'],
            ]);
            return response()->json([
                'deactivated' => true,
                'account' => $account->fresh(),
                'message' => 'Account has recorded payments and was deactivated instead of deleted.',
            ]);
        }

        $name = $account->account_name;
        $account->delete();

        AuditLog::create([
            'admin_user_id' => $request->user()?->id,
            'action' => 'platform_payment_account_deleted',
            'entity_type' => 'platform_payment_account',
            'entity_id' => $id,
            'details' => ['account_name' => $name],
        ]);

        return response()->json(['deleted' => true]);
    }
}
