<?php

use Illuminate\Database\Migrations\Migration;
use App\Services\PharmacySaleService;

return new class extends Migration
{
    public function up(): void
    {
        PharmacySaleService::syncMissingPharmacySalesPayments();
    }

    public function down(): void
    {
        // No destructive rollback on ledger payments
    }
};

