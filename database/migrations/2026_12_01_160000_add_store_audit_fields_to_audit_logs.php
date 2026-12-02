<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('audit_logs')) {
            Schema::table('audit_logs', function (Blueprint $table) {
                if (!Schema::hasColumn('audit_logs', 'store_id')) {
                    $table->uuid('store_id')->nullable()->after('admin_user_id')->index();
                }
                if (!Schema::hasColumn('audit_logs', 'actor_name')) {
                    $table->string('actor_name')->nullable()->after('admin_user_id');
                }
                if (!Schema::hasColumn('audit_logs', 'ip_address')) {
                    $table->string('ip_address', 45)->nullable()->after('details');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('audit_logs')) {
            Schema::table('audit_logs', function (Blueprint $table) {
                $cols = array_values(array_filter([
                    Schema::hasColumn('audit_logs', 'ip_address') ? 'ip_address' : null,
                    Schema::hasColumn('audit_logs', 'actor_name') ? 'actor_name' : null,
                    Schema::hasColumn('audit_logs', 'store_id') ? 'store_id' : null,
                ]));
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};

