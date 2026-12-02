<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('quotations')) {
            Schema::table('quotations', function (Blueprint $table) {
                if (!Schema::hasColumn('quotations', 'doc_type')) {
                    $table->string('doc_type')->default('quote')->index()->after('quotation_no');
                }
                if (!Schema::hasColumn('quotations', 'converted_sale_id')) {
                    $table->uuid('converted_sale_id')->nullable()->index()->after('status');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('quotations')) {
            Schema::table('quotations', function (Blueprint $table) {
                if (Schema::hasColumn('quotations', 'doc_type')) {
                    $table->dropColumn('doc_type');
                }
                if (Schema::hasColumn('quotations', 'converted_sale_id')) {
                    $table->dropColumn('converted_sale_id');
                }
            });
        }
    }
};

