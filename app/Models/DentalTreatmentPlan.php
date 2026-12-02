<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class DentalTreatmentPlan extends Model
{
    use HasUuids;

    protected $table = 'dental_treatment_plans';
    protected $guarded = [];

    protected $casts = [
        'stage_number' => 'integer',
        'total_stages' => 'integer',
        'estimated_cost' => 'float',
    ];
}

