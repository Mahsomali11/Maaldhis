<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class RestaurantOrderPayment extends Model
{
    use HasUuids;

    protected $table = 'restaurant_order_payments';
    protected $guarded = [];

    protected $casts = [
        'amount' => 'float',
        'item_ids' => 'array',
        'paid_at' => 'datetime',
    ];
}

