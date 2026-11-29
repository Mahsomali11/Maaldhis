<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('pharmacy_returns')) {
            Schema::create('pharmacy_returns', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('pharmacy_sale_id')->index();
                $table->string('invoice_number')->index();
                $table->uuid('patient_id')->nullable()->index();
                $table->string('patient_name')->nullable();
                $table->string('action_type')->default('refund'); // refund, credit, exchange
                $table->string('refund_method')->default('cash');
                $table->uuid('payment_account_id')->nullable();
                $table->decimal('total_refund_amount', 12, 2)->default(0);
                $table->uuid('exchange_sale_id')->nullable();
                $table->decimal('exchange_amount', 12, 2)->default(0);
                $table->text('notes')->nullable();
                $table->string('processed_by')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('pharmacy_return_items')) {
            Schema::create('pharmacy_return_items', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('pharmacy_return_id')->index();
                $table->uuid('pharmacy_sale_item_id')->nullable()->index();
                $table->uuid('medicine_id')->index();
                $table->uuid('batch_id')->nullable()->index();
                $table->string('medicine_name');
                $table->string('unit_name')->default('Unit');
                $table->decimal('quantity', 12, 3)->default(1);
                $table->decimal('multiplier_to_base', 12, 3)->default(1);
                $table->decimal('base_quantity_restored', 12, 3)->default(0);
                $table->decimal('unit_price', 12, 2)->default(0);
                $table->decimal('refund_amount', 12, 2)->default(0);
                $table->boolean('is_expired_at_return')->default(false);
                $table->string('stock_disposition')->default('restored'); // restored, quarantined
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('pharmacy_sms_logs')) {
            Schema::create('pharmacy_sms_logs', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('patient_id')->nullable()->index();
                $table->uuid('prescription_id')->nullable()->index();
                $table->string('recipient_name')->nullable();
                $table->string('phone');
                $table->string('reminder_type')->default('pickup'); // pickup, refill
                $table->text('message');
                $table->string('provider')->default('log');
                $table->string('status')->default('queued'); // sent, queued, failed
                $table->text('provider_response')->nullable();
                $table->string('sent_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('pharmacy_sms_logs');
        Schema::dropIfExists('pharmacy_return_items');
        Schema::dropIfExists('pharmacy_returns');
    }
};

