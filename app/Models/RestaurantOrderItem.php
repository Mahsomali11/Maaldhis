<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class RestaurantOrderItem extends Model
{
    use HasUuids;

    protected $table = 'restaurant_order_items';
    protected $guarded = [];
    protected $casts = [
        'quantity' => 'float',
        'unit_price' => 'float',
        'unit_cost' => 'float',
        'line_total' => 'float',
        'seat_number' => 'integer',
        'is_paid' => 'boolean',
        'modifiers' => 'array',
    ];
}

