<?php

use App\Models\Store;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Backfill unique 5-digit system store reference codes for existing stores missing one.
     * Existing non-empty store_code values are strictly preserved.
     */
    public function up(): void
    {
        $storesMissingCode = DB::table('stores')
            ->whereNull('store_code')
            ->orWhereRaw("TRIM(store_code) = ''")
            ->orderBy('created_at')
            ->get(['id']);

        foreach ($storesMissingCode as $row) {
            DB::table('stores')
                ->where('id', $row->id)
                ->update([
                    'store_code' => Store::generateUniqueStoreCode(),
                ]);
        }
    }

    /**
     * Reverse the migration (no-op to avoid erasing assigned store reference codes).
     */
    public function down(): void
    {
        // Intentionally left empty to preserve assigned store_code values.
    }
};

