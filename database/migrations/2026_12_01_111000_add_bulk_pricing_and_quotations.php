<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('items')) {
            Schema::table('items', function (Blueprint $table) {
                if (!Schema::hasColumn('items', 'bulk_pricing_tiers')) {
                    $table->json('bulk_pricing_tiers')->nullable()->after('wholesale_price');
                }
            });
        }

        if (Schema::hasTable('sales')) {
            Schema::table('sales', function (Blueprint $table) {
                if (!Schema::hasColumn('sales', 'idempotency_key')) {
                    $table->string('idempotency_key', 100)->nullable()->after('receipt_no');
                    $table->index(['store_id', 'idempotency_key'], 'sales_store_idempotency_idx');
                }
                if (!Schema::hasColumn('sales', 'below_cost_override')) {
                    $table->boolean('below_cost_override')->default(false)->after('pricing_tier');
                }
            });
        }

        if (!Schema::hasTable('quotations')) {
            Schema::create('quotations', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('quotation_no')->index();
                $table->uuid('customer_id')->nullable()->index();
                $table->string('customer_name')->nullable();
                $table->uuid('staff_user_id')->nullable();
                $table->string('pricing_tier')->default('retail');
                $table->decimal('subtotal', 12, 2)->default(0);
                $table->decimal('discount', 12, 2)->default(0);
                $table->decimal('tax', 12, 2)->default(0);
                $table->decimal('total', 12, 2)->default(0);
                $table->date('valid_until')->nullable();
                $table->string('status')->default('open');
                $table->text('notes')->nullable();
                $table->json('items');
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('quotations');

        if (Schema::hasTable('sales')) {
            Schema::table('sales', function (Blueprint $table) {
                if (Schema::hasColumn('sales', 'idempotency_key')) {
                    $table->dropIndex('sales_store_idempotency_idx');
                    $table->dropColumn('idempotency_key');
                }
                if (Schema::hasColumn('sales', 'below_cost_override')) {
                    $table->dropColumn('below_cost_override');
                }
            });
        }

        if (Schema::hasTable('items') && Schema::hasColumn('items', 'bulk_pricing_tiers')) {
            Schema::table('items', function (Blueprint $table) {
                $table->dropColumn('bulk_pricing_tiers');
            });
        }
    }
};

