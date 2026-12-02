<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('system_announcements') && !Schema::hasColumn('system_announcements', 'duration_label')) {
            Schema::table('system_announcements', function (Blueprint $table) {
                $table->string('duration_label', 60)->nullable()->after('ends_at');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('system_announcements') && Schema::hasColumn('system_announcements', 'duration_label')) {
            Schema::table('system_announcements', function (Blueprint $table) {
                $table->dropColumn('duration_label');
            });
        }
    }
};

