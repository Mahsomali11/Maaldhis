<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class Store extends Model
{
    use HasUuids;
    protected $guarded = [];

    protected $casts = [
        'features_enabled' => 'array',
        'is_active' => 'boolean',
        'has_pharmacy_module' => 'boolean',
        'public_menu_enabled' => 'boolean',
    ];

    protected static function booted()
    {
        static::creating(function ($store) {
            $candidate = trim((string) ($store->store_code ?? ''));
            if ($candidate === '' || static::where('store_code', $candidate)->exists()) {
                $store->store_code = static::generateUniqueStoreCode();
            } else {
                $store->store_code = $candidate;
            }
        });

        static::created(function ($store) {
            app(\App\Services\AccountingService::class)->seedChartOfAccountsForStore($store);
            if (($store->business_type ?? '') === 'hrm') {
                $att = app(\App\Services\AttendanceService::class);
                $att->ensureDefaultShift((string) $store->id);
                $att->ensureDefaultDepartment((string) $store->id);
            }
        });

        static::updating(function ($store) {
            // Preserve existing store_code if an update attempts to clear it
            if ($store->isDirty('store_code') && trim((string) ($store->store_code ?? '')) === '') {
                $originalCode = trim((string) ($store->getOriginal('store_code') ?? ''));
                $store->store_code = $originalCode !== '' ? $originalCode : static::generateUniqueStoreCode();
            }

            // Immutable business_type once created for regular store owners; Super Admin and console can modify
            if ($store->isDirty('business_type')) {
                $user = auth()->user();
                $isAdmin = false;
                if ($user) {
                    $ctx = \App\Support\PerformanceCache::getUserAccessContext((string) $user->id, $user->email ?? null);
                    $isAdmin = !empty($ctx['is_admin']);
                }
                if (!$isAdmin && !app()->runningInConsole()) {
                    $store->business_type = $store->getOriginal('business_type');
                }
            }
        });
    }

    /**
     * Generate a unique 5-digit system store reference code.
     */
    public static function generateUniqueStoreCode(): string
    {
        for ($attempt = 0; $attempt < 50; $attempt++) {
            $code = (string) random_int(10000, 99999);
            if (!static::where('store_code', $code)->exists()) {
                return $code;
            }
        }

        // Deterministic fallback scan across 5-digit range if random retries collide repeatedly
        $existing = static::whereNotNull('store_code')
            ->where('store_code', '!=', '')
            ->pluck('store_code')
            ->flip()
            ->all();

        for ($n = 10000; $n <= 99999; $n++) {
            $code = (string) $n;
            if (!isset($existing[$code])) {
                return $code;
            }
        }

        return (string) random_int(100000, 999999);
    }

    public function profiles() { return $this->belongsTo(User::class, 'owner_user_id'); }
}
