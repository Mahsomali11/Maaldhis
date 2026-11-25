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
        if (!Schema::hasTable('business_models')) {
            Schema::create('business_models', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->string('slug', 80)->unique();
                $table->string('name', 120);
                $table->string('description', 500)->nullable();
                $table->string('badge_color', 40)->default('emerald');
                $table->string('default_landing_route', 120)->default('/dashboard');
                $table->boolean('has_pharmacy_module')->default(false);
                $table->boolean('is_active')->default(true);
                $table->boolean('is_system')->default(false);
                $table->integer('sort_order')->default(100);
                $table->timestamps();
            });
        }

        $defaults = [
            [
                'slug' => 'standard_retail',
                'name' => 'Standard Retail',
                'description' => 'General POS, integer item quantities & standard inventory',
                'badge_color' => 'emerald',
                'default_landing_route' => '/dashboard',
                'has_pharmacy_module' => false,
                'is_active' => true,
                'is_system' => true,
                'sort_order' => 10,
            ],
            [
                'slug' => 'grocery_bulk',
                'name' => 'Grocery / Bulk Retail',
                'description' => 'Fractional decimal quantities & wholesale/retail dual-unit conversion',
                'badge_color' => 'amber',
                'default_landing_route' => '/dashboard',
                'has_pharmacy_module' => false,
                'is_active' => true,
                'is_system' => true,
                'sort_order' => 20,
            ],
            [
                'slug' => 'dental_clinic',
                'name' => 'Dental Clinic',
                'description' => 'Patients, appointments, odontogram charting & treatment billing',
                'badge_color' => 'cyan',
                'default_landing_route' => '/dental/dashboard',
                'has_pharmacy_module' => false,
                'is_active' => true,
                'is_system' => true,
                'sort_order' => 30,
            ],
            [
                'slug' => 'pharmacy',
                'name' => 'Pharmacy & Dispensary',
                'description' => 'Brand/generic drug catalog, multi-unit packaging, FEFO batches & prescriptions',
                'badge_color' => 'teal',
                'default_landing_route' => '/pharmacy/dashboard',
                'has_pharmacy_module' => true,
                'is_active' => true,
                'is_system' => true,
                'sort_order' => 40,
            ],
        ];

        $now = now();
        foreach ($defaults as $row) {
            if (!DB::table('business_models')->where('slug', $row['slug'])->exists()) {
                DB::table('business_models')->insert(array_merge($row, [
                    'id' => (string) Str::uuid(),
                    'created_at' => $now,
                    'updated_at' => $now,
                ]));
            }
        }

        // Guard license_extension_logs schema for fresh environments
        if (!Schema::hasTable('license_extension_logs')) {
            Schema::create('license_extension_logs', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->char('license_id', 36)->nullable()->index();
                $table->char('owner_user_id', 36)->nullable()->index();
                $table->char('store_id', 36)->nullable()->index();
                $table->char('admin_id', 36)->nullable();
                $table->string('action', 60)->default('extension_applied');
                $table->string('event_type', 40)->default('extension');
                $table->string('billing_status', 40)->nullable();
                $table->decimal('amount', 12, 2)->nullable();
                $table->char('old_plan_id', 36)->nullable();
                $table->char('new_plan_id', 36)->nullable();
                $table->string('old_plan_name', 120)->nullable();
                $table->string('new_plan_name', 120)->nullable();
                $table->date('old_expiry_date')->nullable();
                $table->date('new_expiry_date')->nullable();
                $table->string('duration_label', 120)->nullable();
                $table->text('notes')->nullable();
                $table->timestamps();
            });
        } else {
            Schema::table('license_extension_logs', function (Blueprint $table) {
                if (!Schema::hasColumn('license_extension_logs', 'event_type')) {
                    $table->string('event_type', 40)->default('extension')->after('action');
                }
                if (!Schema::hasColumn('license_extension_logs', 'billing_status')) {
                    $table->string('billing_status', 40)->nullable()->after('event_type');
                }
                if (!Schema::hasColumn('license_extension_logs', 'amount')) {
                    $table->decimal('amount', 12, 2)->nullable()->after('billing_status');
                }
                if (!Schema::hasColumn('license_extension_logs', 'notes')) {
                    $table->text('notes')->nullable()->after('duration_label');
                }
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('business_models');
    }
};

