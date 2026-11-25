<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Schema::hasTable('stores')) {
            DB::table('stores')
                ->where('has_pharmacy_module', 1)
                ->orWhereRaw('LOWER(store_name) LIKE ?', ['%pharmacy%'])
                ->orWhereRaw('LOWER(store_name) LIKE ?', ['%dispensary%'])
                ->update([
                    'business_type' => 'pharmacy',
                    'has_pharmacy_module' => 1,
                ]);
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
    }
};

