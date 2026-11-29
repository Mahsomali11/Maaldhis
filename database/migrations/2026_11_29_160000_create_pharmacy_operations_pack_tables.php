<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('pharmacy_medicines')) {
            Schema::table('pharmacy_medicines', function (Blueprint $table) {
                if (!Schema::hasColumn('pharmacy_medicines', 'is_controlled')) {
                    $table->boolean('is_controlled')->default(false)->after('requires_prescription');
                }
                if (!Schema::hasColumn('pharmacy_medicines', 'is_high_alert')) {
                    $table->boolean('is_high_alert')->default(false)->after('is_controlled');
                }
            });
        }

        if (Schema::hasTable('pharmacy_batches') && !Schema::hasColumn('pharmacy_batches', 'location_bin')) {
            Schema::table('pharmacy_batches', function (Blueprint $table) {
                $table->string('location_bin')->nullable()->after('supplier_name');
            });
        }

        if (Schema::hasTable('pharmacy_units') && !Schema::hasColumn('pharmacy_units', 'credit_price')) {
            Schema::table('pharmacy_units', function (Blueprint $table) {
                $table->decimal('credit_price', 12, 2)->nullable()->after('price');
            });
        }

        if (!Schema::hasTable('pharmacy_stock_reconciliations')) {
            Schema::create('pharmacy_stock_reconciliations', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('medicine_id')->index();
                $table->uuid('batch_id')->index();
                $table->string('medicine_name');
                $table->string('batch_number');
                $table->decimal('system_qty_base', 12, 3)->default(0);
                $table->decimal('counted_qty_base', 12, 3)->default(0);
                $table->decimal('variance_base', 12, 3)->default(0);
                $table->decimal('unit_cost', 12, 4)->default(0);
                $table->decimal('variance_value', 12, 2)->default(0);
                $table->string('reason_code')->default('Count Correction');
                $table->text('notes')->nullable();
                $table->string('reconciled_by')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('pharmacy_controlled_logs')) {
            Schema::create('pharmacy_controlled_logs', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('medicine_id')->index();
                $table->uuid('batch_id')->nullable()->index();
                $table->uuid('pharmacy_sale_id')->nullable()->index();
                $table->uuid('pharmacy_return_id')->nullable()->index();
                $table->uuid('prescription_id')->nullable()->index();
                $table->string('medicine_name');
                $table->string('batch_number')->nullable();
                $table->string('event_type')->default('dispense'); // dispense, return, adjustment
                $table->decimal('quantity_base', 12, 3)->default(0);
                $table->string('unit_name')->nullable();
                $table->decimal('unit_quantity', 12, 3)->default(0);
                $table->string('patient_name')->nullable();
                $table->string('prescriber_name')->nullable();
                $table->string('staff_name')->nullable();
                $table->text('notes')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('pharmacy_batch_transfers')) {
            Schema::create('pharmacy_batch_transfers', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('medicine_id')->index();
                $table->uuid('from_batch_id')->index();
                $table->uuid('to_batch_id')->index();
                $table->string('from_location')->nullable();
                $table->string('to_location')->nullable();
                $table->string('medicine_name');
                $table->string('batch_number');
                $table->decimal('quantity_base', 12, 3)->default(0);
                $table->string('unit_name')->default('Base Unit');
                $table->decimal('unit_quantity', 12, 3)->default(0);
                $table->text('notes')->nullable();
                $table->string('transferred_by')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('pharmacy_shift_closes')) {
            Schema::create('pharmacy_shift_closes', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->date('shift_date')->index();
                $table->integer('total_receipts')->default(0);
                $table->decimal('gross_sales', 12, 2)->default(0);
                $table->decimal('discounts', 12, 2)->default(0);
                $table->decimal('net_sales', 12, 2)->default(0);
                $table->decimal('cash_collected', 12, 2)->default(0);
                $table->decimal('credit_issued', 12, 2)->default(0);
                $table->decimal('returns_refunded', 12, 2)->default(0);
                $table->decimal('expected_cash', 12, 2)->default(0);
                $table->decimal('counted_cash', 12, 2)->default(0);
                $table->decimal('cash_variance', 12, 2)->default(0);
                $table->text('notes')->nullable();
                $table->string('closed_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('pharmacy_shift_closes');
        Schema::dropIfExists('pharmacy_batch_transfers');
        Schema::dropIfExists('pharmacy_controlled_logs');
        Schema::dropIfExists('pharmacy_stock_reconciliations');

        if (Schema::hasTable('pharmacy_units') && Schema::hasColumn('pharmacy_units', 'credit_price')) {
            Schema::table('pharmacy_units', fn (Blueprint $t) => $t->dropColumn('credit_price'));
        }
        if (Schema::hasTable('pharmacy_batches') && Schema::hasColumn('pharmacy_batches', 'location_bin')) {
            Schema::table('pharmacy_batches', fn (Blueprint $t) => $t->dropColumn('location_bin'));
        }
        if (Schema::hasTable('pharmacy_medicines')) {
            Schema::table('pharmacy_medicines', function (Blueprint $t) {
                if (Schema::hasColumn('pharmacy_medicines', 'is_high_alert')) $t->dropColumn('is_high_alert');
                if (Schema::hasColumn('pharmacy_medicines', 'is_controlled')) $t->dropColumn('is_controlled');
            });
        }
    }
};

