<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class PharmacySaleItem extends Model
{
    use HasUuids;

    protected $table = 'pharmacy_sale_items';
    protected $guarded = [];

    protected $casts = [
        'expiry_date' => 'date',
        'quantity' => 'float',
        'multiplier_to_base' => 'float',
        'base_quantity_deducted' => 'float',
        'unit_price' => 'float',
        'total_price' => 'float',
    ];

    public function sale()
    {
        return $this->belongsTo(PharmacySale::class, 'pharmacy_sale_id');
    }

    public function medicine()
    {
        return $this->belongsTo(PharmacyMedicine::class, 'medicine_id');
    }

    public function batch()
    {
        return $this->belongsTo(PharmacyBatch::class, 'batch_id');
    }
}

