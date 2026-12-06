<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class RestaurantZone extends Model
{
    use HasUuids;

    protected $table = 'restaurant_zones';
    protected $guarded = [];
    protected $casts = ['is_active' => 'boolean', 'sort_order' => 'integer'];

    public function tables()
    {
        return $this->hasMany(RestaurantTable::class, 'zone_id');
    }
}

