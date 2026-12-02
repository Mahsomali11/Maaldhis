<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('store_shift_closes')) {
            Schema::create('store_shift_closes', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('business_type', 40)->default('standard_retail');
                $table->date('shift_date')->index();
                $table->integer('total_transactions')->default(0);
                $table->decimal('gross_sales', 12, 2)->default(0);
                $table->decimal('discounts', 12, 2)->default(0);
                $table->decimal('net_sales', 12, 2)->default(0);
                $table->decimal('cash_collected', 12, 2)->default(0);
                $table->decimal('mobile_card_collected', 12, 2)->default(0);
                $table->decimal('credit_sales', 12, 2)->default(0);
                $table->decimal('expenses_total', 12, 2)->default(0);
                $table->decimal('refunds_total', 12, 2)->default(0);
                $table->decimal('expected_cash', 12, 2)->default(0);
                $table->decimal('counted_cash', 12, 2)->default(0);
                $table->decimal('variance', 12, 2)->default(0);
                $table->text('notes')->nullable();
                $table->uuid('closed_by')->nullable();
                $table->string('closed_by_name')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('store_shift_closes');
    }
};

