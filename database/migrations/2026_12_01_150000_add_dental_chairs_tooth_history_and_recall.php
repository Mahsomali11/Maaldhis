<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('appointments')) {
            Schema::table('appointments', function (Blueprint $table) {
                if (!Schema::hasColumn('appointments', 'chair_name')) {
                    $table->string('chair_name', 60)->nullable()->after('doctor_name');
                }
            });
        }

        if (Schema::hasTable('patients')) {
            Schema::table('patients', function (Blueprint $table) {
                if (!Schema::hasColumn('patients', 'next_recall_date')) {
                    $table->date('next_recall_date')->nullable()->after('notes');
                }
                if (!Schema::hasColumn('patients', 'recall_notes')) {
                    $table->string('recall_notes', 255)->nullable()->after('next_recall_date');
                }
            });
        }

        if (Schema::hasTable('dental_charts')) {
            Schema::table('dental_charts', function (Blueprint $table) {
                if (!Schema::hasColumn('dental_charts', 'radiograph_notes')) {
                    $table->text('radiograph_notes')->nullable()->after('notes');
                }
            });
        }

        if (!Schema::hasTable('dental_tooth_histories')) {
            Schema::create('dental_tooth_histories', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('patient_id')->index();
                $table->string('dentition_type', 20)->default('adult');
                $table->integer('tooth_number')->index();
                $table->string('tooth_code', 10)->nullable();
                $table->string('fdi_number', 10)->nullable();
                $table->string('condition_status', 50);
                $table->string('surface', 100)->nullable();
                $table->text('diagnosis')->nullable();
                $table->string('icd_code', 30)->nullable();
                $table->text('treatment_plan')->nullable();
                $table->string('cdt_code', 30)->nullable();
                $table->text('radiograph_notes')->nullable();
                $table->text('clinical_notes')->nullable();
                $table->uuid('recorded_by')->nullable();
                $table->string('recorded_by_name')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('dental_treatment_plans')) {
            Schema::create('dental_treatment_plans', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('patient_id')->index();
                $table->string('patient_name');
                $table->string('doctor_name')->nullable();
                $table->string('title');
                $table->integer('stage_number')->default(1);
                $table->integer('total_stages')->default(1);
                $table->string('tooth_numbers', 100)->nullable();
                $table->string('cdt_code', 30)->nullable();
                $table->decimal('estimated_cost', 12, 2)->default(0);
                $table->string('status', 30)->default('planned');
                $table->date('target_date')->nullable();
                $table->text('notes')->nullable();
                $table->uuid('created_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('dental_treatment_plans');
        Schema::dropIfExists('dental_tooth_histories');
    }
};

