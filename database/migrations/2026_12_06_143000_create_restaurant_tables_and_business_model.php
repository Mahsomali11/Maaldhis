<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('restaurant_zones')) {
            Schema::create('restaurant_zones', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('name', 120);
                $table->string('description', 255)->nullable();
                $table->integer('sort_order')->default(0);
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('restaurant_tables')) {
            Schema::create('restaurant_tables', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('zone_id')->nullable()->index();
                $table->string('table_number', 60);
                $table->integer('capacity')->default(4);
                $table->string('status', 30)->default('Available'); // Available, Occupied, Reserved, Cleaning
                $table->uuid('active_order_id')->nullable()->index();
                $table->string('notes', 255)->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('restaurant_menu_categories')) {
            Schema::create('restaurant_menu_categories', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('name', 120);
                $table->integer('sort_order')->default(0);
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('restaurant_menu_items')) {
            Schema::create('restaurant_menu_items', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('category_id')->nullable()->index();
                $table->string('name', 180);
                $table->string('sku', 80)->nullable();
                $table->decimal('price', 12, 2)->default(0);
                $table->decimal('cost_price', 12, 2)->default(0);
                $table->boolean('is_combo')->default(false);
                $table->json('combo_items')->nullable();
                $table->json('modifiers')->nullable();
                $table->json('recipe_items')->nullable();
                $table->boolean('is_available')->default(true);
                $table->text('description')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('restaurant_orders')) {
            Schema::create('restaurant_orders', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('order_number', 60)->index();
                $table->string('order_type', 30)->default('dine_in'); // dine_in, takeaway, delivery
                $table->uuid('table_id')->nullable()->index();
                $table->string('table_label', 80)->nullable();
                $table->uuid('customer_id')->nullable();
                $table->string('customer_name', 150)->nullable();
                $table->string('customer_phone', 60)->nullable();
                $table->text('delivery_address')->nullable();
                $table->string('status', 30)->default('Pending'); // Pending, Preparing, Ready, Served, Paid, Voided
                $table->string('payment_status', 30)->default('unpaid'); // unpaid, partial, paid
                $table->decimal('subtotal', 12, 2)->default(0);
                $table->decimal('discount', 12, 2)->default(0);
                $table->decimal('tax', 12, 2)->default(0);
                $table->decimal('total', 12, 2)->default(0);
                $table->decimal('paid_amount', 12, 2)->default(0);
                $table->string('payment_method', 60)->nullable();
                $table->uuid('payment_account_id')->nullable();
                $table->text('notes')->nullable();
                $table->text('void_reason')->nullable();
                $table->integer('split_count')->default(1);
                $table->uuid('created_by')->nullable();
                $table->timestamp('paid_at')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('restaurant_order_items')) {
            Schema::create('restaurant_order_items', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('order_id')->index();
                $table->uuid('menu_item_id')->nullable();
                $table->string('item_name', 180);
                $table->decimal('quantity', 10, 2)->default(1);
                $table->decimal('unit_price', 12, 2)->default(0);
                $table->decimal('unit_cost', 12, 2)->default(0);
                $table->json('modifiers')->nullable();
                $table->text('cooking_notes')->nullable();
                $table->decimal('line_total', 12, 2)->default(0);
                $table->string('status', 30)->default('Pending');
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('restaurant_wastage_logs')) {
            Schema::create('restaurant_wastage_logs', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('item_id')->nullable();
                $table->uuid('menu_item_id')->nullable();
                $table->string('item_name', 180);
                $table->decimal('quantity', 10, 2)->default(1);
                $table->decimal('unit_cost', 12, 2)->default(0);
                $table->decimal('total_loss', 12, 2)->default(0);
                $table->string('reason', 120)->default('Spoilage');
                $table->text('notes')->nullable();
                $table->uuid('created_by')->nullable();
                $table->timestamp('logged_at')->useCurrent();
                $table->timestamps();
            });
        }

        if (Schema::hasTable('business_models')) {
            $exists = DB::table('business_models')->where('slug', 'restaurant')->exists();
            if (!$exists) {
                DB::table('business_models')->insert([
                    'id' => (string) Str::uuid(),
                    'slug' => 'restaurant',
                    'name' => 'Full Restaurant Pro',
                    'description' => 'Tables & zones, Dine-In/Takeaway/Delivery, KOT kitchen flow, modifiers, wastage & IFRS accounting',
                    'badge_color' => 'rose',
                    'default_landing_route' => '/restaurant/dashboard',
                    'has_pharmacy_module' => 0,
                    'is_active' => 1,
                    'is_system' => 1,
                    'sort_order' => 35,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('restaurant_wastage_logs');
        Schema::dropIfExists('restaurant_order_items');
        Schema::dropIfExists('restaurant_orders');
        Schema::dropIfExists('restaurant_menu_items');
        Schema::dropIfExists('restaurant_menu_categories');
        Schema::dropIfExists('restaurant_tables');
        Schema::dropIfExists('restaurant_zones');
    }
};

