<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class BiometricDevice extends Model
{
    use HasUuids;

    protected $table = 'biometric_devices';
    protected $guarded = [];

    protected $casts = [
        'port' => 'integer',
        'last_seen_at' => 'datetime',
        'last_sync_at' => 'datetime',
    ];

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }

    public function attendanceLogs()
    {
        return $this->hasMany(AttendanceLog::class, 'device_id');
    }

    public function userSyncs()
    {
        return $this->hasMany(BiometricDeviceUserSync::class, 'biometric_device_id');
    }
}

