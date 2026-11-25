<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class PharmacyMedicine extends Model
{
    use HasUuids;

    protected $table = 'pharmacy_medicines';
    protected $guarded = [];

    protected $casts = [
        'requires_prescription' => 'boolean',
        'reorder_level' => 'float',
        'is_active' => 'boolean',
    ];

    public function store()
    {
        return $this->belongsTo(Store::class);
    }

    public function units()
    {
        return $this->hasMany(PharmacyUnit::class, 'medicine_id')->orderBy('multiplier_to_base', 'desc');
    }

    public function batches()
    {
        return $this->hasMany(PharmacyBatch::class, 'medicine_id')->orderBy('expiry_date', 'asc');
    }
}

