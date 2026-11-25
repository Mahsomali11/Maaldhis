<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('departments')) {
            Schema::create('departments', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('name', 120);
                $table->string('code', 40);
                $table->uuid('manager_employee_id')->nullable()->index();
                $table->string('description', 255)->nullable();
                $table->string('status', 30)->default('active'); // active|inactive
                $table->timestamps();

                $table->unique(['store_id', 'code'], 'dept_store_code_unique');
                $table->foreign('store_id')->references('id')->on('stores')->onDelete('cascade');
            });
        }

        if (Schema::hasTable('employees') && !Schema::hasColumn('employees', 'department_id')) {
            Schema::table('employees', function (Blueprint $table) {
                $table->uuid('department_id')->nullable()->after('email')->index();
                $table->foreign('department_id')->references('id')->on('departments')->onDelete('set null');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('employees') && Schema::hasColumn('employees', 'department_id')) {
            Schema::table('employees', function (Blueprint $table) {
                $table->dropForeign(['department_id']);
                $table->dropColumn('department_id');
            });
        }
        Schema::dropIfExists('departments');
    }
};

