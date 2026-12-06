<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class RestaurantNotification extends Model
{
    use HasUuids;

    protected $table = 'restaurant_notifications';
    protected $guarded = [];
}

