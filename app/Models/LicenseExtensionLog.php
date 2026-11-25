<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * Chronological audit entry for license extensions, billing statuses, payments, and plan upgrades.
 */
class LicenseExtensionLog extends Model
{
    use HasUuids;

    protected $table = 'license_extension_logs';

    protected $guarded = [];

    protected $casts = [
        'amount' => 'float',
        'old_expiry_date' => 'date:Y-m-d',
        'new_expiry_date' => 'date:Y-m-d',
    ];

    public function license()
    {
        return $this->belongsTo(License::class, 'license_id');
    }

    public function admin()
    {
        return $this->belongsTo(User::class, 'admin_id');
    }

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }
}

