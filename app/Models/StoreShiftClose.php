<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class StoreShiftClose extends Model
{
    use HasUuids;

    protected $table = 'store_shift_closes';
    protected $guarded = [];

    protected $casts = [
        'total_transactions' => 'integer',
        'gross_sales' => 'float',
        'discounts' => 'float',
        'net_sales' => 'float',
        'cash_collected' => 'float',
        'mobile_card_collected' => 'float',
        'credit_sales' => 'float',
        'expenses_total' => 'float',
        'refunds_total' => 'float',
        'expected_cash' => 'float',
        'counted_cash' => 'float',
        'variance' => 'float',
    ];
}

