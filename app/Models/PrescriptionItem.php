<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class PrescriptionItem extends Model
{
    use HasUuids;

    protected $table = 'prescription_items';
    protected $guarded = [];

    protected $casts = [
        'quantity' => 'float',
        'is_dispensed' => 'boolean',
    ];

    public function prescription()
    {
        return $this->belongsTo(Prescription::class, 'prescription_id');
    }

    public function medicine()
    {
        return $this->belongsTo(PharmacyMedicine::class, 'medicine_id');
    }
}

