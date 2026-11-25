<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('patients')) {
            Schema::table('patients', function (Blueprint $table) {
                if (!Schema::hasColumn('patients', 'primary_diagnosis')) {
                    $table->text('primary_diagnosis')->nullable()->after('medical_history');
                }
                if (!Schema::hasColumn('patients', 'assigned_doctor_id')) {
                    $table->uuid('assigned_doctor_id')->nullable()->after('primary_diagnosis')->index();
                }
                if (!Schema::hasColumn('patients', 'assigned_doctor_name')) {
                    $table->string('assigned_doctor_name')->nullable()->after('assigned_doctor_id');
                }
            });
        }

        if (Schema::hasTable('doctors')) {
            Schema::table('doctors', function (Blueprint $table) {
                if (!Schema::hasColumn('doctors', 'license_number')) {
                    $table->string('license_number')->nullable()->after('specialization');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('patients')) {
            Schema::table('patients', function (Blueprint $table) {
                $cols = array_values(array_filter([
                    Schema::hasColumn('patients', 'assigned_doctor_name') ? 'assigned_doctor_name' : null,
                    Schema::hasColumn('patients', 'assigned_doctor_id') ? 'assigned_doctor_id' : null,
                    Schema::hasColumn('patients', 'primary_diagnosis') ? 'primary_diagnosis' : null,
                ]));
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }

        if (Schema::hasTable('doctors') && Schema::hasColumn('doctors', 'license_number')) {
            Schema::table('doctors', function (Blueprint $table) {
                $table->dropColumn('license_number');
            });
        }
    }
};

