<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('stores')) {
            Schema::table('stores', function (Blueprint $table) {
                if (!Schema::hasColumn('stores', 'public_menu_enabled')) {
                    $table->boolean('public_menu_enabled')->default(false);
                }
                if (!Schema::hasColumn('stores', 'public_menu_slug')) {
                    $table->string('public_menu_slug', 120)->nullable()->unique();
                }
            });
        }

        if (Schema::hasTable('restaurant_menu_items')) {
            Schema::table('restaurant_menu_items', function (Blueprint $table) {
                if (!Schema::hasColumn('restaurant_menu_items', 'image_url')) {
                    $table->string('image_url', 500)->nullable();
                }
                if (!Schema::hasColumn('restaurant_menu_items', 'daily_portion_limit')) {
                    $table->integer('daily_portion_limit')->nullable();
                }
                if (!Schema::hasColumn('restaurant_menu_items', 'remaining_portions')) {
                    $table->integer('remaining_portions')->nullable();
                }
            });
        }

        if (Schema::hasTable('restaurant_orders')) {
            Schema::table('restaurant_orders', function (Blueprint $table) {
                if (!Schema::hasColumn('restaurant_orders', 'is_rush')) {
                    $table->boolean('is_rush')->default(false);
                }
                if (!Schema::hasColumn('restaurant_orders', 'prep_started_at')) {
                    $table->timestamp('prep_started_at')->nullable();
                }
                if (!Schema::hasColumn('restaurant_orders', 'ready_at')) {
                    $table->timestamp('ready_at')->nullable();
                }
                if (!Schema::hasColumn('restaurant_orders', 'ready_notified_at')) {
                    $table->timestamp('ready_notified_at')->nullable();
                }
                if (!Schema::hasColumn('restaurant_orders', 'split_mode')) {
                    $table->string('split_mode', 30)->nullable();
                }
            });
        }

        if (Schema::hasTable('restaurant_order_items')) {
            Schema::table('restaurant_order_items', function (Blueprint $table) {
                if (!Schema::hasColumn('restaurant_order_items', 'seat_number')) {
                    $table->integer('seat_number')->default(1);
                }
                if (!Schema::hasColumn('restaurant_order_items', 'is_paid')) {
                    $table->boolean('is_paid')->default(false);
                }
            });
        }

        if (!Schema::hasTable('restaurant_order_payments')) {
            Schema::create('restaurant_order_payments', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('order_id')->index();
                $table->string('split_label', 80)->nullable();
                $table->decimal('amount', 12, 2)->default(0);
                $table->string('payment_method', 60)->default('Cash');
                $table->uuid('payment_account_id')->nullable();
                $table->uuid('customer_id')->nullable();
                $table->json('item_ids')->nullable();
                $table->string('receipt_number', 60)->nullable();
                $table->uuid('created_by')->nullable();
                $table->timestamp('paid_at')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('restaurant_notifications')) {
            Schema::create('restaurant_notifications', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('order_id')->nullable()->index();
                $table->string('channel', 30)->default('sms');
                $table->string('recipient_name', 150)->nullable();
                $table->string('phone', 60)->nullable();
                $table->string('event_type', 50)->default('order_ready');
                $table->text('message');
                $table->string('provider', 40)->default('log');
                $table->string('status', 30)->default('queued');
                $table->string('provider_response', 255)->nullable();
                $table->uuid('sent_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('restaurant_notifications');
        Schema::dropIfExists('restaurant_order_payments');
    }
};

