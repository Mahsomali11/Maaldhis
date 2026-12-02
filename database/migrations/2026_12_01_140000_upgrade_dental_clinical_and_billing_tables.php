<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('dental_charts')) {
            Schema::table('dental_charts', function (Blueprint $table) {
                if (!Schema::hasColumn('dental_charts', 'dentition_type')) {
                    $table->string('dentition_type', 20)->default('adult')->after('patient_id');
                }
                if (!Schema::hasColumn('dental_charts', 'tooth_code')) {
                    $table->string('tooth_code', 10)->nullable()->after('tooth_number');
                }
                if (!Schema::hasColumn('dental_charts', 'fdi_number')) {
                    $table->string('fdi_number', 10)->nullable()->after('tooth_code');
                }
                if (!Schema::hasColumn('dental_charts', 'surfaces')) {
                    $table->json('surfaces')->nullable()->after('surface');
                }
                if (!Schema::hasColumn('dental_charts', 'cdt_code')) {
                    $table->string('cdt_code', 30)->nullable()->after('treatment_plan');
                }
                if (!Schema::hasColumn('dental_charts', 'icd_code')) {
                    $table->string('icd_code', 30)->nullable()->after('diagnosis');
                }
            });
        }

        if (Schema::hasTable('dental_services')) {
            Schema::table('dental_services', function (Blueprint $table) {
                if (!Schema::hasColumn('dental_services', 'cdt_code')) {
                    $table->string('cdt_code', 30)->nullable()->after('code');
                }
            });
        }

        if (Schema::hasTable('treatments')) {
            Schema::table('treatments', function (Blueprint $table) {
                if (!Schema::hasColumn('treatments', 'idempotency_key')) {
                    $table->string('idempotency_key', 100)->nullable()->after('invoice_no')->index();
                }
                if (!Schema::hasColumn('treatments', 'doctor_id')) {
                    $table->uuid('doctor_id')->nullable()->after('prescription')->index();
                }
                if (!Schema::hasColumn('treatments', 'doctor_license')) {
                    $table->string('doctor_license', 100)->nullable()->after('doctor_name');
                }
                if (!Schema::hasColumn('treatments', 'cdt_codes')) {
                    $table->string('cdt_codes', 255)->nullable()->after('category');
                }
                if (!Schema::hasColumn('treatments', 'icd_codes')) {
                    $table->string('icd_codes', 255)->nullable()->after('diagnosis');
                }
                if (!Schema::hasColumn('treatments', 'consent_signed')) {
                    $table->boolean('consent_signed')->default(false)->after('status');
                }
                if (!Schema::hasColumn('treatments', 'consent_signed_at')) {
                    $table->timestamp('consent_signed_at')->nullable()->after('consent_signed');
                }
                if (!Schema::hasColumn('treatments', 'consent_notes')) {
                    $table->text('consent_notes')->nullable()->after('consent_signed_at');
                }
            });
        }

        if (!Schema::hasTable('dental_lab_orders')) {
            Schema::create('dental_lab_orders', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('patient_id')->index();
                $table->string('patient_name');
                $table->uuid('treatment_id')->nullable()->index();
                $table->uuid('doctor_id')->nullable();
                $table->string('doctor_name')->nullable();
                $table->string('order_no')->index();
                $table->string('lab_name');
                $table->string('prosthetic_type');
                $table->string('tooth_numbers')->nullable();
                $table->string('shade', 50)->nullable();
                $table->text('instructions')->nullable();
                $table->date('sent_date')->nullable();
                $table->date('due_date')->nullable();
                $table->date('received_date')->nullable();
                $table->string('status', 30)->default('pending');
                $table->decimal('cost', 12, 2)->default(0);
                $table->uuid('created_by')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('dental_consents')) {
            Schema::create('dental_consents', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('patient_id')->index();
                $table->string('patient_name');
                $table->uuid('treatment_id')->nullable()->index();
                $table->string('doctor_name')->nullable();
                $table->string('procedure_summary');
                $table->text('risks_disclosed')->nullable();
                $table->string('patient_signature_name')->nullable();
                $table->string('witness_name')->nullable();
                $table->timestamp('signed_at')->nullable();
                $table->string('status', 30)->default('signed');
                $table->uuid('created_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('dental_consents');
        Schema::dropIfExists('dental_lab_orders');
    }
};

