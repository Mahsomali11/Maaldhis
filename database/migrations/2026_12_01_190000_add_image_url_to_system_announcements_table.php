<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('system_announcements') && !Schema::hasColumn('system_announcements', 'image_url')) {
            Schema::table('system_announcements', function (Blueprint $table) {
                $table->longText('image_url')->nullable()->after('message');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('system_announcements') && Schema::hasColumn('system_announcements', 'image_url')) {
            Schema::table('system_announcements', function (Blueprint $table) {
                $table->dropColumn('image_url');
            });
        }
    }
};
