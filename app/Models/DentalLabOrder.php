<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class DentalLabOrder extends Model
{
    use HasUuids;

    protected $table = 'dental_lab_orders';
    protected $guarded = [];

    protected $casts = [
        'cost' => 'float',
    ];

    public function patient()
    {
        return $this->belongsTo(Patient::class, 'patient_id');
    }

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }
}

