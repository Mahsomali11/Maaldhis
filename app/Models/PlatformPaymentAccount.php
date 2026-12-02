<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * Platform-level receiving payment accounts managed by Super Admins
 * for license billing, renewals, and credit settlements.
 */
class PlatformPaymentAccount extends Model
{
    use HasUuids;

    protected $table = 'platform_payment_accounts';

    protected $guarded = [];

    protected $casts = [
        'is_active' => 'boolean',
    ];
}

