<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class DentalToothHistory extends Model
{
    use HasUuids;

    protected $table = 'dental_tooth_histories';
    protected $guarded = [];

    protected $casts = [
        'tooth_number' => 'integer',
    ];
}

