<?php

namespace App\Services;

use App\Models\Category;
use App\Models\Item;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class InventoryImportService
{
    /**
     * Compute the next sequential `#NNN` item code state for a store,
     * matching the manual Inventory creation format (`#001`, `#002`, ...).
     *
     * @return array{nextNumber: int, usedCodes: array<string, true>}
     */
    public static function getNextCodeSequence(string $storeId): array
    {
        $existingCodes = DB::table('items')
            ->where('store_id', $storeId)
            ->pluck('item_code');

        $totalExisting = $existingCodes->count();
        $usedCodes = [];
        $maxNum = 0;

        foreach ($existingCodes as $code) {
            $trimmed = trim((string) ($code ?? ''));
            if ($trimmed === '') {
                continue;
            }
            $usedCodes[$trimmed] = true;
            if (preg_match('/^#(\d+)$/', $trimmed, $matches)) {
                $num = (int) $matches[1];
                if ($num > $maxNum) {
                    $maxNum = $num;
                }
            }
        }

        return [
            'nextNumber' => max($totalExisting, $maxNum) + 1,
            'usedCodes' => $usedCodes,
        ];
    }

    /**
     * Allocate the next unique `#NNN` product code.
     *
     * @param array<string, true> $usedCodes
     */
    public static function allocateNextCode(int &$nextNumber, array &$usedCodes): string
    {
        do {
            $candidate = '#' . str_pad((string) $nextNumber, 3, '0', STR_PAD_LEFT);
            $nextNumber++;
        } while (isset($usedCodes[$candidate]));

        $usedCodes[$candidate] = true;

        return $candidate;
    }

    /**
     * Bulk import inventory items for a store, auto-creating missing parent
     * categories and child sub-categories, linking sub_category_id, and
     * auto-generating unique sequential Product Codes (`#001`, ...).
     *
     * @param  array<int, array<string, mixed>>  $rawItems
     * @return array<int, Item>
     */
    public static function importBulk(string $storeId, array $rawItems): array
    {
        return DB::transaction(function () use ($storeId, $rawItems) {
            $existingCategories = Category::where('store_id', $storeId)
                ->orderBy('created_at', 'asc')
                ->get();

            /** @var array<string, Category> $parentByKey */
            $parentByKey = [];
            /** @var array<string, Category> $subByKey */
            $subByKey = [];
            /** @var array<string, Category> $categoryById */
            $categoryById = [];

            foreach ($existingCategories as $cat) {
                $categoryById[(string) $cat->id] = $cat;
                $key = mb_strtolower(trim((string) $cat->name));
                if ($key === '') {
                    continue;
                }
                if (empty($cat->parent_id)) {
                    if (!isset($parentByKey[$key])) {
                        $parentByKey[$key] = $cat;
                    }
                } else {
                    $composite = (string) $cat->parent_id . '|' . $key;
                    if (!isset($subByKey[$composite])) {
                        $subByKey[$composite] = $cat;
                    }
                }
            }

            $existingItems = Item::where('store_id', $storeId)
                ->orderBy('created_at', 'asc')
                ->orderBy('id', 'asc')
                ->lockForUpdate()
                ->get();

            /** @var array<string, array<string, mixed>> $workingById */
            $workingById = [];
            /** @var array<string, string> $itemIdByBarcode */
            $itemIdByBarcode = [];
            /** @var array<string, string> $itemIdByName */
            $itemIdByName = [];

            foreach ($existingItems as $existing) {
                $existingType = strtolower(trim((string) ($existing->type ?: 'product'))) === 'service' ? 'service' : 'product';
                $existingId = (string) $existing->id;
                $state = [
                    'id' => $existingId,
                    'store_id' => $storeId,
                    'item_code' => trim((string) ($existing->item_code ?? '')),
                    'name' => trim((string) ($existing->name ?? '')),
                    'type' => $existingType,
                    'category' => $existing->category !== null ? trim((string) $existing->category) : null,
                    'sub_category_id' => $existing->sub_category_id ? (string) $existing->sub_category_id : null,
                    'barcode' => trim((string) ($existing->barcode ?? '')),
                    'cost_price' => (float) ($existing->cost_price ?? 0),
                    'sell_price' => (float) ($existing->sell_price ?? 0),
                    'retail_price' => (float) ($existing->retail_price ?? $existing->sell_price ?? 0),
                    'quantity' => (float) ($existing->quantity ?? 0),
                    'low_stock_threshold' => (float) ($existing->low_stock_threshold ?? 5),
                    'is_active' => (bool) ($existing->is_active ?? true),
                    'image_path' => $existing->image_path,
                    'allow_decimal_qty' => (bool) ($existing->allow_decimal_qty ?? false),
                    'base_unit' => $existing->base_unit ?: 'Piece',
                    'wholesale_unit' => $existing->wholesale_unit,
                    'conversion_factor' => (float) ($existing->conversion_factor ?? 1.0),
                    'wholesale_price' => $existing->wholesale_price !== null ? (float) $existing->wholesale_price : null,
                ];
                $workingById[$existingId] = $state;
                self::indexItemState($state, $itemIdByBarcode, $itemIdByName);
            }

            $sequence = self::getNextCodeSequence($storeId);
            $nextNumber = $sequence['nextNumber'];
            $usedCodes = $sequence['usedCodes'];

            $now = now()->format('Y-m-d H:i:s');
            /** @var array<int, string> $insertOrderIds */
            $insertOrderIds = [];
            /** @var array<string, true> $dirtyUpdateIds */
            $dirtyUpdateIds = [];
            /** @var array<int, string> $orderedIds */
            $orderedIds = [];
            /** @var array<string, true> $seenOrderedIds */
            $seenOrderedIds = [];

            foreach ($rawItems as $raw) {
                if (!is_array($raw)) {
                    continue;
                }

                if (!empty($raw['store_id']) && (string) $raw['store_id'] !== $storeId) {
                    throw new \InvalidArgumentException('All imported items must belong to the target store.');
                }

                $name = trim((string) ($raw['name'] ?? $raw['Name'] ?? ''));
                if ($name === '') {
                    continue;
                }

                $rawCategory = trim((string) ($raw['category'] ?? $raw['Category'] ?? ''));
                $rawSubCategory = trim((string) (
                    $raw['sub_category_name']
                    ?? $raw['SubCategory']
                    ?? $raw['Sub-Category']
                    ?? $raw['Sub Category']
                    ?? $raw['sub_category']
                    ?? ''
                ));

                $parentCategory = null;
                if ($rawCategory !== '') {
                    $parentCategory = self::findOrCreateParentCategory($storeId, $rawCategory, $parentByKey, $categoryById);
                } elseif ($rawSubCategory !== '') {
                    // Ensure sub-category always has a parent category when Excel omits parent
                    $parentCategory = self::findOrCreateParentCategory($storeId, 'General', $parentByKey, $categoryById);
                }

                $subCategory = null;
                if ($rawSubCategory !== '' && $parentCategory !== null) {
                    $subCategory = self::findOrCreateSubCategory(
                        $storeId,
                        $parentCategory,
                        $rawSubCategory,
                        $subByKey,
                        $categoryById
                    );
                } elseif (!empty($raw['sub_category_id']) && isset($categoryById[(string) $raw['sub_category_id']])) {
                    $candidateSub = $categoryById[(string) $raw['sub_category_id']];
                    if (!empty($candidateSub->parent_id)) {
                        $subCategory = $candidateSub;
                        if ($parentCategory === null && isset($categoryById[(string) $candidateSub->parent_id])) {
                            $parentCategory = $categoryById[(string) $candidateSub->parent_id];
                        }
                    }
                }

                $rawType = strtolower(trim((string) ($raw['type'] ?? $raw['Type'] ?? 'product')));
                $type = $rawType === 'service' ? 'service' : 'product';
                $barcode = trim((string) ($raw['barcode'] ?? $raw['Barcode'] ?? ''));
                $barcodeKey = $barcode !== '' ? mb_strtolower($barcode) : '';
                $nameKey = $type . '|' . mb_strtolower($name);
                $importedQuantity = max(0.0, (float) ($raw['quantity'] ?? $raw['Quantity'] ?? 0));

                $costPrice = (float) ($raw['cost_price'] ?? $raw['CostPrice'] ?? 0);
                $sellPrice = (float) ($raw['sell_price'] ?? $raw['SellPrice'] ?? $raw['retail_price'] ?? 0);
                $retailPrice = (array_key_exists('retail_price', $raw) && $raw['retail_price'] !== '' && $raw['retail_price'] !== null)
                    ? (float) $raw['retail_price']
                    : $sellPrice;

                $matchedId = self::findMatchingItemId($barcodeKey, $nameKey, $itemIdByBarcode, $itemIdByName);
                if ($matchedId !== null && isset($workingById[$matchedId])) {
                    $workingById[$matchedId]['quantity'] = (float) $workingById[$matchedId]['quantity'] + $importedQuantity;
                    if ($parentCategory !== null) {
                        $workingById[$matchedId]['category'] = $parentCategory->name;
                    }
                    if ($subCategory !== null) {
                        $workingById[$matchedId]['sub_category_id'] = (string) $subCategory->id;
                    }
                    if ($workingById[$matchedId]['barcode'] === '' && $barcode !== '') {
                        $workingById[$matchedId]['barcode'] = $barcode;
                        $itemIdByBarcode[$barcodeKey] = $matchedId;
                    }
                    if ($workingById[$matchedId]['item_code'] === '') {
                        $workingById[$matchedId]['item_code'] = self::allocateNextCode($nextNumber, $usedCodes);
                    }
                    if ((float) $workingById[$matchedId]['cost_price'] <= 0 && $costPrice > 0) {
                        $workingById[$matchedId]['cost_price'] = $costPrice;
                    }
                    if ((float) $workingById[$matchedId]['sell_price'] <= 0 && $sellPrice > 0) {
                        $workingById[$matchedId]['sell_price'] = $sellPrice;
                        $workingById[$matchedId]['retail_price'] = $retailPrice > 0 ? $retailPrice : $sellPrice;
                    }
                    $workingById[$matchedId]['updated_at'] = $now;

                    if (!in_array($matchedId, $insertOrderIds, true)) {
                        $dirtyUpdateIds[$matchedId] = true;
                    }
                    if (!isset($seenOrderedIds[$matchedId])) {
                        $orderedIds[] = $matchedId;
                        $seenOrderedIds[$matchedId] = true;
                    }
                    continue;
                }

                $explicitCode = trim((string) (
                    $raw['item_code']
                    ?? $raw['code']
                    ?? $raw['Code']
                    ?? $raw['ItemCode']
                    ?? $raw['sku']
                    ?? $raw['SKU']
                    ?? ''
                ));

                if ($explicitCode !== '' && !isset($usedCodes[$explicitCode])) {
                    $itemCode = $explicitCode;
                    $usedCodes[$itemCode] = true;
                } else {
                    $itemCode = self::allocateNextCode($nextNumber, $usedCodes);
                }

                $lowStock = 5.0;
                if (array_key_exists('low_stock_threshold', $raw) && $raw['low_stock_threshold'] !== '' && $raw['low_stock_threshold'] !== null) {
                    $lowStock = (float) $raw['low_stock_threshold'];
                } elseif (array_key_exists('LowStockThreshold', $raw) && $raw['LowStockThreshold'] !== '' && $raw['LowStockThreshold'] !== null) {
                    $lowStock = (float) $raw['LowStockThreshold'];
                }

                $conversionFactor = isset($raw['conversion_factor']) && (float) $raw['conversion_factor'] > 0
                    ? (float) $raw['conversion_factor']
                    : 1.000;

                $wholesalePrice = (array_key_exists('wholesale_price', $raw) && $raw['wholesale_price'] !== '' && $raw['wholesale_price'] !== null)
                    ? (float) $raw['wholesale_price']
                    : null;

                $id = !empty($raw['id']) ? (string) $raw['id'] : (string) Str::uuid();
                if (isset($workingById[$id])) {
                    $id = (string) Str::uuid();
                }

                $newState = [
                    'id' => $id,
                    'store_id' => $storeId,
                    'item_code' => $itemCode,
                    'name' => $name,
                    'type' => $type,
                    'category' => $parentCategory ? $parentCategory->name : null,
                    'sub_category_id' => $subCategory ? (string) $subCategory->id : null,
                    'barcode' => $barcode,
                    'cost_price' => $costPrice,
                    'sell_price' => $sellPrice,
                    'retail_price' => $retailPrice,
                    'quantity' => $importedQuantity,
                    'low_stock_threshold' => $lowStock,
                    'is_active' => array_key_exists('is_active', $raw) ? (bool) $raw['is_active'] : true,
                    'image_path' => !empty($raw['image_path']) ? (string) $raw['image_path'] : null,
                    'allow_decimal_qty' => isset($raw['allow_decimal_qty']) ? (bool) $raw['allow_decimal_qty'] : false,
                    'base_unit' => !empty($raw['base_unit']) ? trim((string) $raw['base_unit']) : 'Piece',
                    'wholesale_unit' => !empty($raw['wholesale_unit']) ? trim((string) $raw['wholesale_unit']) : null,
                    'conversion_factor' => $conversionFactor,
                    'wholesale_price' => $wholesalePrice,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];

                $workingById[$id] = $newState;
                self::indexItemState($newState, $itemIdByBarcode, $itemIdByName);
                $insertOrderIds[] = $id;
                $orderedIds[] = $id;
                $seenOrderedIds[$id] = true;
            }

            if (empty($orderedIds)) {
                return [];
            }

            if (!empty($insertOrderIds)) {
                $rowsToInsert = array_map(fn (string $id) => $workingById[$id], $insertOrderIds);
                foreach (array_chunk($rowsToInsert, 250) as $chunk) {
                    Item::insert($chunk);
                }
            }

            foreach (array_keys($dirtyUpdateIds) as $id) {
                $state = $workingById[$id];
                Item::where('id', $id)
                    ->where('store_id', $storeId)
                    ->update([
                        'item_code' => $state['item_code'],
                        'category' => $state['category'],
                        'sub_category_id' => $state['sub_category_id'],
                        'barcode' => $state['barcode'],
                        'cost_price' => $state['cost_price'],
                        'sell_price' => $state['sell_price'],
                        'retail_price' => $state['retail_price'],
                        'quantity' => $state['quantity'],
                        'updated_at' => $now,
                    ]);
            }

            $persistedById = Item::with(['subCategory:id,store_id,name,parent_id'])
                ->where('store_id', $storeId)
                ->whereIn('id', $orderedIds)
                ->get()
                ->keyBy('id');

            $ordered = [];
            foreach ($orderedIds as $id) {
                if (isset($persistedById[$id])) {
                    $ordered[] = $persistedById[$id];
                }
            }

            return $ordered;
        });
    }

    /**
     * Index an item's barcode and typed name keys for O(1) duplicate lookup within a store.
     *
     * @param array<string, mixed> $state
     * @param array<string, string> $itemIdByBarcode
     * @param array<string, string> $itemIdByName
     */
    protected static function indexItemState(
        array $state,
        array &$itemIdByBarcode,
        array &$itemIdByName
    ): void {
        $id = (string) ($state['id'] ?? '');
        if ($id === '') {
            return;
        }

        $barcodeKey = mb_strtolower(trim((string) ($state['barcode'] ?? '')));
        if ($barcodeKey !== '' && !isset($itemIdByBarcode[$barcodeKey])) {
            $itemIdByBarcode[$barcodeKey] = $id;
        }

        $type = strtolower(trim((string) ($state['type'] ?? 'product'))) === 'service' ? 'service' : 'product';
        $nameKey = $type . '|' . mb_strtolower(trim((string) ($state['name'] ?? '')));
        if ($nameKey !== ($type . '|') && !isset($itemIdByName[$nameKey])) {
            $itemIdByName[$nameKey] = $id;
        }
    }

    /**
     * Match an existing item in the same store by non-empty barcode first,
     * falling back to case-insensitive name (scoped by item type).
     *
     * @param array<string, string> $itemIdByBarcode
     * @param array<string, string> $itemIdByName
     */
    protected static function findMatchingItemId(
        string $barcodeKey,
        string $nameKey,
        array $itemIdByBarcode,
        array $itemIdByName
    ): ?string {
        if ($barcodeKey !== '' && isset($itemIdByBarcode[$barcodeKey])) {
            return $itemIdByBarcode[$barcodeKey];
        }

        if (isset($itemIdByName[$nameKey])) {
            return $itemIdByName[$nameKey];
        }

        return null;
    }

    /**
     * Find an existing top-level category for the store (case-insensitive) or create one.
     *
     * @param array<string, Category> $parentByKey
     * @param array<string, Category> $categoryById
     */
    protected static function findOrCreateParentCategory(
        string $storeId,
        string $name,
        array &$parentByKey,
        array &$categoryById
    ): Category {
        $trimmed = trim($name);
        $key = mb_strtolower($trimmed);

        if (isset($parentByKey[$key])) {
            return $parentByKey[$key];
        }

        $created = Category::create([
            'store_id' => $storeId,
            'name' => $trimmed,
            'description' => null,
            'parent_id' => null,
        ]);

        $parentByKey[$key] = $created;
        $categoryById[(string) $created->id] = $created;

        return $created;
    }

    /**
     * Find an existing sub-category under the given parent category or create one.
     *
     * @param array<string, Category> $subByKey
     * @param array<string, Category> $categoryById
     */
    protected static function findOrCreateSubCategory(
        string $storeId,
        Category $parentCategory,
        string $name,
        array &$subByKey,
        array &$categoryById
    ): Category {
        $trimmed = trim($name);
        $composite = (string) $parentCategory->id . '|' . mb_strtolower($trimmed);

        if (isset($subByKey[$composite])) {
            return $subByKey[$composite];
        }

        $created = Category::create([
            'store_id' => $storeId,
            'name' => $trimmed,
            'description' => null,
            'parent_id' => $parentCategory->id,
        ]);

        $subByKey[$composite] = $created;
        $categoryById[(string) $created->id] = $created;

        return $created;
    }

    /**
     * Deduplicate existing inventory items across all stores having items.
     *
     * @return array{stores_scanned:int,groups_merged:int,rows_deleted:int,references_repointed:int,per_store:array<string,array<string,mixed>>}
     */
    public static function deduplicateAllStores(bool $dryRun = false): array
    {
        $storeIds = DB::table('items')
            ->select('store_id')
            ->distinct()
            ->pluck('store_id')
            ->filter()
            ->map(fn ($id) => (string) $id)
            ->values()
            ->all();

        $summary = [
            'stores_scanned' => count($storeIds),
            'groups_merged' => 0,
            'rows_deleted' => 0,
            'references_repointed' => 0,
            'per_store' => [],
        ];

        foreach ($storeIds as $storeId) {
            $storeResult = self::deduplicateStoreItems($storeId, $dryRun);
            $summary['groups_merged'] += $storeResult['groups_merged'];
            $summary['rows_deleted'] += $storeResult['rows_deleted'];
            $summary['references_repointed'] += $storeResult['references_repointed'];
            $summary['per_store'][$storeId] = $storeResult;
        }

        return $summary;
    }

    /**
     * Safely consolidate duplicate inventory items within a single store:
     * matches duplicates by non-empty barcode or normalized case-insensitive (type, name),
     * merges stock quantities and best valid code/category/sub-category metadata into one
     * canonical record, repoints historical item references before deletion, and removes
     * redundant duplicate rows.
     *
     * @return array{store_id:string,total_before:int,total_after:int,groups_merged:int,rows_deleted:int,references_repointed:int,quantity_before:float,quantity_after:float}
     */
    public static function deduplicateStoreItems(string $storeId, bool $dryRun = false): array
    {
        return DB::transaction(function () use ($storeId, $dryRun) {
            $items = DB::table('items')
                ->where('store_id', $storeId)
                ->orderBy('created_at', 'asc')
                ->orderBy('id', 'asc')
                ->lockForUpdate()
                ->get()
                ->all();

            $totalBefore = count($items);
            $qtyBefore = 0.0;
            foreach ($items as $it) {
                $qtyBefore += (float) ($it->quantity ?? 0);
            }

            if ($totalBefore <= 1) {
                return [
                    'store_id' => $storeId,
                    'total_before' => $totalBefore,
                    'total_after' => $totalBefore,
                    'groups_merged' => 0,
                    'rows_deleted' => 0,
                    'references_repointed' => 0,
                    'quantity_before' => $qtyBefore,
                    'quantity_after' => $qtyBefore,
                ];
            }

            $validSubCategories = DB::table('categories')
                ->where('store_id', $storeId)
                ->whereNotNull('parent_id')
                ->get(['id', 'parent_id', 'name'])
                ->keyBy('id')
                ->all();

            $parentNamesById = DB::table('categories')
                ->where('store_id', $storeId)
                ->whereNull('parent_id')
                ->pluck('name', 'id')
                ->all();

            $allIds = array_map(fn ($it) => (string) $it->id, $items);
            $referencedIds = self::collectReferencedItemIds($allIds);
            $groups = self::buildDuplicateItemGroups($items);

            $sequence = self::getNextCodeSequence($storeId);
            $nextNumber = $sequence['nextNumber'];
            $usedCodes = $sequence['usedCodes'];

            $groupsMerged = 0;
            $rowsDeleted = 0;
            $refsRepointed = 0;
            $now = now()->format('Y-m-d H:i:s');

            foreach ($groups as $group) {
                if (count($group) <= 1) {
                    continue;
                }

                $groupsMerged++;
                $canonical = self::selectCanonicalItem($group, $validSubCategories, $referencedIds);
                $canonicalId = (string) $canonical->id;
                $merged = self::buildMergedItemAttributes(
                    $group,
                    $canonical,
                    $validSubCategories,
                    $parentNamesById,
                    $nextNumber,
                    $usedCodes
                );

                $duplicateIds = [];
                foreach ($group as $member) {
                    if ((string) $member->id !== $canonicalId) {
                        $duplicateIds[] = (string) $member->id;
                    }
                }

                if ($dryRun) {
                    $rowsDeleted += count($duplicateIds);
                    continue;
                }

                $refsRepointed += self::repointItemReferences($duplicateIds, $canonicalId);

                DB::table('items')
                    ->where('store_id', $storeId)
                    ->where('id', $canonicalId)
                    ->update([
                        'item_code' => $merged['item_code'],
                        'category' => $merged['category'],
                        'sub_category_id' => $merged['sub_category_id'],
                        'barcode' => $merged['barcode'],
                        'cost_price' => $merged['cost_price'],
                        'sell_price' => $merged['sell_price'],
                        'retail_price' => $merged['retail_price'],
                        'wholesale_price' => $merged['wholesale_price'],
                        'wholesale_unit' => $merged['wholesale_unit'],
                        'base_unit' => $merged['base_unit'],
                        'conversion_factor' => $merged['conversion_factor'],
                        'allow_decimal_qty' => $merged['allow_decimal_qty'],
                        'image_path' => $merged['image_path'],
                        'is_active' => $merged['is_active'],
                        'quantity' => $merged['quantity'],
                        'updated_at' => $now,
                    ]);

                $deleted = DB::table('items')
                    ->where('store_id', $storeId)
                    ->whereIn('id', $duplicateIds)
                    ->delete();

                $rowsDeleted += $deleted;
            }

            $qtyAfter = $dryRun
                ? $qtyBefore
                : (float) DB::table('items')->where('store_id', $storeId)->sum('quantity');

            return [
                'store_id' => $storeId,
                'total_before' => $totalBefore,
                'total_after' => $totalBefore - $rowsDeleted,
                'groups_merged' => $groupsMerged,
                'rows_deleted' => $rowsDeleted,
                'references_repointed' => $refsRepointed,
                'quantity_before' => $qtyBefore,
                'quantity_after' => $qtyAfter,
            ];
        });
    }

    /**
     * Partition store items into connected components matching by non-empty barcode
     * or normalized case-insensitive (type, name).
     *
     * @param  array<int, object>  $items
     * @return array<int, array<int, object>>
     */
    protected static function buildDuplicateItemGroups(array $items): array
    {
        $n = count($items);
        $parent = range(0, $n - 1);

        $find = function (int $x) use (&$parent): int {
            while ($parent[$x] !== $x) {
                $parent[$x] = $parent[$parent[$x]];
                $x = $parent[$x];
            }
            return $x;
        };

        $union = function (int $a, int $b) use (&$parent, $find): void {
            $ra = $find($a);
            $rb = $find($b);
            if ($ra !== $rb) {
                // Keep smaller index (earlier created_at) as representative
                if ($ra < $rb) {
                    $parent[$rb] = $ra;
                } else {
                    $parent[$ra] = $rb;
                }
            }
        };

        $firstByBarcode = [];
        $firstByName = [];

        foreach ($items as $idx => $item) {
            $type = strtolower(trim((string) ($item->type ?? 'product'))) === 'service' ? 'service' : 'product';
            $barcode = mb_strtolower(trim((string) ($item->barcode ?? '')));
            if ($barcode !== '') {
                $bKey = $type . '|' . $barcode;
                if (isset($firstByBarcode[$bKey])) {
                    $union($firstByBarcode[$bKey], $idx);
                } else {
                    $firstByBarcode[$bKey] = $idx;
                }
            }

            $name = mb_strtolower(trim((string) ($item->name ?? '')));
            if ($name !== '') {
                $nKey = $type . '|' . $name;
                if (isset($firstByName[$nKey])) {
                    $union($firstByName[$nKey], $idx);
                } else {
                    $firstByName[$nKey] = $idx;
                }
            }
        }

        $grouped = [];
        foreach ($items as $idx => $item) {
            $grouped[$find($idx)][] = $item;
        }

        return array_values($grouped);
    }

    /**
     * Collect item IDs currently referenced by transactional line-item tables.
     *
     * @param  array<int, string>  $itemIds
     * @return array<string, true>
     */
    protected static function collectReferencedItemIds(array $itemIds): array
    {
        if (empty($itemIds)) {
            return [];
        }

        $referenced = [];
        $schema = DB::getSchemaBuilder();
        foreach (['sale_items', 'purchase_items', 'return_items', 'stock_transfer_items'] as $table) {
            if (!$schema->hasTable($table)) {
                continue;
            }
            foreach (array_chunk($itemIds, 500) as $chunk) {
                $hits = DB::table($table)->whereIn('item_id', $chunk)->distinct()->pluck('item_id');
                foreach ($hits as $hitId) {
                    $referenced[(string) $hitId] = true;
                }
            }
        }

        return $referenced;
    }

    /**
     * Choose the cleanest canonical item inside a duplicate group:
     * prefers rows having valid code + sub-category linkage, then existing FK references,
     * breaking ties by earliest creation order.
     *
     * @param  array<int, object>  $group
     * @param  array<string, object>  $validSubCategories
     * @param  array<string, true>  $referencedIds
     */
    protected static function selectCanonicalItem(array $group, array $validSubCategories, array $referencedIds): object
    {
        $best = $group[0];
        $bestScore = -1;

        foreach ($group as $idx => $candidate) {
            $hasCode = trim((string) ($candidate->item_code ?? '')) !== '';
            $subId = (string) ($candidate->sub_category_id ?? '');
            $hasValidSub = $subId !== '' && isset($validSubCategories[$subId]);
            $isReferenced = isset($referencedIds[(string) $candidate->id]);

            $score = ($hasCode ? 4 : 0) + ($hasValidSub ? 2 : 0) + ($isReferenced ? 1 : 0);
            if ($score > $bestScore) {
                $bestScore = $score;
                $best = $candidate;
            }
        }

        return $best;
    }

    /**
     * Merge quantities and coalesce non-empty product metadata across all duplicate records.
     *
     * @param  array<int, object>  $group
     * @param  array<string, object>  $validSubCategories
     * @param  array<string, string>  $parentNamesById
     * @param  array<string, true>  $usedCodes
     * @return array<string, mixed>
     */
    protected static function buildMergedItemAttributes(
        array $group,
        object $canonical,
        array $validSubCategories,
        array $parentNamesById,
        int &$nextNumber,
        array &$usedCodes
    ): array {
        $totalQuantity = 0.0;
        $allowDecimal = false;
        $isActive = false;

        foreach ($group as $member) {
            $totalQuantity += (float) ($member->quantity ?? 0);
            $allowDecimal = $allowDecimal || (bool) ($member->allow_decimal_qty ?? false);
            $isActive = $isActive || (bool) ($member->is_active ?? false);
        }

        $ordered = array_merge([$canonical], array_values(array_filter($group, fn ($m) => (string) $m->id !== (string) $canonical->id)));

        $pickString = function (string $field) use ($ordered): string {
            foreach ($ordered as $row) {
                $val = trim((string) ($row->{$field} ?? ''));
                if ($val !== '') {
                    return $val;
                }
            }
            return '';
        };

        $pickPositive = function (string $field, float $default = 0.0) use ($ordered): float {
            foreach ($ordered as $row) {
                $val = (float) ($row->{$field} ?? 0);
                if ($val > 0) {
                    return $val;
                }
            }
            return $default;
        };

        $itemCode = $pickString('item_code');
        if ($itemCode === '') {
            $itemCode = self::allocateNextCode($nextNumber, $usedCodes);
        }

        $subCategoryId = null;
        foreach ($ordered as $row) {
            $candSub = trim((string) ($row->sub_category_id ?? ''));
            if ($candSub !== '' && isset($validSubCategories[$candSub])) {
                $subCategoryId = $candSub;
                break;
            }
        }

        $category = $pickString('category');
        if ($category === '' && $subCategoryId !== null) {
            $parentId = (string) ($validSubCategories[$subCategoryId]->parent_id ?? '');
            if ($parentId !== '' && isset($parentNamesById[$parentId])) {
                $category = (string) $parentNamesById[$parentId];
            }
        }

        $sellPrice = $pickPositive('sell_price', (float) ($canonical->sell_price ?? 0));
        $retailPrice = $pickPositive('retail_price', $sellPrice);

        $wholesalePrice = null;
        foreach ($ordered as $row) {
            if ($row->wholesale_price !== null && (float) $row->wholesale_price >= 0) {
                $wholesalePrice = (float) $row->wholesale_price;
                break;
            }
        }

        $wholesaleUnit = $pickString('wholesale_unit');
        $imagePath = $pickString('image_path');

        $baseUnit = 'Piece';
        foreach ($ordered as $row) {
            $u = trim((string) ($row->base_unit ?? ''));
            if ($u !== '' && strcasecmp($u, 'Piece') !== 0) {
                $baseUnit = $u;
                break;
            }
            if ($u !== '') {
                $baseUnit = $u;
            }
        }

        $conversionFactor = 1.0;
        foreach ($ordered as $row) {
            $cf = (float) ($row->conversion_factor ?? 1.0);
            if ($cf > 1.0) {
                $conversionFactor = $cf;
                break;
            }
            if ($cf > 0) {
                $conversionFactor = $cf;
            }
        }

        return [
            'item_code' => $itemCode,
            'category' => $category !== '' ? $category : null,
            'sub_category_id' => $subCategoryId,
            'barcode' => $pickString('barcode'),
            'cost_price' => $pickPositive('cost_price', (float) ($canonical->cost_price ?? 0)),
            'sell_price' => $sellPrice,
            'retail_price' => $retailPrice,
            'wholesale_price' => $wholesalePrice,
            'wholesale_unit' => $wholesaleUnit !== '' ? $wholesaleUnit : null,
            'base_unit' => $baseUnit,
            'conversion_factor' => $conversionFactor,
            'allow_decimal_qty' => $allowDecimal,
            'image_path' => $imagePath !== '' ? $imagePath : null,
            'is_active' => $isActive,
            'quantity' => $totalQuantity,
        ];
    }

    /**
     * Re-point all line-item foreign keys from deleted duplicate item IDs to the canonical ID
     * prior to deletion so cascading constraints never drop historical records.
     *
     * @param  array<int, string>  $duplicateIds
     */
    protected static function repointItemReferences(array $duplicateIds, string $canonicalId): int
    {
        if (empty($duplicateIds)) {
            return 0;
        }

        $updated = 0;
        $schema = DB::getSchemaBuilder();
        foreach (['sale_items', 'purchase_items', 'return_items', 'stock_transfer_items'] as $table) {
            if (!$schema->hasTable($table)) {
                continue;
            }
            $updated += DB::table($table)
                ->whereIn('item_id', $duplicateIds)
                ->update(['item_id' => $canonicalId]);
        }

        return $updated;
    }
}

