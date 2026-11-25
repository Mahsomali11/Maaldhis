<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class PharmacyBatch extends Model
{
    use HasUuids;

    protected $table = 'pharmacy_batches';
    protected $guarded = [];

    protected $casts = [
        'expiry_date' => 'date',
        'manufacturing_date' => 'date',
        'initial_quantity_base' => 'float',
        'current_stock_base' => 'float',
        'cost_per_base_unit' => 'float',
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

