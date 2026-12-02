<?php

namespace App\Support;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Support\Str;

class StoreAuditHelper
{
    /**
     * Record a store-scoped administrative or security audit event.
     */
    public static function record(
        ?string $storeId,
        ?User $actor,
        string $action,
        string $entityType,
        ?string $entityId = null,
        array $details = [],
        ?string $ipAddress = null
    ): void {
        if (!$actor) {
            return;
        }

        try {
            AuditLog::create([
                'id' => (string) Str::uuid(),
                'action' => $action,
                'admin_user_id' => $actor->id,
                'actor_name' => $actor->full_name ?: ($actor->name ?? $actor->email),
                'store_id' => $storeId,
                'entity_type' => $entityType,
                'entity_id' => $entityId,
                'details' => $details,
                'ip_address' => $ipAddress,
            ]);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('StoreAuditHelper failed: ' . $e->getMessage());
        }
    }
}

