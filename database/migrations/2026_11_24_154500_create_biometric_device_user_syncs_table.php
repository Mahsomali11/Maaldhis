<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('biometric_devices')) {
            Schema::table('biometric_devices', function (Blueprint $table) {
                if (!Schema::hasColumn('biometric_devices', 'push_url')) {
                    $table->string('push_url', 500)->nullable()->after('api_token_or_key');
                }
                if (!Schema::hasColumn('biometric_devices', 'ip_address')) {
                    $table->string('ip_address', 80)->nullable()->after('push_url');
                }
                if (!Schema::hasColumn('biometric_devices', 'port')) {
                    $table->integer('port')->nullable()->after('ip_address');
                }
                if (!Schema::hasColumn('biometric_devices', 'last_sync_at')) {
                    $table->timestamp('last_sync_at')->nullable()->after('last_seen_at');
                }
            });
        }

        if (!Schema::hasTable('biometric_device_user_syncs')) {
            Schema::create('biometric_device_user_syncs', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('biometric_device_id')->index();
                $table->uuid('employee_id')->index();
                $table->string('action', 20)->default('upsert'); // upsert|delete
                $table->string('status', 20)->default('pending')->index(); // pending|synced|failed
                $table->integer('attempts')->default(0);
                $table->timestamp('last_attempted_at')->nullable();
                $table->timestamp('synced_at')->nullable();
                $table->text('response_message')->nullable();
                $table->timestamps();

                $table->unique(['biometric_device_id', 'employee_id'], 'bio_sync_device_emp_unique');
                $table->foreign('store_id')->references('id')->on('stores')->onDelete('cascade');
                $table->foreign('biometric_device_id')->references('id')->on('biometric_devices')->onDelete('cascade');
                $table->foreign('employee_id')->references('id')->on('employees')->onDelete('cascade');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('biometric_device_user_syncs');
    }
};

