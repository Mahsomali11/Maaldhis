<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('item_stock_reconciliations')) {
            Schema::create('item_stock_reconciliations', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('item_id')->index();
                $table->string('item_name');
                $table->decimal('system_quantity', 12, 3)->default(0);
                $table->decimal('counted_quantity', 12, 3)->default(0);
                $table->decimal('variance', 12, 3)->default(0);
                $table->decimal('unit_cost', 12, 2)->default(0);
                $table->decimal('value_delta', 12, 2)->default(0);
                $table->string('reason')->default('Count Correction');
                $table->text('notes')->nullable();
                $table->string('adjusted_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('item_stock_reconciliations');
    }
};

