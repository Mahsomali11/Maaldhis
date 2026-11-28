<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('users')) {
            Schema::table('users', function (Blueprint $table) {
                if (!Schema::hasColumn('users', 'max_stores_override')) {
                    $table->integer('max_stores_override')->nullable()->after('phone');
                }
                if (!Schema::hasColumn('users', 'is_unlimited_stores')) {
                    $table->boolean('is_unlimited_stores')->default(false)->after('max_stores_override');
                }
                if (!Schema::hasColumn('users', 'multi_store_mode')) {
                    $table->string('multi_store_mode', 32)->default('branch_only')->after('is_unlimited_stores');
                }
            });
        }

        if (Schema::hasTable('stock_transfers')) {
            Schema::table('stock_transfers', function (Blueprint $table) {
                if (!Schema::hasColumn('stock_transfers', 'completed_at')) {
                    $table->timestamp('completed_at')->nullable()->after('received_by');
                }
                if (!Schema::hasColumn('stock_transfers', 'rejected_at')) {
                    $table->timestamp('rejected_at')->nullable()->after('completed_at');
                }
                if (!Schema::hasColumn('stock_transfers', 'rejection_reason')) {
                    $table->string('rejection_reason', 500)->nullable()->after('rejected_at');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('users')) {
            Schema::table('users', function (Blueprint $table) {
                $cols = array_filter(
                    ['max_stores_override', 'is_unlimited_stores', 'multi_store_mode'],
                    fn ($col) => Schema::hasColumn('users', $col)
                );
                if (!empty($cols)) {
                    $table->dropColumn(array_values($cols));
                }
            });
        }

        if (Schema::hasTable('stock_transfers')) {
            Schema::table('stock_transfers', function (Blueprint $table) {
                $cols = array_filter(
                    ['completed_at', 'rejected_at', 'rejection_reason'],
                    fn ($col) => Schema::hasColumn('stock_transfers', $col)
                );
                if (!empty($cols)) {
                    $table->dropColumn(array_values($cols));
                }
            });
        }
    }
};

