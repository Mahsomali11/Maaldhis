<?php

namespace App\Http\Controllers;

use App\Models\Expense;
use App\Models\Payment;
use App\Models\PaymentAccount;
use App\Services\PharmacySaleService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;

class ExpenseController extends Controller
{
    /**
     * Check if the authenticated user has Admin or Owner permissions.
     */
    private function isUserAdminOrOwner(Request $request, Expense $expense): bool
    {
        $user = $request->user() ?? auth()->user();
        if (!$user) {
            return false;
        }

        $access = \App\Support\PerformanceCache::getUserAccessContext($user->id, $user->email);

        if ($access['is_admin'] || $access['is_owner']) {
            return true;
        }

        // Staff account check: check if the staff account has an 'admin' or 'owner' role in this store
        return DB::table('staff_accounts')
            ->where('store_id', $expense->store_id)
            ->where('user_id', $user->id)
            ->where('is_active', true)
            ->whereIn('role', ['admin', 'owner'])
            ->exists();
    }

    /**
     * Process an expense refund / reversal.
     */
    public function refundExpense(Request $request, $id = null)
    {
        $expenseId = $id ?? $request->input('expenseId') ?? $request->input('id');
        if (!$expenseId) {
            return response()->json(['error' => 'Expense ID is required.'], 422);
        }

        $request->validate([
            'reason' => 'required|string|max:500',
            'refundAmount' => 'nullable|numeric|min:0.01',
            'paymentAccountId' => 'nullable|string',
        ]);

        $userId = $request->user()?->id ?? auth()->id();
        $expense = Expense::withoutGlobalScope(\App\Models\Scopes\StaffActivityScope::class)->findOrFail($expenseId);

        // RBAC check: only Store Owners and Admins can refund / reverse expenses
        if (!$this->isUserAdminOrOwner($request, $expense)) {
            return response()->json([
                'success' => false,
                'error' => 'Forbidden: Only Store Owners and Admins are permitted to refund or reverse expenses.',
            ], 403);
        }

        if ($expense->status === 'reversed') {
            return response()->json([
                'message' => 'Expense has already been reversed / refunded.',
                'expense' => $expense->load(['user', 'refunder', 'paymentAccount'])
            ], 200);
        }

        $refundAmount = $request->filled('refundAmount')
            ? round((float) $request->refundAmount, 2)
            : (float) $expense->amount;

        if ($refundAmount > ((float) $expense->amount + 0.005)) {
            return response()->json([
                'error' => 'Refund amount cannot exceed the original expense amount.',
            ], 422);
        }

        try {
            DB::beginTransaction();

            // Preserve original payment_account_id on expenses so original outflow stays tied to its source account;
            // record the refund inflow in payments against the chosen refund account (supports partial & cross-account refunds).
            $refundAccountId = $request->filled('paymentAccountId')
                ? (string) $request->paymentAccountId
                : ($expense->payment_account_id ? (string) $expense->payment_account_id : null);

            $expense->update([
                'status' => 'reversed',
                'refund_reason' => $request->reason,
                'refund_amount' => $refundAmount,
                'refunded_at' => now(),
                'refunded_by' => $userId,
            ]);

            $refundRef = 'EXPREV-' . $expense->id;
            $alreadyRecorded = Payment::withoutGlobalScopes()
                ->where('store_id', $expense->store_id)
                ->where('payment_type', 'expense_refund')
                ->where('reference', $refundRef)
                ->exists();

            if (!$alreadyRecorded && $refundAmount > 0) {
                $refundAccount = $refundAccountId ? PaymentAccount::find($refundAccountId) : null;
                $resolvedMethod = $refundAccount
                    ? PharmacySaleService::normalizePaymentMethod($refundAccount->account_type ?: $refundAccount->account_name)
                    : PharmacySaleService::normalizePaymentMethod($expense->payment_method);

                Payment::create([
                    'store_id' => $expense->store_id,
                    'payment_type' => 'expense_refund',
                    'direction' => 'in',
                    'method' => $resolvedMethod,
                    'payment_account_id' => $refundAccountId,
                    'amount' => $refundAmount,
                    'reference' => $refundRef,
                    'created_by' => $userId ?: $expense->created_by,
                ]);
            }

            app(\App\Services\AccountingService::class)->postExpenseReversalJournal(
                $expense,
                $refundAmount,
                $refundAccountId,
                (string) $request->reason,
                $userId ? (string) $userId : null
            );

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Expense successfully reversed and refunded.',
                'expense' => $expense->fresh(['user', 'refunder', 'paymentAccount']),
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'error' => 'Failed to reverse expense: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Edit an active expense (e.g. within active day/shift).
     */
    public function update(Request $request, $id)
    {
        $expense = Expense::withoutGlobalScope(\App\Models\Scopes\StaffActivityScope::class)->findOrFail($id);

        // RBAC check: only Store Owners and Admins can edit expenses
        if (!$this->isUserAdminOrOwner($request, $expense)) {
            return response()->json([
                'success' => false,
                'error' => 'Forbidden: Only Store Owners and Admins are permitted to edit expenses.',
            ], 403);
        }

        if ($expense->status === 'reversed') {
            return response()->json(['error' => 'Reversed expenses cannot be edited.'], 422);
        }

        $validated = $request->validate([
            'expense_type' => 'sometimes|string|max:255',
            'amount' => 'sometimes|numeric|min:0.01',
            'note' => 'nullable|string|max:500',
            'payment_method' => 'sometimes|string',
            'payment_account_id' => 'nullable|string',
        ]);

        $expense->update($validated);

        return response()->json([
            'success' => true,
            'expense' => $expense->fresh(['user', 'refunder', 'paymentAccount']),
        ]);
    }

    /**
     * Delete an active expense if permitted.
     */
    public function destroy(Request $request, $id)
    {
        $expense = Expense::withoutGlobalScope(\App\Models\Scopes\StaffActivityScope::class)->findOrFail($id);

        // RBAC check: only Store Owners and Admins can delete expenses
        if (!$this->isUserAdminOrOwner($request, $expense)) {
            return response()->json([
                'success' => false,
                'error' => 'Forbidden: Only Store Owners and Admins are permitted to delete expenses.',
            ], 403);
        }

        $originalEntry = \App\Models\JournalEntry::where('store_id', $expense->store_id)
            ->where('reference_type', 'expense')
            ->where('reference_id', $expense->id)
            ->where('event_key', 'expense_posted')
            ->where('status', 'posted')
            ->first();
        if ($originalEntry) {
            app(\App\Services\AccountingService::class)->reverseEntry(
                (string) $originalEntry->id,
                ($request->user()?->id ?? auth()->id()) ? (string) ($request->user()?->id ?? auth()->id()) : null,
                "Expense deleted ({$expense->expense_type})"
            );
        }

        $expense->delete();

        return response()->json([
            'success' => true,
            'message' => 'Expense deleted successfully.',
        ]);
    }
}
