<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\License;
use App\Models\LicenseExtension;
use App\Models\LicenseExtensionLog;
use App\Models\Plan;
use App\Models\PlatformPayment;
use App\Models\Store;
use App\Models\User;
use App\Support\PerformanceCache;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Coordinates license extensions, plan upgrades, and unified chronological audit history.
 */
class LicenseAuditService
{
    public const BILLING_STATUSES = ['paid', 'credit', 'warning_extend'];

    public const PAYMENT_REF_PREFIX = 'LICEXT-';

    /**
     * Manually extend a license (active or expired) with a mandatory billing classification.
     */
    public function extendLicense(License $license, array $payload, User $admin): array
    {
        $billingStatus = strtolower(trim((string) ($payload['billing_status'] ?? '')));
        if (!in_array($billingStatus, self::BILLING_STATUSES, true)) {
            throw new InvalidArgumentException('Billing status is required and must be paid, credit, or warning_extend.');
        }

        $oldExpiryRaw = $license->getRawOriginal('expiry_date') ?? $license->expiry_date;
        $oldExpiryStr = $oldExpiryRaw ? Carbon::parse($oldExpiryRaw)->format('Y-m-d') : now()->format('Y-m-d');
        $newExpiryCarbon = Carbon::parse((string) $payload['new_expiry_date'])->startOfDay();
        $today = now()->startOfDay();

        // Guard expired licenses so an extension always lands cleanly on or after today
        if ($newExpiryCarbon->lt($today)) {
            throw new InvalidArgumentException('New expiry date cannot be in the past.');
        }

        $newExpiryStr = $newExpiryCarbon->format('Y-m-d');
        $amount = array_key_exists('amount', $payload) && $payload['amount'] !== '' && $payload['amount'] !== null
            ? round((float) $payload['amount'], 2)
            : null;
        $notes = trim((string) ($payload['notes'] ?? '')) ?: null;
        $durationLabel = trim((string) ($payload['duration_label'] ?? '')) ?: null;

        return DB::transaction(function () use (
            $license,
            $admin,
            $billingStatus,
            $oldExpiryStr,
            $newExpiryStr,
            $amount,
            $notes,
            $durationLabel
        ) {
            $license->update([
                'expiry_date' => $newExpiryStr,
                'status' => 'active',
            ]);

            DB::table('subscriptions')
                ->where('owner_user_id', $license->owner_user_id)
                ->update([
                    'end_date' => $newExpiryStr,
                    'status' => 'active',
                ]);

            $primaryStoreId = $this->resolvePrimaryStoreId($license);

            $log = LicenseExtensionLog::create([
                'license_id' => $license->id,
                'owner_user_id' => $license->owner_user_id,
                'store_id' => $primaryStoreId,
                'admin_id' => $admin->id,
                'action' => 'extension_applied',
                'event_type' => 'extension',
                'billing_status' => $billingStatus,
                'amount' => $amount,
                'old_expiry_date' => $oldExpiryStr,
                'new_expiry_date' => $newExpiryStr,
                'duration_label' => $durationLabel,
                'notes' => $notes,
            ]);

            // Sync positive Paid manual extensions into platform_payments ledger so platform finance stays accurate
            // Reference prefix LICEXT-{logId} guarantees the license audit aggregator never double-counts this click.
            if ($billingStatus === 'paid' && $amount !== null && $amount > 0 && $primaryStoreId) {
                PlatformPayment::create([
                    'store_id' => $primaryStoreId,
                    'amount' => $amount,
                    'status' => 'completed',
                    'payment_method' => 'manual_admin_extend',
                    'reference_number' => self::PAYMENT_REF_PREFIX . $log->id,
                ]);
            }

            PerformanceCache::forgetStoreLicenseContext(null);

            $fresh = $license->fresh(['plans:id,name']);
            return [
                'license' => $fresh,
                'log' => $log,
                'history' => $this->getLicenseHistory($fresh),
            ];
        });
    }

    /**
     * Upgrade or change a license plan and record structured upgrade & audit entries.
     */
    public function changePlan(License $license, Plan $newPlan, array $payload, User $admin): array
    {
        $oldPlan = $license->plan_id ? Plan::find($license->plan_id) : null;
        $oldPlanName = $oldPlan?->name ?? 'Unknown';
        $oldExpiryRaw = $license->getRawOriginal('expiry_date') ?? $license->expiry_date;
        $oldExpiryStr = $oldExpiryRaw ? Carbon::parse($oldExpiryRaw)->format('Y-m-d') : null;
        $newExpiryStr = Carbon::parse((string) $payload['new_expiry_date'])->format('Y-m-d');

        $billingStatus = null;
        if (!empty($payload['billing_status'])) {
            $candidateStatus = strtolower(trim((string) $payload['billing_status']));
            if (!in_array($candidateStatus, self::BILLING_STATUSES, true)) {
                throw new InvalidArgumentException('Invalid billing status.');
            }
            $billingStatus = $candidateStatus;
        }

        $amount = array_key_exists('amount', $payload) && $payload['amount'] !== '' && $payload['amount'] !== null
            ? round((float) $payload['amount'], 2)
            : null;
        $notes = trim((string) ($payload['notes'] ?? '')) ?: null;

        return DB::transaction(function () use (
            $license,
            $newPlan,
            $oldPlan,
            $oldPlanName,
            $oldExpiryStr,
            $newExpiryStr,
            $billingStatus,
            $amount,
            $notes,
            $admin
        ) {
            $license->update([
                'plan_id' => $newPlan->id,
                'max_users' => $newPlan->max_users,
                'max_devices' => $newPlan->max_devices,
                'features_enabled' => $newPlan->features ?: [],
                'expiry_date' => $newExpiryStr,
                'status' => 'active',
            ]);

            DB::table('subscriptions')
                ->where('owner_user_id', $license->owner_user_id)
                ->update([
                    'plan_id' => $newPlan->id,
                    'end_date' => $newExpiryStr,
                    'status' => 'active',
                ]);

            $primaryStoreId = $this->resolvePrimaryStoreId($license);

            $log = LicenseExtensionLog::create([
                'license_id' => $license->id,
                'owner_user_id' => $license->owner_user_id,
                'store_id' => $primaryStoreId,
                'admin_id' => $admin->id,
                'action' => 'license_plan_changed',
                'event_type' => 'upgrade',
                'billing_status' => $billingStatus,
                'amount' => $amount,
                'old_plan_id' => $oldPlan?->id,
                'new_plan_id' => $newPlan->id,
                'old_plan_name' => $oldPlanName,
                'new_plan_name' => $newPlan->name,
                'old_expiry_date' => $oldExpiryStr,
                'new_expiry_date' => $newExpiryStr,
                'notes' => $notes,
            ]);

            AuditLog::create([
                'admin_user_id' => $admin->id,
                'action' => 'license_plan_changed',
                'entity_type' => 'license',
                'entity_id' => $license->id,
                'details' => [
                    'old_plan_id' => $oldPlan?->id,
                    'old_plan_name' => $oldPlanName,
                    'new_plan_id' => $newPlan->id,
                    'new_plan_name' => $newPlan->name,
                    'owner_user_id' => $license->owner_user_id,
                    'old_expiry' => $oldExpiryStr,
                    'new_expiry' => $newExpiryStr,
                    'billing_status' => $billingStatus,
                    'amount' => $amount,
                    'notes' => $notes,
                    'log_id' => $log->id,
                ],
            ]);

            if ($billingStatus === 'paid' && $amount !== null && $amount > 0 && $primaryStoreId) {
                PlatformPayment::create([
                    'store_id' => $primaryStoreId,
                    'amount' => $amount,
                    'status' => 'completed',
                    'payment_method' => 'manual_plan_upgrade',
                    'reference_number' => self::PAYMENT_REF_PREFIX . $log->id,
                ]);
            }

            PerformanceCache::forgetStoreLicenseContext(null);

            $fresh = $license->fresh(['plans:id,name']);
            return [
                'license' => $fresh,
                'log' => $log,
                'history' => $this->getLicenseHistory($fresh),
            ];
        });
    }

    /**
     * Build summary counters for a collection of licenses using batched queries.
     */
    public function getAuditSummariesForLicenses(Collection|array $licenses): array
    {
        $licenseCollection = $licenses instanceof Collection ? $licenses : collect($licenses);
        if ($licenseCollection->isEmpty()) {
            return [];
        }

        $bundles = $this->buildNormalizedEventsByLicense($licenseCollection);
        $summaries = [];
        foreach ($licenseCollection as $lic) {
            $summaries[$lic->id] = $bundles[$lic->id]['summary'];
        }

        return $summaries;
    }

    /**
     * Return full summary metrics and chronological events list for a single license.
     */
    public function getLicenseHistory(License $license): array
    {
        $bundles = $this->buildNormalizedEventsByLicense(collect([$license]));
        return $bundles[$license->id] ?? [
            'summary' => $this->emptySummary(),
            'events' => [],
        ];
    }

    protected function resolvePrimaryStoreId(License $license): ?string
    {
        if (!empty($license->store_id)) {
            $exists = Store::where('id', $license->store_id)->exists();
            if ($exists) {
                return (string) $license->store_id;
            }
        }

        if (!empty($license->owner_user_id)) {
            $storeId = Store::where('owner_user_id', $license->owner_user_id)->value('id');
            if ($storeId) {
                return (string) $storeId;
            }
        }

        return null;
    }

    protected function emptySummary(): array
    {
        return [
            'payments_count' => 0,
            'extensions_count' => 0,
            'upgrades_count' => 0,
            'paid_extensions_count' => 0,
            'credit_extensions_count' => 0,
            'warning_extensions_count' => 0,
            'total_paid_amount' => 0.0,
            'last_billing_status' => null,
            'last_event_at' => null,
        ];
    }

    /**
     * Shared canonical builder used by both bulk summary and single-license drawer.
     */
    protected function buildNormalizedEventsByLicense(Collection $licenses): array
    {
        $licenseIds = $licenses->pluck('id')->filter()->values()->all();
        $ownerIds = $licenses->pluck('owner_user_id')->filter()->unique()->values()->all();

        $storesByOwner = [];
        $storesById = [];
        if (!empty($ownerIds) || $licenses->pluck('store_id')->filter()->isNotEmpty()) {
            $storeRows = Store::select('id', 'owner_user_id', 'store_name')
                ->whereIn('owner_user_id', $ownerIds)
                ->orWhereIn('id', $licenses->pluck('store_id')->filter()->values()->all())
                ->get();
            foreach ($storeRows as $st) {
                $storesById[$st->id] = $st->store_name;
                $storesByOwner[$st->owner_user_id][] = $st->id;
            }
        }
        $allStoreIds = array_keys($storesById);

        $extLogs = LicenseExtensionLog::whereIn('license_id', $licenseIds)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();

        $legacyExtensions = LicenseExtension::whereIn('license_id', $licenseIds)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();

        $auditLogs = AuditLog::where('entity_type', 'license')
            ->whereIn('entity_id', $licenseIds)
            ->where('action', 'license_plan_changed')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();

        $platformPayments = !empty($allStoreIds)
            ? PlatformPayment::whereIn('store_id', $allStoreIds)
                ->orderByDesc('created_at')
                ->orderByDesc('id')
                ->get()
            : collect();

        $plansById = Plan::pluck('name', 'id')->all();

        $adminIds = collect()
            ->merge($extLogs->pluck('admin_id'))
            ->merge($legacyExtensions->pluck('admin_id'))
            ->merge($auditLogs->pluck('admin_user_id'))
            ->filter()
            ->unique()
            ->values()
            ->all();

        $usersById = !empty($adminIds)
            ? User::whereIn('id', $adminIds)->select('id', 'name', 'full_name', 'email')->get()->keyBy('id')
            : collect();

        $result = [];

        foreach ($licenses as $lic) {
            $licId = (string) $lic->id;
            $ownerStoreIds = $storesByOwner[$lic->owner_user_id] ?? [];
            if (!empty($lic->store_id) && !in_array($lic->store_id, $ownerStoreIds, true)) {
                $ownerStoreIds[] = $lic->store_id;
            }

            $events = [];
            $summary = $this->emptySummary();

            // 1. Canonical logs from license_extension_logs
            $licLogs = $extLogs->where('license_id', $licId);
            $recordedAuditLogIds = [];
            $recordedExtTimestamps = [];

            foreach ($licLogs as $log) {
                $adminUser = $log->admin_id ? $usersById->get($log->admin_id) : null;
                $adminLabel = $adminUser ? ($adminUser->full_name ?: $adminUser->name ?: $adminUser->email) : 'System Admin';
                $createdIso = $log->created_at ? Carbon::parse($log->created_at)->toIso8601String() : now()->toIso8601String();
                $eventType = strtolower((string) ($log->event_type ?: ($log->action === 'license_plan_changed' ? 'upgrade' : 'extension')));
                $billingStatus = $log->billing_status ? strtolower((string) $log->billing_status) : null;
                $amountVal = $log->amount !== null ? (float) $log->amount : null;

                if ($eventType === 'upgrade') {
                    $summary['upgrades_count']++;
                    if ($billingStatus === 'paid') {
                        $summary['payments_count']++;
                        if ($amountVal) {
                            $summary['total_paid_amount'] += $amountVal;
                        }
                    }
                    $events[] = [
                        'id' => 'log-' . $log->id,
                        'source' => 'license_extension_logs',
                        'event_type' => 'upgrade',
                        'action' => $log->action,
                        'title' => 'Plan Upgraded / Changed',
                        'billing_status' => $billingStatus,
                        'amount' => $amountVal,
                        'old_plan_name' => $log->old_plan_name ?: ($log->old_plan_id ? ($plansById[$log->old_plan_id] ?? 'Previous Plan') : null),
                        'new_plan_name' => $log->new_plan_name ?: ($log->new_plan_id ? ($plansById[$log->new_plan_id] ?? 'New Plan') : null),
                        'old_expiry_date' => $this->formatDateValue($log->getRawOriginal('old_expiry_date') ?? $log->old_expiry_date),
                        'new_expiry_date' => $this->formatDateValue($log->getRawOriginal('new_expiry_date') ?? $log->new_expiry_date),
                        'duration_label' => $log->duration_label,
                        'notes' => $log->notes,
                        'store_name' => $log->store_id ? ($storesById[$log->store_id] ?? null) : null,
                        'actor_name' => $adminLabel,
                        'status' => 'completed',
                        'created_at' => $createdIso,
                    ];
                } else {
                    // Extension event
                    $summary['extensions_count']++;
                    if ($billingStatus === 'paid') {
                        $summary['paid_extensions_count']++;
                        $summary['payments_count']++;
                        if ($amountVal) {
                            $summary['total_paid_amount'] += $amountVal;
                        }
                    } elseif ($billingStatus === 'credit') {
                        $summary['credit_extensions_count']++;
                    } elseif ($billingStatus === 'warning_extend') {
                        $summary['warning_extensions_count']++;
                    }

                    $recordedExtTimestamps[] = $log->id;

                    $events[] = [
                        'id' => 'log-' . $log->id,
                        'source' => 'license_extension_logs',
                        'event_type' => 'extension',
                        'action' => $log->action,
                        'title' => 'Manual License Extension',
                        'billing_status' => $billingStatus ?: 'paid',
                        'amount' => $amountVal,
                        'old_plan_name' => null,
                        'new_plan_name' => null,
                        'old_expiry_date' => $this->formatDateValue($log->getRawOriginal('old_expiry_date') ?? $log->old_expiry_date),
                        'new_expiry_date' => $this->formatDateValue($log->getRawOriginal('new_expiry_date') ?? $log->new_expiry_date),
                        'duration_label' => $log->duration_label,
                        'notes' => $log->notes,
                        'store_name' => $log->store_id ? ($storesById[$log->store_id] ?? null) : null,
                        'actor_name' => $adminLabel,
                        'status' => 'completed',
                        'created_at' => $createdIso,
                    ];
                }
            }

            // 2. Legacy license_extensions rows not already recorded in license_extension_logs
            $licLegacyExt = $legacyExtensions->where('license_id', $licId);
            foreach ($licLegacyExt as $ext) {
                $extNewExp = $this->formatDateValue($ext->new_expiry_date);
                $extTs = $ext->created_at ? Carbon::parse($ext->created_at)->getTimestamp() : 0;
                $alreadyCaptured = $licLogs->contains(function ($l) use ($extNewExp, $extTs) {
                    $lExp = $this->formatDateValue($l->getRawOriginal('new_expiry_date') ?? $l->new_expiry_date);
                    $lTs = $l->created_at ? Carbon::parse($l->created_at)->getTimestamp() : 0;
                    return $l->event_type === 'extension' && $lExp === $extNewExp && abs($lTs - $extTs) <= 5;
                });
                if ($alreadyCaptured) {
                    continue;
                }

                $billingStatus = strtolower((string) ($ext->billing_status ?: 'paid'));
                $amountVal = $ext->amount !== null ? (float) $ext->amount : null;
                $adminUser = $ext->admin_id ? $usersById->get($ext->admin_id) : null;
                $adminLabel = $adminUser ? ($adminUser->full_name ?: $adminUser->name ?: $adminUser->email) : 'System Admin';

                $summary['extensions_count']++;
                if ($billingStatus === 'paid') {
                    $summary['paid_extensions_count']++;
                    $summary['payments_count']++;
                    if ($amountVal) {
                        $summary['total_paid_amount'] += $amountVal;
                    }
                } elseif ($billingStatus === 'credit') {
                    $summary['credit_extensions_count']++;
                } elseif ($billingStatus === 'warning_extend') {
                    $summary['warning_extensions_count']++;
                }

                $events[] = [
                    'id' => 'ext-' . $ext->id,
                    'source' => 'license_extensions',
                    'event_type' => 'extension',
                    'action' => 'extension_applied',
                    'title' => 'Manual License Extension',
                    'billing_status' => $billingStatus,
                    'amount' => $amountVal,
                    'old_plan_name' => null,
                    'new_plan_name' => null,
                    'old_expiry_date' => $this->formatDateValue($ext->old_expiry_date),
                    'new_expiry_date' => $extNewExp,
                    'duration_label' => null,
                    'notes' => $ext->notes,
                    'store_name' => $ext->store_id ? ($storesById[$ext->store_id] ?? null) : null,
                    'actor_name' => $adminLabel,
                    'status' => strtolower((string) ($ext->status ?: 'active')),
                    'created_at' => $ext->created_at ? Carbon::parse($ext->created_at)->toIso8601String() : now()->toIso8601String(),
                ];
            }

            // 3. Historical audit_logs plan changes that do not have a paired license_extension_logs entry
            $licAudits = $auditLogs->where('entity_id', $licId);
            foreach ($licAudits as $audit) {
                $details = is_string($audit->details) ? (json_decode($audit->details, true) ?: []) : (is_array($audit->details) ? $audit->details : []);
                if (!empty($details['log_id']) && $licLogs->contains('id', $details['log_id'])) {
                    continue;
                }
                if (in_array($audit->id, $recordedAuditLogIds, true)) {
                    continue;
                }

                $auditTs = $audit->created_at ? Carbon::parse($audit->created_at)->getTimestamp() : 0;
                $alreadyCaptured = $licLogs->contains(function ($l) use ($details, $auditTs) {
                    $lTs = $l->created_at ? Carbon::parse($l->created_at)->getTimestamp() : 0;
                    return $l->event_type === 'upgrade'
                        && ($l->new_plan_id === ($details['new_plan_id'] ?? null))
                        && abs($lTs - $auditTs) <= 5;
                });
                if ($alreadyCaptured) {
                    continue;
                }

                $summary['upgrades_count']++;
                $adminUser = $audit->admin_user_id ? $usersById->get($audit->admin_user_id) : null;
                $adminLabel = $adminUser ? ($adminUser->full_name ?: $adminUser->name ?: $adminUser->email) : 'System Admin';

                $oldPlanId = $details['old_plan_id'] ?? null;
                $newPlanId = $details['new_plan_id'] ?? null;
                $events[] = [
                    'id' => 'audit-' . $audit->id,
                    'source' => 'audit_logs',
                    'event_type' => 'upgrade',
                    'action' => $audit->action,
                    'title' => 'Plan Upgraded / Changed',
                    'billing_status' => $details['billing_status'] ?? null,
                    'amount' => isset($details['amount']) ? (float) $details['amount'] : null,
                    'old_plan_name' => $details['old_plan_name'] ?? ($oldPlanId ? ($plansById[$oldPlanId] ?? 'Previous Plan') : null),
                    'new_plan_name' => $details['new_plan_name'] ?? ($newPlanId ? ($plansById[$newPlanId] ?? 'New Plan') : null),
                    'old_expiry_date' => $this->formatDateValue($details['old_expiry'] ?? null),
                    'new_expiry_date' => $this->formatDateValue($details['new_expiry'] ?? null),
                    'duration_label' => null,
                    'notes' => $details['notes'] ?? null,
                    'store_name' => null,
                    'actor_name' => $adminLabel,
                    'status' => 'completed',
                    'created_at' => $audit->created_at ? Carbon::parse($audit->created_at)->toIso8601String() : now()->toIso8601String(),
                ];
            }

            // 4. Platform payments linked to the owner's stores (excluding mirrored LICEXT- log rows)
            $licPayments = !empty($ownerStoreIds)
                ? $platformPayments->whereIn('store_id', $ownerStoreIds)
                : collect();

            foreach ($licPayments as $pay) {
                $ref = (string) ($pay->reference_number ?? '');
                if (str_starts_with($ref, self::PAYMENT_REF_PREFIX)) {
                    $mirroredLogId = substr($ref, strlen(self::PAYMENT_REF_PREFIX));
                    if (in_array($mirroredLogId, $recordedExtTimestamps, true) || $licLogs->contains('id', $mirroredLogId)) {
                        // Already represented by the corresponding Paid extension/upgrade event
                        continue;
                    }
                }

                $payStatus = strtolower((string) ($pay->status ?: 'pending'));
                $amountVal = (float) ($pay->amount ?? 0);
                if ($payStatus === 'completed') {
                    $summary['payments_count']++;
                    $summary['total_paid_amount'] += $amountVal;
                }

                $events[] = [
                    'id' => 'pay-' . $pay->id,
                    'source' => 'platform_payments',
                    'event_type' => 'payment',
                    'action' => 'platform_payment',
                    'title' => 'Platform Payment',
                    'billing_status' => $payStatus === 'completed' ? 'paid' : null,
                    'amount' => $amountVal,
                    'old_plan_name' => null,
                    'new_plan_name' => null,
                    'old_expiry_date' => null,
                    'new_expiry_date' => null,
                    'duration_label' => null,
                    'notes' => $pay->payment_method ? 'Method: ' . str_replace('_', ' ', (string) $pay->payment_method) : null,
                    'reference_number' => $ref ?: null,
                    'store_name' => $pay->store_id ? ($storesById[$pay->store_id] ?? null) : null,
                    'actor_name' => 'Store Payment',
                    'status' => $payStatus,
                    'created_at' => $pay->created_at ? Carbon::parse($pay->created_at)->toIso8601String() : now()->toIso8601String(),
                ];
            }

            // Sort descending chronologically, using UUIDv7 ordering as deterministic sub-second tiebreaker
            usort($events, function (array $a, array $b) {
                $cmp = strcmp((string) ($b['created_at'] ?? ''), (string) ($a['created_at'] ?? ''));
                if ($cmp !== 0) {
                    return $cmp;
                }
                return strcmp((string) ($b['id'] ?? ''), (string) ($a['id'] ?? ''));
            });

            $latestExtension = collect($events)->firstWhere('event_type', 'extension');
            $summary['last_billing_status'] = $latestExtension['billing_status'] ?? null;
            $summary['last_event_at'] = $events[0]['created_at'] ?? null;
            $summary['total_paid_amount'] = round((float) $summary['total_paid_amount'], 2);

            $result[$licId] = [
                'summary' => $summary,
                'events' => $events,
            ];
        }

        return $result;
    }

    protected function formatDateValue(mixed $value): ?string
    {
        if (!$value) {
            return null;
        }
        try {
            return Carbon::parse($value)->format('Y-m-d');
        } catch (\Throwable $e) {
            return is_string($value) ? substr($value, 0, 10) : null;
        }
    }
}

