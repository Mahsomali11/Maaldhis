<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('stores') && Schema::hasColumn('stores', 'currency')) {
            DB::table('stores')
                ->where(function ($q) {
                    $q->whereNull('currency')
                        ->orWhere('currency', '!=', '$');
                })
                ->update(['currency' => '$']);
        }
    }

    public function down(): void
    {
        // Irreversible data normalization; no-op
    }
};

