<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('customers') && !Schema::hasColumn('customers', 'credit_limit')) {
            Schema::table('customers', function (Blueprint $table) {
                $table->decimal('credit_limit', 12, 2)->nullable()->after('address');
            });
        }

        if (Schema::hasTable('patients') && !Schema::hasColumn('patients', 'credit_limit')) {
            Schema::table('patients', function (Blueprint $table) {
                $table->decimal('credit_limit', 12, 2)->nullable()->after('notes');
            });
        }

        if (!Schema::hasTable('pharmacy_write_offs')) {
            Schema::create('pharmacy_write_offs', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('medicine_id')->index();
                $table->uuid('batch_id')->index();
                $table->string('medicine_name');
                $table->string('batch_number');
                $table->date('expiry_date')->nullable();
                $table->decimal('quantity_base', 12, 3)->default(0);
                $table->decimal('unit_cost', 12, 4)->default(0);
                $table->decimal('total_value', 12, 2)->default(0);
                $table->string('reason_code')->default('Expired Disposal');
                $table->text('notes')->nullable();
                $table->string('written_off_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('pharmacy_write_offs');
        if (Schema::hasTable('patients') && Schema::hasColumn('patients', 'credit_limit')) {
            Schema::table('patients', fn (Blueprint $t) => $t->dropColumn('credit_limit'));
        }
        if (Schema::hasTable('customers') && Schema::hasColumn('customers', 'credit_limit')) {
            Schema::table('customers', fn (Blueprint $t) => $t->dropColumn('credit_limit'));
        }
    }
};

