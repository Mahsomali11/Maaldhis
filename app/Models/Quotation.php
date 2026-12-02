<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Quotation extends Model
{
    use HasUuids;

    protected $table = 'quotations';
    protected $guarded = [];

    protected $casts = [
        'subtotal' => 'float',
        'discount' => 'float',
        'tax' => 'float',
        'total' => 'float',
        'items' => 'array',
    ];
}

