<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;

class PharmacySale extends Model
{
    use HasUuids;

    protected $table = 'pharmacy_sales';
    protected $guarded = [];

    protected $casts = [
        'total_amount' => 'float',
        'discount_amount' => 'float',
        'net_amount' => 'float',
        'paid_amount' => 'float',
        'balance_amount' => 'float',
    ];

    protected static function booted()
    {
        static::saved(function (PharmacySale $sale) {
            \App\Services\PharmacySaleService::syncSaleToPaymentLedger($sale);
        });
    }

    public function store()
    {
        return $this->belongsTo(Store::class);
    }

    public function prescription()
    {
        return $this->belongsTo(Prescription::class, 'prescription_id');
    }

    public function patient()
    {
        return $this->belongsTo(Patient::class, 'patient_id');
    }

    public function paymentAccount()
    {
        return $this->belongsTo(PaymentAccount::class, 'payment_account_id');
    }

    public function items()
    {
        return $this->hasMany(PharmacySaleItem::class, 'pharmacy_sale_id');
    }
}

