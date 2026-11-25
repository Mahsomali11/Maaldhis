<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class PaymentAccount extends Model
{
    use HasUuids;
    protected $guarded = [];

    protected static function booted(): void
    {
        static::saved(function (PaymentAccount $account) {
            app(\App\Services\AccountingService::class)->syncPaymentAccountCoa($account);
        });
    }
}
