<?php

namespace App\Console\Commands;

use App\Services\InventoryImportService;
use Illuminate\Console\Command;

class DeduplicateInventoryItems extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'inventory:deduplicate
                            {--store= : Optional target store UUID to deduplicate}
                            {--dry-run : Preview duplicate groups and merged counts without writing changes}';

    /**
     * The console command description.
     */
    protected $description = 'Safely merge stock quantities and remove duplicate inventory items per store';

    public function handle(): int
    {
        $storeId = trim((string) ($this->option('store') ?? ''));
        $dryRun = (bool) $this->option('dry-run');

        if ($dryRun) {
            $this->warn('Running in DRY-RUN mode — no database changes will be committed.');
        }

        if ($storeId !== '') {
            $res = InventoryImportService::deduplicateStoreItems($storeId, $dryRun);
            $this->info("Store {$res['store_id']}: {$res['groups_merged']} duplicate groups merged, {$res['rows_deleted']} duplicate rows removed, {$res['references_repointed']} references repointed, total items {$res['total_before']} -> {$res['total_after']}, total qty {$res['quantity_before']} -> {$res['quantity_after']}.");
            return self::SUCCESS;
        }

        $summary = InventoryImportService::deduplicateAllStores($dryRun);
        foreach ($summary['per_store'] as $sid => $res) {
            $this->line("Store {$sid}: groups={$res['groups_merged']}, deleted={$res['rows_deleted']}, refs={$res['references_repointed']}, items={$res['total_before']}->{$res['total_after']}, qty={$res['quantity_before']}->{$res['quantity_after']}");
        }
        $this->info("Completed across {$summary['stores_scanned']} stores: {$summary['groups_merged']} groups merged, {$summary['rows_deleted']} duplicate rows removed, {$summary['references_repointed']} references repointed.");

        return self::SUCCESS;
    }
}

