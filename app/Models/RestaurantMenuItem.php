<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class RestaurantMenuItem extends Model
{
    use HasUuids;

    protected $table = 'restaurant_menu_items';
    protected $guarded = [];
    protected $casts = [
        'price' => 'float',
        'cost_price' => 'float',
        'is_combo' => 'boolean',
        'is_available' => 'boolean',
        'daily_portion_limit' => 'integer',
        'remaining_portions' => 'integer',
        'combo_items' => 'array',
        'modifiers' => 'array',
        'recipe_items' => 'array',
    ];
}

