<?php

use App\Services\InventoryImportService;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Merge quantities and safely deduplicate existing duplicate inventory items per store.
     */
    public function up(): void
    {
        InventoryImportService::deduplicateAllStores(false);
    }

    /**
     * Reverse the migration (no-op to avoid restoring deleted duplicate rows).
     */
    public function down(): void
    {
        // Intentionally left empty; merged canonical items preserve consolidated stock balances.
    }
};

