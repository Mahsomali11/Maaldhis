<?php

namespace App\Console\Commands;

use App\Models\Store;
use App\Services\AccountingService;
use Illuminate\Console\Command;

class SeedAccountingCoa extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'accounting:seed-coa {--store= : Seed Chart of Accounts only for a specific store ID}';

    /**
     * The console command description.
     */
    protected $description = 'Idempotently seed default IFRS/GAAP Chart of Accounts and link active payment accounts for stores.';

    public function handle(AccountingService $accountingService): int
    {
        $targetStoreId = $this->option('store');

        $query = Store::query();
        if (!empty($targetStoreId)) {
            $query->where('id', $targetStoreId);
        }

        $stores = $query->get();
        if ($stores->isEmpty()) {
            $this->warn($targetStoreId ? "No store found matching ID: {$targetStoreId}" : 'No stores found to seed.');
            return $targetStoreId ? self::FAILURE : self::SUCCESS;
        }

        $totalCreated = 0;
        $totalLinked = 0;

        foreach ($stores as $store) {
            $summary = $accountingService->seedChartOfAccountsForStore($store);
            $totalCreated += $summary['accounts_created'];
            $totalLinked += $summary['payment_accounts_linked'];
            $this->line(sprintf(
                '[%s] %s (%s): created=%d, linked_payment_accounts=%d, total_coa=%d',
                $store->id,
                $store->store_name,
                $store->business_type,
                $summary['accounts_created'],
                $summary['payment_accounts_linked'],
                $summary['total_accounts']
            ));
        }

        $this->info("Done! Seeded {$stores->count()} store(s): {$totalCreated} system COA account(s) created, {$totalLinked} payment account(s) linked.");
        return self::SUCCESS;
    }
}

