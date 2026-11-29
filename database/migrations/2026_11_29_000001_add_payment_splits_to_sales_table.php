<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('sales') && !Schema::hasColumn('sales', 'payment_splits')) {
            Schema::table('sales', function (Blueprint $table) {
                $table->json('payment_splits')->nullable()->after('payment_account_id');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('sales') && Schema::hasColumn('sales', 'payment_splits')) {
            Schema::table('sales', function (Blueprint $table) {
                $table->dropColumn('payment_splits');
            });
        }
    }
};

