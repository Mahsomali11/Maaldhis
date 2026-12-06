<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class RestaurantOrder extends Model
{
    use HasUuids;

    protected $table = 'restaurant_orders';
    protected $guarded = [];
    protected $casts = [
        'subtotal' => 'float',
        'discount' => 'float',
        'tax' => 'float',
        'total' => 'float',
        'paid_amount' => 'float',
        'split_count' => 'integer',
        'is_rush' => 'boolean',
        'prep_started_at' => 'datetime',
        'ready_at' => 'datetime',
        'ready_notified_at' => 'datetime',
        'paid_at' => 'datetime',
    ];

    public function items()
    {
        return $this->hasMany(RestaurantOrderItem::class, 'order_id');
    }

    public function payments()
    {
        return $this->hasMany(RestaurantOrderPayment::class, 'order_id');
    }

    public function table()
    {
        return $this->belongsTo(RestaurantTable::class, 'table_id');
    }
}

