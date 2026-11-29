<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('prescription_items') && !Schema::hasColumn('prescription_items', 'dispensed_quantity')) {
            Schema::table('prescription_items', function (Blueprint $table) {
                $table->decimal('dispensed_quantity', 12, 3)->default(0)->after('quantity');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('prescription_items') && Schema::hasColumn('prescription_items', 'dispensed_quantity')) {
            Schema::table('prescription_items', function (Blueprint $table) {
                $table->dropColumn('dispensed_quantity');
            });
        }
    }
};

