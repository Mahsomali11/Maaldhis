<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class PharmacyUnit extends Model
{
    use HasUuids;

    protected $table = 'pharmacy_units';
    protected $guarded = [];

    protected $casts = [
        'is_base_unit' => 'boolean',
        'multiplier_to_base' => 'float',
        'price' => 'float',
        'cost_price' => 'float',
        'is_default_selling' => 'boolean',
    ];

    public function store()
    {
        return $this->belongsTo(Store::class);
    }

    public function medicine()
    {
        return $this->belongsTo(PharmacyMedicine::class, 'medicine_id');
    }
}

