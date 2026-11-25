<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('work_shifts')) {
            Schema::create('work_shifts', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('name', 100);
                $table->string('start_time', 10)->default('08:00');
                $table->string('end_time', 10)->default('17:00');
                $table->integer('grace_minutes')->default(10);
                $table->json('work_days_json')->nullable();
                $table->boolean('is_default')->default(false);
                $table->timestamps();

                $table->foreign('store_id')->references('id')->on('stores')->onDelete('cascade');
            });
        }

        if (!Schema::hasTable('employees')) {
            Schema::create('employees', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('employee_code', 40);
                $table->string('full_name', 150);
                $table->string('phone', 50)->nullable();
                $table->string('email', 150)->nullable();
                $table->string('department', 100)->nullable();
                $table->string('position', 100)->nullable();
                $table->uuid('shift_id')->nullable()->index();
                $table->string('biometric_user_id', 80)->nullable();
                $table->decimal('basic_salary', 15, 2)->default(0);
                $table->date('hire_date')->nullable();
                $table->string('status', 30)->default('active'); // active|inactive|on_leave
                $table->timestamps();

                $table->unique(['store_id', 'employee_code'], 'emp_store_code_unique');
                $table->index(['store_id', 'biometric_user_id'], 'emp_store_bio_idx');
                $table->foreign('store_id')->references('id')->on('stores')->onDelete('cascade');
                $table->foreign('shift_id')->references('id')->on('work_shifts')->onDelete('set null');
            });
        }

        if (!Schema::hasTable('biometric_devices')) {
            Schema::create('biometric_devices', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('device_name', 120);
                $table->string('serial_number', 100)->nullable();
                $table->string('brand_or_model', 100)->nullable(); // ZKTeco, Hikvision, Suprema, Generic Webhook
                $table->string('location', 120)->nullable();
                $table->string('connection_type', 40)->default('push_api'); // push_api|webhook|sync_import
                $table->string('api_token_or_key', 120)->unique();
                $table->timestamp('last_seen_at')->nullable();
                $table->string('status', 30)->default('online'); // online|offline|inactive
                $table->timestamps();

                $table->index(['store_id', 'serial_number'], 'bio_dev_store_sn_idx');
                $table->foreign('store_id')->references('id')->on('stores')->onDelete('cascade');
            });
        }

        if (!Schema::hasTable('attendance_logs')) {
            Schema::create('attendance_logs', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('employee_id')->index();
                $table->string('biometric_user_id', 80)->nullable();
                $table->uuid('device_id')->nullable()->index();
                $table->dateTime('punch_time')->index();
                $table->string('punch_type', 20)->default('auto'); // in|out|auto
                $table->string('source', 30)->default('biometric'); // biometric|manual|import
                $table->string('note', 255)->nullable();
                $table->json('raw_payload')->nullable();
                $table->timestamps();

                $table->unique(['store_id', 'employee_id', 'punch_time', 'punch_type'], 'att_log_idempotent_unique');
                $table->foreign('store_id')->references('id')->on('stores')->onDelete('cascade');
                $table->foreign('employee_id')->references('id')->on('employees')->onDelete('cascade');
                $table->foreign('device_id')->references('id')->on('biometric_devices')->onDelete('set null');
            });
        }

        if (!Schema::hasTable('attendance_daily_summaries')) {
            Schema::create('attendance_daily_summaries', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('employee_id')->index();
                $table->date('attendance_date')->index();
                $table->dateTime('first_in_at')->nullable();
                $table->dateTime('last_out_at')->nullable();
                $table->dateTime('scheduled_start_at')->nullable();
                $table->dateTime('scheduled_end_at')->nullable();
                $table->integer('early_minutes')->default(0);
                $table->integer('late_minutes')->default(0);
                $table->integer('worked_minutes')->default(0);
                $table->integer('overtime_minutes')->default(0);
                $table->string('status', 30)->default('present'); // present|late|absent|half_day|on_leave
                $table->string('note', 255)->nullable();
                $table->timestamps();

                $table->unique(['store_id', 'employee_id', 'attendance_date'], 'att_daily_store_emp_date_unique');
                $table->index(['store_id', 'attendance_date', 'first_in_at'], 'att_daily_store_date_firstin_idx');
                $table->foreign('store_id')->references('id')->on('stores')->onDelete('cascade');
                $table->foreign('employee_id')->references('id')->on('employees')->onDelete('cascade');
            });
        }

        if (!Schema::hasTable('leave_requests')) {
            Schema::create('leave_requests', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('employee_id')->index();
                $table->string('leave_type', 60);
                $table->date('start_date')->index();
                $table->date('end_date')->index();
                $table->integer('days_count')->default(1);
                $table->text('reason')->nullable();
                $table->string('status', 30)->default('pending'); // pending|approved|rejected
                $table->uuid('approved_by')->nullable();
                $table->timestamps();

                $table->foreign('store_id')->references('id')->on('stores')->onDelete('cascade');
                $table->foreign('employee_id')->references('id')->on('employees')->onDelete('cascade');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('leave_requests');
        Schema::dropIfExists('attendance_daily_summaries');
        Schema::dropIfExists('attendance_logs');
        Schema::dropIfExists('biometric_devices');
        Schema::dropIfExists('employees');
        Schema::dropIfExists('work_shifts');
    }
};

