<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('sale_items')) {
            Schema::table('sale_items', function (Blueprint $table) {
                if (!Schema::hasColumn('sale_items', 'unit_type')) {
                    $table->string('unit_type')->default('retail')->after('quantity');
                }
                if (!Schema::hasColumn('sale_items', 'unit_name')) {
                    $table->string('unit_name')->nullable()->after('unit_type');
                }
                if (!Schema::hasColumn('sale_items', 'conversion_factor')) {
                    $table->decimal('conversion_factor', 12, 3)->default(1.000)->after('unit_name');
                }
                if (!Schema::hasColumn('sale_items', 'deducted_base_quantity')) {
                    $table->decimal('deducted_base_quantity', 12, 3)->nullable()->after('conversion_factor');
                }
            });
        }

        if (Schema::hasTable('return_items')) {
            Schema::table('return_items', function (Blueprint $table) {
                if (!Schema::hasColumn('return_items', 'restored_base_quantity')) {
                    $table->decimal('restored_base_quantity', 12, 3)->nullable()->after('quantity');
                }
            });
        }

        if (Schema::hasTable('sales')) {
            Schema::table('sales', function (Blueprint $table) {
                if (!Schema::hasColumn('sales', 'pricing_tier')) {
                    $table->string('pricing_tier')->default('retail')->index()->after('sale_type');
                }
            });
        }

        if (Schema::hasTable('customers')) {
            Schema::table('customers', function (Blueprint $table) {
                if (!Schema::hasColumn('customers', 'customer_type')) {
                    $table->string('customer_type')->default('retail')->index()->after('phone');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('sale_items')) {
            Schema::table('sale_items', function (Blueprint $table) {
                $cols = array_values(array_filter(
                    ['unit_type', 'unit_name', 'conversion_factor', 'deducted_base_quantity'],
                    fn ($col) => Schema::hasColumn('sale_items', $col)
                ));
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }

        if (Schema::hasTable('return_items') && Schema::hasColumn('return_items', 'restored_base_quantity')) {
            Schema::table('return_items', function (Blueprint $table) {
                $table->dropColumn('restored_base_quantity');
            });
        }

        if (Schema::hasTable('sales') && Schema::hasColumn('sales', 'pricing_tier')) {
            Schema::table('sales', function (Blueprint $table) {
                $table->dropColumn('pricing_tier');
            });
        }

        if (Schema::hasTable('customers') && Schema::hasColumn('customers', 'customer_type')) {
            Schema::table('customers', function (Blueprint $table) {
                $table->dropColumn('customer_type');
            });
        }
    }
};

