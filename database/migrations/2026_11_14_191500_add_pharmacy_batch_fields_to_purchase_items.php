<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Add Pharmacy packaging & FEFO batch traceability fields to purchase_items.
     */
    public function up(): void
    {
        if (Schema::hasTable('purchase_items')) {
            Schema::table('purchase_items', function (Blueprint $table) {
                if (!Schema::hasColumn('purchase_items', 'unit_id')) {
                    $table->uuid('unit_id')->nullable()->after('unit_type');
                }
                if (!Schema::hasColumn('purchase_items', 'batch_id')) {
                    $table->uuid('batch_id')->nullable()->index()->after('unit_id');
                }
                if (!Schema::hasColumn('purchase_items', 'batch_number')) {
                    $table->string('batch_number', 100)->nullable()->after('batch_id');
                }
                if (!Schema::hasColumn('purchase_items', 'expiry_date')) {
                    $table->date('expiry_date')->nullable()->after('batch_number');
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('purchase_items')) {
            Schema::table('purchase_items', function (Blueprint $table) {
                foreach (['unit_id', 'batch_id', 'batch_number', 'expiry_date'] as $col) {
                    if (Schema::hasColumn('purchase_items', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }
    }
};

