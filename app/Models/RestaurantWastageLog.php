<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class RestaurantWastageLog extends Model
{
    use HasUuids;

    protected $table = 'restaurant_wastage_logs';
    protected $guarded = [];
    protected $casts = [
        'quantity' => 'float',
        'unit_cost' => 'float',
        'total_loss' => 'float',
        'logged_at' => 'datetime',
    ];
}

