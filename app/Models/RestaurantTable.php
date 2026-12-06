<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class RestaurantTable extends Model
{
    use HasUuids;

    protected $table = 'restaurant_tables';
    protected $guarded = [];
    protected $casts = ['capacity' => 'integer'];

    public function zone()
    {
        return $this->belongsTo(RestaurantZone::class, 'zone_id');
    }

    public function activeOrder()
    {
        return $this->belongsTo(RestaurantOrder::class, 'active_order_id');
    }
}

