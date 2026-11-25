<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class BiometricDeviceUserSync extends Model
{
    use HasUuids;

    protected $table = 'biometric_device_user_syncs';
    protected $guarded = [];

    protected $casts = [
        'attempts' => 'integer',
        'last_attempted_at' => 'datetime',
        'synced_at' => 'datetime',
    ];

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }

    public function device()
    {
        return $this->belongsTo(BiometricDevice::class, 'biometric_device_id');
    }

    public function employee()
    {
        return $this->belongsTo(Employee::class, 'employee_id');
    }
}

