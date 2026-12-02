<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('users') && !Schema::hasColumn('users', 'last_active_store_id')) {
            Schema::table('users', function (Blueprint $table) {
                $table->char('last_active_store_id', 36)->nullable()->index();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('users') && Schema::hasColumn('users', 'last_active_store_id')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropColumn('last_active_store_id');
            });
        }
    }
};
