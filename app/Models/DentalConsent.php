<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class DentalConsent extends Model
{
    use HasUuids;

    protected $table = 'dental_consents';
    protected $guarded = [];

    public function patient()
    {
        return $this->belongsTo(Patient::class, 'patient_id');
    }

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }
}

