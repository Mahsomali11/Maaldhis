<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('platform_payment_accounts')) {
            Schema::create('platform_payment_accounts', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->string('account_name');
                $table->string('account_type', 50)->default('mobile_money');
                $table->string('provider_name', 120)->nullable();
                $table->string('account_number', 120)->nullable();
                $table->string('currency', 10)->default('$');
                $table->boolean('is_active')->default(true);
                $table->text('notes')->nullable();
                $table->char('created_by', 36)->nullable();
                $table->timestamps();
            });
        }

        if (Schema::hasTable('license_extension_logs')) {
            Schema::table('license_extension_logs', function (Blueprint $table) {
                if (!Schema::hasColumn('license_extension_logs', 'paid_amount')) {
                    $table->decimal('paid_amount', 12, 2)->default(0)->after('amount');
                }
                if (!Schema::hasColumn('license_extension_logs', 'platform_payment_account_id')) {
                    $table->char('platform_payment_account_id', 36)->nullable()->index()->after('paid_amount');
                }
                if (!Schema::hasColumn('license_extension_logs', 'payment_reference')) {
                    $table->string('payment_reference', 120)->nullable()->after('platform_payment_account_id');
                }
                if (!Schema::hasColumn('license_extension_logs', 'settled_at')) {
                    $table->timestamp('settled_at')->nullable()->after('payment_reference');
                }
                if (!Schema::hasColumn('license_extension_logs', 'settled_by')) {
                    $table->char('settled_by', 36)->nullable()->after('settled_at');
                }
            });

            // Backfill paid_amount for existing 'paid' extensions
            DB::table('license_extension_logs')
                ->where('billing_status', 'paid')
                ->whereNotNull('amount')
                ->where('paid_amount', 0)
                ->update(['paid_amount' => DB::raw('amount')]);
        }

        if (Schema::hasTable('platform_payments')) {
            Schema::table('platform_payments', function (Blueprint $table) {
                if (!Schema::hasColumn('platform_payments', 'license_id')) {
                    $table->char('license_id', 36)->nullable()->index()->after('store_id');
                }
                if (!Schema::hasColumn('platform_payments', 'license_extension_log_id')) {
                    $table->char('license_extension_log_id', 36)->nullable()->index()->after('license_id');
                }
                if (!Schema::hasColumn('platform_payments', 'platform_payment_account_id')) {
                    $table->char('platform_payment_account_id', 36)->nullable()->index()->after('license_extension_log_id');
                }
                if (!Schema::hasColumn('platform_payments', 'notes')) {
                    $table->text('notes')->nullable()->after('reference_number');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('platform_payments')) {
            Schema::table('platform_payments', function (Blueprint $table) {
                foreach (['license_id', 'license_extension_log_id', 'platform_payment_account_id', 'notes'] as $col) {
                    if (Schema::hasColumn('platform_payments', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }

        if (Schema::hasTable('license_extension_logs')) {
            Schema::table('license_extension_logs', function (Blueprint $table) {
                foreach (['paid_amount', 'platform_payment_account_id', 'payment_reference', 'settled_at', 'settled_by'] as $col) {
                    if (Schema::hasColumn('license_extension_logs', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }

        Schema::dropIfExists('platform_payment_accounts');
    }
};

