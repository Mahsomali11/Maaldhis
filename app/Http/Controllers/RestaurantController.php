<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Item;
use App\Models\PaymentAccount;
use App\Models\RestaurantMenuCategory;
use App\Models\RestaurantMenuItem;
use App\Models\RestaurantNotification;
use App\Models\RestaurantOrder;
use App\Models\RestaurantOrderItem;
use App\Models\RestaurantOrderPayment;
use App\Models\RestaurantTable;
use App\Models\RestaurantWastageLog;
use App\Models\RestaurantZone;
use App\Models\Sale;
use App\Models\Store;
use App\Services\AccountingService;
use App\Support\StoreAccessHelper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response as InertiaResponse;

/**
 * Full Restaurant Pro controller strictly isolated by store_id.
 */
class RestaurantController extends Controller
{
    private function resolveRestaurantStore(Request $request): ?Store
    {
        $store = StoreAccessHelper::resolveActiveStore($request);
        if (!$store) {
            return null;
        }
        return $store;
    }

    public function dashboard(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) {
            return response()->json(['error' => 'Active store not found'], 404);
        }

        $today = now()->toDateString();
        $todayOrders = RestaurantOrder::where('store_id', $store->id)
            ->whereDate('created_at', $today)
            ->where('status', '!=', 'Voided')
            ->get();

        $paidToday = $todayOrders->where('status', 'Paid');
        $openOrders = RestaurantOrder::with('items')
            ->where('store_id', $store->id)
            ->whereIn('status', ['Pending', 'Preparing', 'Ready', 'Served'])
            ->orderByDesc('created_at')
            ->limit(25)
            ->get();

        $tables = RestaurantTable::where('store_id', $store->id)->get();
        $wastageToday = RestaurantWastageLog::where('store_id', $store->id)
            ->whereDate('logged_at', $today)
            ->sum('total_loss');

        return response()->json([
            'store_id' => $store->id,
            'today_revenue' => round((float) $paidToday->sum('total'), 2),
            'today_orders_count' => $todayOrders->count(),
            'open_orders_count' => $openOrders->count(),
            'kitchen_pending_count' => $openOrders->whereIn('status', ['Pending', 'Preparing'])->count(),
            'tables_total' => $tables->count(),
            'tables_occupied' => $tables->where('status', 'Occupied')->count(),
            'tables_available' => $tables->where('status', 'Available')->count(),
            'today_wastage_loss' => round((float) $wastageToday, 2),
            'open_orders' => $openOrders,
        ]);
    }

    // ========================
    // ZONES & TABLES (FLOOR)
    // ========================

    public function floorIndex(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $zones = RestaurantZone::where('store_id', $store->id)
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        $tables = RestaurantTable::with(['zone:id,name', 'activeOrder.items'])
            ->where('store_id', $store->id)
            ->orderBy('table_number')
            ->get();

        return response()->json([
            'zones' => $zones,
            'tables' => $tables,
        ]);
    }

    public function saveZone(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'id' => 'nullable|uuid',
            'name' => 'required|string|max:120',
            'description' => 'nullable|string|max:255',
            'sort_order' => 'nullable|integer',
        ]);

        if (!empty($validated['id'])) {
            $zone = RestaurantZone::where('store_id', $store->id)->findOrFail($validated['id']);
            $zone->update([
                'name' => trim($validated['name']),
                'description' => $validated['description'] ?? null,
                'sort_order' => $validated['sort_order'] ?? $zone->sort_order,
            ]);
        } else {
            $zone = RestaurantZone::create([
                'store_id' => $store->id,
                'name' => trim($validated['name']),
                'description' => $validated['description'] ?? null,
                'sort_order' => $validated['sort_order'] ?? 0,
            ]);
        }

        return response()->json(['zone' => $zone], 201);
    }

    public function saveTable(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'id' => 'nullable|uuid',
            'zone_id' => 'nullable|uuid',
            'table_number' => 'required|string|max:60',
            'capacity' => 'required|integer|min:1|max:50',
            'status' => 'nullable|in:Available,Occupied,Reserved,Cleaning',
            'notes' => 'nullable|string|max:255',
        ]);

        if (!empty($validated['zone_id'])) {
            RestaurantZone::where('store_id', $store->id)->findOrFail($validated['zone_id']);
        }

        if (!empty($validated['id'])) {
            $table = RestaurantTable::where('store_id', $store->id)->findOrFail($validated['id']);
            $table->update([
                'zone_id' => $validated['zone_id'] ?? null,
                'table_number' => trim($validated['table_number']),
                'capacity' => $validated['capacity'],
                'status' => $validated['status'] ?? $table->status,
                'notes' => $validated['notes'] ?? null,
            ]);
        } else {
            $table = RestaurantTable::create([
                'store_id' => $store->id,
                'zone_id' => $validated['zone_id'] ?? null,
                'table_number' => trim($validated['table_number']),
                'capacity' => $validated['capacity'],
                'status' => $validated['status'] ?? 'Available',
                'notes' => $validated['notes'] ?? null,
            ]);
        }

        return response()->json(['table' => $table->load('zone:id,name')], 201);
    }

    public function updateTableStatus(Request $request, string $id): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'status' => 'required|in:Available,Occupied,Reserved,Cleaning',
        ]);

        $table = RestaurantTable::where('store_id', $store->id)->findOrFail($id);
        $updates = ['status' => $validated['status']];
        if ($validated['status'] === 'Available') {
            $updates['active_order_id'] = null;
        }
        $table->update($updates);

        return response()->json(['table' => $table->fresh()]);
    }

    public function transferTable(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'order_id' => 'required|uuid',
            'target_table_id' => 'required|uuid',
        ]);

        return DB::transaction(function () use ($store, $validated) {
            $order = RestaurantOrder::where('store_id', $store->id)->findOrFail($validated['order_id']);
            $target = RestaurantTable::where('store_id', $store->id)->findOrFail($validated['target_table_id']);

            if ($order->table_id) {
                RestaurantTable::where('store_id', $store->id)
                    ->where('id', $order->table_id)
                    ->update(['status' => 'Available', 'active_order_id' => null]);
            }

            $order->update([
                'table_id' => $target->id,
                'table_label' => $target->table_number,
                'order_type' => 'dine_in',
            ]);

            $target->update([
                'status' => 'Occupied',
                'active_order_id' => $order->id,
            ]);

            return response()->json(['success' => true, 'order' => $order->fresh('items')]);
        });
    }

    // ========================
    // MENU & COMBOS
    // ========================

    public function menuIndex(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $categories = RestaurantMenuCategory::where('store_id', $store->id)
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        $items = RestaurantMenuItem::where('store_id', $store->id)
            ->orderBy('name')
            ->get();

        return response()->json([
            'categories' => $categories,
            'items' => $items,
        ]);
    }

    public function saveCategory(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'id' => 'nullable|uuid',
            'name' => 'required|string|max:120',
            'sort_order' => 'nullable|integer',
        ]);

        if (!empty($validated['id'])) {
            $cat = RestaurantMenuCategory::where('store_id', $store->id)->findOrFail($validated['id']);
            $cat->update([
                'name' => trim($validated['name']),
                'sort_order' => $validated['sort_order'] ?? $cat->sort_order,
            ]);
        } else {
            $cat = RestaurantMenuCategory::create([
                'store_id' => $store->id,
                'name' => trim($validated['name']),
                'sort_order' => $validated['sort_order'] ?? 0,
            ]);
        }

        return response()->json(['category' => $cat], 201);
    }

    public function saveMenuItem(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'id' => 'nullable|uuid',
            'category_id' => 'nullable|uuid',
            'name' => 'required|string|max:180',
            'sku' => 'nullable|string|max:80',
            'image_url' => 'nullable|string|max:500',
            'price' => 'required|numeric|min:0',
            'cost_price' => 'nullable|numeric|min:0',
            'daily_portion_limit' => 'nullable|integer|min:0',
            'remaining_portions' => 'nullable|integer|min:0',
            'is_combo' => 'nullable|boolean',
            'combo_items' => 'nullable|array',
            'modifiers' => 'nullable|array',
            'recipe_items' => 'nullable|array',
            'is_available' => 'nullable|boolean',
            'description' => 'nullable|string|max:1000',
        ]);

        if (!empty($validated['category_id'])) {
            RestaurantMenuCategory::where('store_id', $store->id)->findOrFail($validated['category_id']);
        }

        $dailyLimit = array_key_exists('daily_portion_limit', $validated) && $validated['daily_portion_limit'] !== null
            ? (int) $validated['daily_portion_limit']
            : null;
        $remainingPortions = array_key_exists('remaining_portions', $validated) && $validated['remaining_portions'] !== null
            ? (int) $validated['remaining_portions']
            : $dailyLimit;

        $payload = [
            'category_id' => $validated['category_id'] ?? null,
            'name' => trim($validated['name']),
            'sku' => trim((string) ($validated['sku'] ?? '')) ?: null,
            'image_url' => trim((string) ($validated['image_url'] ?? '')) ?: null,
            'price' => round((float) $validated['price'], 2),
            'cost_price' => round((float) ($validated['cost_price'] ?? 0), 2),
            'daily_portion_limit' => $dailyLimit,
            'remaining_portions' => $remainingPortions,
            'is_combo' => (bool) ($validated['is_combo'] ?? false),
            'combo_items' => $validated['combo_items'] ?? [],
            'modifiers' => $validated['modifiers'] ?? [],
            'recipe_items' => $validated['recipe_items'] ?? [],
            'is_available' => array_key_exists('is_available', $validated) ? (bool) $validated['is_available'] : true,
            'description' => $validated['description'] ?? null,
        ];

        if (!empty($validated['id'])) {
            $item = RestaurantMenuItem::where('store_id', $store->id)->findOrFail($validated['id']);
            $item->update($payload);
        } else {
            $item = RestaurantMenuItem::create(array_merge(['store_id' => $store->id], $payload));
        }

        return response()->json(['item' => $item], 201);
    }

    public function toggleAvailability(Request $request, string $id): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $item = RestaurantMenuItem::where('store_id', $store->id)->findOrFail($id);
        $item->update(['is_available' => !$item->is_available]);

        return response()->json(['item' => $item]);
    }

    public function deleteMenuItem(Request $request, string $id): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        RestaurantMenuItem::where('store_id', $store->id)->findOrFail($id)->delete();
        return response()->json(['deleted' => true]);
    }

    public function updateMenuPortions(Request $request, string $id): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'is_available' => 'nullable|boolean',
            'daily_portion_limit' => 'nullable|integer|min:0',
            'remaining_portions' => 'nullable|integer|min:0',
            'reset_to_daily_limit' => 'nullable|boolean',
        ]);

        $item = RestaurantMenuItem::where('store_id', $store->id)->findOrFail($id);
        $updates = [];

        if (array_key_exists('daily_portion_limit', $validated)) {
            $updates['daily_portion_limit'] = $validated['daily_portion_limit'];
        }
        if (!empty($validated['reset_to_daily_limit']) && $item->daily_portion_limit !== null) {
            $updates['remaining_portions'] = $item->daily_portion_limit;
            $updates['is_available'] = $item->daily_portion_limit > 0;
        } elseif (array_key_exists('remaining_portions', $validated)) {
            $updates['remaining_portions'] = $validated['remaining_portions'];
            if ($validated['remaining_portions'] !== null && $validated['remaining_portions'] <= 0) {
                $updates['is_available'] = false;
            } elseif ($validated['remaining_portions'] !== null && $validated['remaining_portions'] > 0 && !array_key_exists('is_available', $validated)) {
                $updates['is_available'] = true;
            }
        }
        if (array_key_exists('is_available', $validated)) {
            $updates['is_available'] = (bool) $validated['is_available'];
        }

        $item->update($updates);

        return response()->json(['item' => $item->fresh()]);
    }

    // ========================
    // ORDERS, KOT & CHECKOUT
    // ========================

    public function ordersIndex(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $status = $request->query('status');
        $query = RestaurantOrder::with(['items', 'payments'])
            ->where('store_id', $store->id)
            ->orderByDesc('is_rush')
            ->orderByDesc('created_at');

        if ($status && $status !== 'all') {
            $query->where('status', $status);
        }

        return response()->json([
            'orders' => $query->limit(200)->get(),
        ]);
    }

    public function storeOrder(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'order_type' => 'required|in:dine_in,takeaway,delivery',
            'table_id' => 'nullable|uuid',
            'customer_id' => 'nullable|uuid',
            'customer_name' => 'nullable|string|max:150',
            'customer_phone' => 'nullable|string|max:60',
            'delivery_address' => 'nullable|string|max:500',
            'discount' => 'nullable|numeric|min:0',
            'tax' => 'nullable|numeric|min:0',
            'split_count' => 'nullable|integer|min:1|max:20',
            'split_mode' => 'nullable|string|max:30',
            'is_rush' => 'nullable|boolean',
            'notes' => 'nullable|string|max:1000',
            'items' => 'required|array|min:1',
            'items.*.menu_item_id' => 'nullable|uuid',
            'items.*.item_name' => 'required|string|max:180',
            'items.*.quantity' => 'required|numeric|min:0.01',
            'items.*.unit_price' => 'required|numeric|min:0',
            'items.*.unit_cost' => 'nullable|numeric|min:0',
            'items.*.seat_number' => 'nullable|integer|min:1|max:20',
            'items.*.modifiers' => 'nullable|array',
            'items.*.cooking_notes' => 'nullable|string|max:500',
            'pay_now' => 'nullable|boolean',
            'payment_method' => 'nullable|string|max:60',
            'payment_account_id' => 'nullable|uuid',
            'paid_amount' => 'nullable|numeric|min:0',
        ]);

        return DB::transaction(function () use ($request, $store, $validated) {
            $table = null;
            if (!empty($validated['table_id'])) {
                $table = RestaurantTable::where('store_id', $store->id)->findOrFail($validated['table_id']);
            }

            $subtotal = 0.0;
            $preparedItems = [];

            foreach ($validated['items'] as $raw) {
                $menuItem = !empty($raw['menu_item_id'])
                    ? RestaurantMenuItem::where('store_id', $store->id)->lockForUpdate()->find($raw['menu_item_id'])
                    : null;

                $qty = round((float) $raw['quantity'], 2);

                if ($menuItem) {
                    if (!$menuItem->is_available) {
                        abort(response()->json(['error' => "{$menuItem->name} is currently Sold Out (86)."], 422));
                    }
                    if ($menuItem->remaining_portions !== null) {
                        if ($menuItem->remaining_portions < $qty) {
                            abort(response()->json([
                                'error' => "Only {$menuItem->remaining_portions} portions left for {$menuItem->name}.",
                            ], 422));
                        }
                        $newRem = max(0, (int) round($menuItem->remaining_portions - $qty));
                        $menuItem->update([
                            'remaining_portions' => $newRem,
                            'is_available' => $newRem > 0,
                        ]);
                    }
                }

                $unitPrice = round((float) $raw['unit_price'], 2);
                $modSum = 0.0;
                $mods = is_array($raw['modifiers'] ?? null) ? $raw['modifiers'] : [];
                foreach ($mods as $m) {
                    $modSum += (float) ($m['price'] ?? 0);
                }
                $lineTotal = round(($unitPrice + $modSum) * $qty, 2);
                $subtotal += $lineTotal;

                $preparedItems[] = [
                    'menu_item_id' => $menuItem?->id ?? ($raw['menu_item_id'] ?? null),
                    'item_name' => trim($raw['item_name']),
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'unit_cost' => round((float) ($raw['unit_cost'] ?? $menuItem?->cost_price ?? 0), 2),
                    'seat_number' => (int) ($raw['seat_number'] ?? 1),
                    'modifiers' => $mods,
                    'cooking_notes' => trim((string) ($raw['cooking_notes'] ?? '')) ?: null,
                    'line_total' => $lineTotal,
                ];
            }

            $subtotal = round($subtotal, 2);
            $discount = round((float) ($validated['discount'] ?? 0), 2);
            $tax = round((float) ($validated['tax'] ?? 0), 2);
            $total = max(0.0, round($subtotal - $discount + $tax, 2));

            $payNow = (bool) ($validated['pay_now'] ?? false);
            $paidAmt = $payNow ? round((float) ($validated['paid_amount'] ?? $total), 2) : 0.0;
            $initialStatus = $payNow ? 'Paid' : 'Pending';
            $paymentStatus = $payNow ? ($paidAmt >= ($total - 0.005) ? 'paid' : 'partial') : 'unpaid';

            $orderNumber = 'KOT-' . strtoupper(Str::random(6));

            $order = RestaurantOrder::create([
                'store_id' => $store->id,
                'order_number' => $orderNumber,
                'order_type' => $validated['order_type'],
                'table_id' => $table?->id,
                'table_label' => $table?->table_number,
                'customer_id' => $validated['customer_id'] ?? null,
                'customer_name' => trim((string) ($validated['customer_name'] ?? '')) ?: null,
                'customer_phone' => trim((string) ($validated['customer_phone'] ?? '')) ?: null,
                'delivery_address' => trim((string) ($validated['delivery_address'] ?? '')) ?: null,
                'status' => $initialStatus,
                'payment_status' => $paymentStatus,
                'subtotal' => $subtotal,
                'discount' => $discount,
                'tax' => $tax,
                'total' => $total,
                'paid_amount' => $paidAmt,
                'payment_method' => $payNow ? ($validated['payment_method'] ?? 'cash') : null,
                'payment_account_id' => $payNow ? ($validated['payment_account_id'] ?? null) : null,
                'notes' => trim((string) ($validated['notes'] ?? '')) ?: null,
                'split_count' => (int) ($validated['split_count'] ?? 1),
                'split_mode' => $validated['split_mode'] ?? 'none',
                'is_rush' => (bool) ($validated['is_rush'] ?? false),
                'prep_started_at' => now(),
                'created_by' => $request->user()?->id,
                'paid_at' => $payNow ? now() : null,
            ]);

            foreach ($preparedItems as $pi) {
                RestaurantOrderItem::create(array_merge($pi, [
                    'store_id' => $store->id,
                    'order_id' => $order->id,
                    'status' => $initialStatus === 'Paid' ? 'Served' : 'Pending',
                    'is_paid' => $payNow,
                ]));
            }

            if ($table && !$payNow) {
                $table->update([
                    'status' => 'Occupied',
                    'active_order_id' => $order->id,
                ]);
            }

            if ($payNow) {
                if ($paidAmt > 0) {
                    RestaurantOrderPayment::create([
                        'store_id' => $store->id,
                        'order_id' => $order->id,
                        'split_label' => 'Full Payment',
                        'amount' => $paidAmt,
                        'payment_method' => $validated['payment_method'] ?? 'Cash',
                        'payment_account_id' => $validated['payment_account_id'] ?? null,
                        'customer_id' => $validated['customer_id'] ?? null,
                        'receipt_number' => 'RCP-' . strtoupper(Str::random(6)),
                        'created_by' => $request->user()?->id,
                        'paid_at' => now(),
                    ]);
                }
                $this->consumeRecipeInventory($store->id, $order);
                app(AccountingService::class)->postRestaurantOrderJournal($order, $request->user()?->id ? (string) $request->user()->id : null);
                $this->syncToMainSaleForShiftClose($store->id, $order, $request->user()?->id);
            }

            return response()->json([
                'order' => $order->fresh(['items', 'payments']),
            ], 201);
        });
    }

    public function updateOrderStatus(Request $request, string $id): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'status' => 'required|in:Pending,Preparing,Ready,Served,Paid,Voided',
            'void_reason' => 'nullable|string|max:500',
        ]);

        return DB::transaction(function () use ($request, $store, $id, $validated) {
            $order = RestaurantOrder::with('items')
                ->where('store_id', $store->id)
                ->findOrFail($id);

            $nextStatus = $validated['status'];
            if ($nextStatus === 'Voided' && empty(trim((string) ($validated['void_reason'] ?? '')))) {
                return response()->json(['error' => 'A void reason is required to cancel/void an order.'], 422);
            }

            $orderUpdates = [
                'status' => $nextStatus,
                'void_reason' => $nextStatus === 'Voided' ? trim((string) $validated['void_reason']) : $order->void_reason,
            ];
            if ($nextStatus === 'Preparing' && !$order->prep_started_at) {
                $orderUpdates['prep_started_at'] = now();
            }
            if ($nextStatus === 'Ready' && !$order->ready_at) {
                $orderUpdates['ready_at'] = now();
            }
            $order->update($orderUpdates);

            if (in_array($nextStatus, ['Preparing', 'Ready', 'Served', 'Voided'], true)) {
                $order->items()->where('status', '!=', 'Voided')->update(['status' => $nextStatus]);
            }

            if ($nextStatus === 'Ready' && $order->customer_phone && !$order->ready_notified_at) {
                $this->sendOrderNotification($store, $order, 'order_ready', $request->user()?->id ? (string) $request->user()->id : null);
                $order->update(['ready_notified_at' => now()]);
            }

            if ($nextStatus === 'Voided') {
                if ($order->table_id) {
                    RestaurantTable::where('store_id', $store->id)
                        ->where('id', $order->table_id)
                        ->where('active_order_id', $order->id)
                        ->update(['status' => 'Available', 'active_order_id' => null]);
                }

                AuditLog::create([
                    'admin_user_id' => $request->user()?->id,
                    'action' => 'restaurant_order_voided',
                    'entity_type' => 'restaurant_order',
                    'entity_id' => $order->id,
                    'details' => [
                        'store_id' => $store->id,
                        'order_number' => $order->order_number,
                        'void_reason' => $order->void_reason,
                        'total' => $order->total,
                    ],
                ]);
            }

            return response()->json(['order' => $order->fresh(['items', 'payments'])]);
        });
    }

    public function toggleOrderRush(Request $request, string $id): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $order = RestaurantOrder::where('store_id', $store->id)->findOrFail($id);
        $order->update(['is_rush' => !$order->is_rush]);

        return response()->json(['order' => $order->fresh(['items', 'payments'])]);
    }

    public function notifyOrderReady(Request $request, string $id): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'phone' => 'nullable|string|max:60',
            'message' => 'nullable|string|max:500',
        ]);

        $order = RestaurantOrder::where('store_id', $store->id)->findOrFail($id);
        if (!empty($validated['phone']) && $order->customer_phone !== trim($validated['phone'])) {
            $order->update(['customer_phone' => trim($validated['phone'])]);
        }

        $notification = $this->sendOrderNotification(
            $store,
            $order,
            'order_ready',
            $request->user()?->id ? (string) $request->user()->id : null,
            $validated['message'] ?? null
        );
        $order->update(['ready_notified_at' => now()]);

        return response()->json([
            'order' => $order->fresh(['items', 'payments']),
            'notification' => $notification,
        ]);
    }

    public function checkoutOrder(Request $request, string $id): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'payment_method' => 'required|string|max:60',
            'payment_account_id' => 'nullable|uuid',
            'customer_id' => 'nullable|uuid',
            'amount' => 'nullable|numeric|min:0.01',
            'discount' => 'nullable|numeric|min:0',
            'tax' => 'nullable|numeric|min:0',
            'split_count' => 'nullable|integer|min:1|max:20',
            'split_mode' => 'nullable|string|max:30',
            'split_label' => 'nullable|string|max:80',
            'item_ids' => 'nullable|array',
            'item_ids.*' => 'uuid',
            'send_receipt_sms' => 'nullable|boolean',
        ]);

        return DB::transaction(function () use ($request, $store, $id, $validated) {
            $order = RestaurantOrder::with(['items', 'payments'])
                ->where('store_id', $store->id)
                ->findOrFail($id);

            $isCreditOrTab = in_array(strtolower($validated['payment_method']), ['credit', 'tab'], true);
            $customerId = $validated['customer_id'] ?? $order->customer_id;
            $customer = null;
            if ($customerId) {
                $customer = Customer::where('store_id', $store->id)->findOrFail($customerId);
            } elseif ($isCreditOrTab) {
                return response()->json(['error' => 'Please select a customer to charge this order to a Tab / Credit account.'], 422);
            }

            $discount = array_key_exists('discount', $validated) ? round((float) $validated['discount'], 2) : (float) $order->discount;
            $tax = array_key_exists('tax', $validated) ? round((float) $validated['tax'], 2) : (float) $order->tax;
            $newTotal = max(0.0, round((float) $order->subtotal - $discount + $tax, 2));

            $alreadySettled = (float) $order->payments()->sum('amount');
            $remainingBalance = max(0.0, round($newTotal - $alreadySettled, 2));

            $payAmt = array_key_exists('amount', $validated)
                ? round((float) $validated['amount'], 2)
                : $remainingBalance;

            $payAmt = min($remainingBalance > 0 ? $remainingBalance : $payAmt, $payAmt);

            $paymentRecord = RestaurantOrderPayment::create([
                'store_id' => $store->id,
                'order_id' => $order->id,
                'split_label' => trim((string) ($validated['split_label'] ?? '')) ?: ($isCreditOrTab ? 'Customer Tab' : 'Payment'),
                'amount' => $payAmt,
                'payment_method' => $validated['payment_method'],
                'payment_account_id' => $isCreditOrTab ? null : ($validated['payment_account_id'] ?? null),
                'customer_id' => $customer?->id,
                'item_ids' => $validated['item_ids'] ?? null,
                'receipt_number' => 'RCP-' . strtoupper(Str::random(6)),
                'created_by' => $request->user()?->id,
                'paid_at' => now(),
            ]);

            if (!empty($validated['item_ids'])) {
                RestaurantOrderItem::where('store_id', $store->id)
                    ->where('order_id', $order->id)
                    ->whereIn('id', $validated['item_ids'])
                    ->update(['is_paid' => true]);
            }

            $cashPaidTotal = (float) $order->payments()
                ->whereNotIn(DB::raw('LOWER(payment_method)'), ['credit', 'tab'])
                ->sum('amount');
            $settledTotal = (float) $order->payments()->sum('amount');
            $fullySettled = $newTotal <= 0 || $settledTotal >= ($newTotal - 0.005);

            $order->update([
                'customer_id' => $customer?->id ?? $order->customer_id,
                'customer_name' => $customer?->name ?? $order->customer_name,
                'discount' => $discount,
                'tax' => $tax,
                'total' => $newTotal,
                'paid_amount' => min($newTotal, round($cashPaidTotal, 2)),
                'payment_method' => $validated['payment_method'],
                'payment_account_id' => $validated['payment_account_id'] ?? $order->payment_account_id,
                'split_count' => $validated['split_count'] ?? $order->split_count,
                'split_mode' => $validated['split_mode'] ?? $order->split_mode,
                'payment_status' => $fullySettled ? ($cashPaidTotal >= ($newTotal - 0.005) ? 'paid' : 'credit') : 'partial',
                'status' => $fullySettled ? 'Paid' : $order->status,
                'paid_at' => $fullySettled ? now() : $order->paid_at,
            ]);

            if ($fullySettled) {
                $order->items()->where('status', '!=', 'Voided')->update(['status' => 'Served', 'is_paid' => true]);
                if ($order->table_id) {
                    RestaurantTable::where('store_id', $store->id)
                        ->where('id', $order->table_id)
                        ->where('active_order_id', $order->id)
                        ->update(['status' => 'Cleaning', 'active_order_id' => null]);
                }

                $this->consumeRecipeInventory($store->id, $order);
                app(AccountingService::class)->postRestaurantOrderJournal($order, $request->user()?->id ? (string) $request->user()->id : null);
                $this->syncToMainSaleForShiftClose($store->id, $order, $request->user()?->id);

                if (!empty($validated['send_receipt_sms']) && ($order->customer_phone || $customer?->phone)) {
                    $this->sendOrderNotification($store, $order, 'checkout_receipt', $request->user()?->id ? (string) $request->user()->id : null);
                }
            }

            return response()->json([
                'order' => $order->fresh(['items', 'payments']),
                'payment' => $paymentRecord,
                'fully_paid' => $fullySettled,
            ]);
        });
    }

    private function consumeRecipeInventory(string $storeId, RestaurantOrder $order): void
    {
        $order->loadMissing('items');
        foreach ($order->items as $orderItem) {
            if ($orderItem->status === 'Voided' || !$orderItem->menu_item_id) {
                continue;
            }
            $menu = RestaurantMenuItem::where('store_id', $storeId)->find($orderItem->menu_item_id);
            if (!$menu || !is_array($menu->recipe_items)) {
                continue;
            }
            foreach ($menu->recipe_items as $ing) {
                if (empty($ing['item_id'])) continue;
                $invItem = Item::where('store_id', $storeId)->find($ing['item_id']);
                if ($invItem) {
                    $recipeQty = (float) ($ing['qty'] ?? $ing['quantity'] ?? 0);
                    $deduct = round($recipeQty * (float) $orderItem->quantity, 4);
                    $invItem->quantity = max(0, round((float) $invItem->quantity - $deduct, 4));
                    $invItem->save();
                }
            }
        }
    }

    private function syncToMainSaleForShiftClose(string $storeId, RestaurantOrder $order, ?string $userId): void
    {
        if (!class_exists(Sale::class) || !$userId) {
            return;
        }
        $exists = Sale::where('store_id', $storeId)->where('receipt_no', $order->order_number)->exists();
        if ($exists) {
            return;
        }
        Sale::create([
            'store_id' => $storeId,
            'receipt_no' => $order->order_number,
            'customer_id' => $order->customer_id,
            'staff_user_id' => $userId,
            'sale_type' => $order->payment_method ?: 'cash',
            'subtotal' => $order->subtotal,
            'discount' => $order->discount,
            'tax' => $order->tax,
            'total' => $order->total,
            'paid_amount' => $order->paid_amount,
            'outstanding_amount' => max(0, round((float) $order->total - (float) $order->paid_amount, 2)),
            'status' => 'completed',
            'sold_at' => $order->paid_at ?? now(),
        ]);
    }

    // ========================
    // WASTAGE & SPOILAGE
    // ========================

    public function wastageIndex(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $logs = RestaurantWastageLog::where('store_id', $store->id)
            ->orderByDesc('logged_at')
            ->limit(200)
            ->get();

        $inventoryItems = Item::where('store_id', $store->id)
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name', 'quantity', 'cost_price']);

        return response()->json([
            'logs' => $logs,
            'inventory_items' => $inventoryItems,
        ]);
    }

    public function storeWastage(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'item_id' => 'nullable|uuid',
            'menu_item_id' => 'nullable|uuid',
            'item_name' => 'required|string|max:180',
            'quantity' => 'required|numeric|min:0.01',
            'unit_cost' => 'required|numeric|min:0',
            'reason' => 'required|string|max:120',
            'notes' => 'nullable|string|max:1000',
        ]);

        return DB::transaction(function () use ($request, $store, $validated) {
            $qty = round((float) $validated['quantity'], 2);
            $unitCost = round((float) $validated['unit_cost'], 2);
            $totalLoss = round($qty * $unitCost, 2);

            if (!empty($validated['item_id'])) {
                $invItem = Item::where('store_id', $store->id)->findOrFail($validated['item_id']);
                $invItem->quantity = max(0, round((float) $invItem->quantity - $qty, 4));
                $invItem->save();
            }

            $log = RestaurantWastageLog::create([
                'store_id' => $store->id,
                'item_id' => $validated['item_id'] ?? null,
                'menu_item_id' => $validated['menu_item_id'] ?? null,
                'item_name' => trim($validated['item_name']),
                'quantity' => $qty,
                'unit_cost' => $unitCost,
                'total_loss' => $totalLoss,
                'reason' => trim($validated['reason']),
                'notes' => trim((string) ($validated['notes'] ?? '')) ?: null,
                'created_by' => $request->user()?->id,
                'logged_at' => now(),
            ]);

            app(AccountingService::class)->postRestaurantWastageJournal(
                $log,
                $request->user()?->id ? (string) $request->user()->id : null
            );

            return response()->json(['log' => $log], 201);
        });
    }

    // ========================
    // PUBLIC DIGITAL MENU & QR
    // ========================

    public function publicMenuSettings(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        if (empty($store->public_menu_slug)) {
            $base = Str::slug($store->store_name ?: 'restaurant') ?: 'restaurant';
            $candidate = $base;
            $idx = 1;
            while (Store::where('public_menu_slug', $candidate)->where('id', '!=', $store->id)->exists()) {
                $candidate = $base . '-' . (++$idx);
            }
            $store->update(['public_menu_slug' => $candidate]);
        }

        $tables = RestaurantTable::where('store_id', $store->id)
            ->orderBy('table_number')
            ->get(['id', 'table_number', 'capacity']);

        return response()->json([
            'public_menu_enabled' => (bool) $store->public_menu_enabled,
            'public_menu_slug' => $store->public_menu_slug,
            'public_menu_url' => url('/menu/' . $store->public_menu_slug),
            'tables' => $tables,
        ]);
    }

    public function savePublicMenuSettings(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $validated = $request->validate([
            'public_menu_enabled' => 'required|boolean',
            'public_menu_slug' => 'nullable|string|max:100',
        ]);

        $slug = trim((string) ($validated['public_menu_slug'] ?? $store->public_menu_slug ?? ''));
        $slug = Str::slug($slug ?: $store->store_name ?: 'restaurant');
        if ($slug === '') {
            $slug = 'restaurant-' . strtolower(Str::random(5));
        }

        $conflict = Store::where('public_menu_slug', $slug)->where('id', '!=', $store->id)->exists();
        if ($conflict) {
            return response()->json(['error' => 'This public menu slug is already in use by another store.'], 422);
        }

        $store->update([
            'public_menu_enabled' => (bool) $validated['public_menu_enabled'],
            'public_menu_slug' => $slug,
        ]);

        return response()->json([
            'public_menu_enabled' => (bool) $store->public_menu_enabled,
            'public_menu_slug' => $store->public_menu_slug,
            'public_menu_url' => url('/menu/' . $store->public_menu_slug),
        ]);
    }

    public function publicMenuShow(Request $request, string $slug): InertiaResponse
    {
        $store = Store::where('public_menu_slug', $slug)
            ->where('business_type', 'restaurant')
            ->where('public_menu_enabled', true)
            ->first();

        $tableLabel = trim((string) $request->query('table', '')) ?: null;

        if (!$store) {
            return Inertia::render('restaurant/PublicMenuPage', [
                'notFound' => true,
                'store' => null,
                'categories' => [],
                'items' => [],
                'tableLabel' => $tableLabel,
            ]);
        }

        $categories = RestaurantMenuCategory::where('store_id', $store->id)
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get(['id', 'name', 'sort_order']);

        $items = RestaurantMenuItem::where('store_id', $store->id)
            ->orderBy('name')
            ->get([
                'id',
                'category_id',
                'name',
                'price',
                'image_url',
                'is_combo',
                'combo_items',
                'modifiers',
                'is_available',
                'remaining_portions',
                'description',
            ]);

        return Inertia::render('restaurant/PublicMenuPage', [
            'notFound' => false,
            'store' => [
                'id' => $store->id,
                'store_name' => $store->store_name,
                'public_menu_slug' => $store->public_menu_slug,
                'currency' => $store->currency ?: 'USD',
                'phone' => $store->phone ?? null,
                'address' => $store->address ?? null,
            ],
            'categories' => $categories,
            'items' => $items,
            'tableLabel' => $tableLabel,
        ]);
    }

    // ========================
    // ANALYTICS & NOTIFICATIONS
    // ========================

    public function analytics(Request $request): JsonResponse
    {
        $store = $this->resolveRestaurantStore($request);
        if (!$store) return response()->json(['error' => 'Active store not found'], 404);

        $days = max(1, min(365, (int) $request->query('days', 30)));
        $since = now()->subDays($days)->startOfDay();

        $paidOrderIds = RestaurantOrder::where('store_id', $store->id)
            ->where('status', 'Paid')
            ->where('created_at', '>=', $since)
            ->pluck('id');

        $soldRows = $paidOrderIds->isNotEmpty()
            ? RestaurantOrderItem::where('store_id', $store->id)
                ->whereIn('order_id', $paidOrderIds)
                ->where('status', '!=', 'Voided')
                ->get(['menu_item_id', 'item_name', 'quantity', 'line_total', 'unit_cost'])
            : collect();

        $byItem = [];
        foreach ($soldRows as $row) {
            $key = $row->menu_item_id ?: ('name:' . $row->item_name);
            if (!isset($byItem[$key])) {
                $byItem[$key] = [
                    'menu_item_id' => $row->menu_item_id,
                    'item_name' => $row->item_name,
                    'qty_sold' => 0.0,
                    'revenue' => 0.0,
                    'cost' => 0.0,
                ];
            }
            $byItem[$key]['qty_sold'] += (float) $row->quantity;
            $byItem[$key]['revenue'] += (float) $row->line_total;
            $byItem[$key]['cost'] += round((float) $row->quantity * (float) $row->unit_cost, 2);
        }

        $allMenuItems = RestaurantMenuItem::where('store_id', $store->id)->get();
        foreach ($allMenuItems as $mi) {
            if (!isset($byItem[$mi->id])) {
                $byItem[$mi->id] = [
                    'menu_item_id' => $mi->id,
                    'item_name' => $mi->name,
                    'qty_sold' => 0.0,
                    'revenue' => 0.0,
                    'cost' => 0.0,
                ];
            }
        }

        $perfList = array_values(array_map(function ($r) {
            $r['qty_sold'] = round($r['qty_sold'], 2);
            $r['revenue'] = round($r['revenue'], 2);
            $r['cost'] = round($r['cost'], 2);
            $r['gross_margin'] = round($r['revenue'] - $r['cost'], 2);
            return $r;
        }, $byItem));

        $topSelling = $perfList;
        usort($topSelling, fn ($a, $b) => $b['qty_sold'] <=> $a['qty_sold'] ?: $b['revenue'] <=> $a['revenue']);
        $topSelling = array_slice(array_values(array_filter($topSelling, fn ($r) => $r['qty_sold'] > 0)), 0, 10);

        $slowMoving = $perfList;
        usort($slowMoving, fn ($a, $b) => $a['qty_sold'] <=> $b['qty_sold'] ?: $a['revenue'] <=> $b['revenue']);
        $slowMoving = array_slice($slowMoving, 0, 10);

        $wastageLogs = RestaurantWastageLog::where('store_id', $store->id)
            ->where('logged_at', '>=', $since)
            ->get();

        $wastageByReason = [];
        foreach ($wastageLogs as $wl) {
            $reason = $wl->reason ?: 'Other';
            if (!isset($wastageByReason[$reason])) {
                $wastageByReason[$reason] = ['reason' => $reason, 'count' => 0, 'total_loss' => 0.0];
            }
            $wastageByReason[$reason]['count']++;
            $wastageByReason[$reason]['total_loss'] = round($wastageByReason[$reason]['total_loss'] + (float) $wl->total_loss, 2);
        }

        $revenueByType = RestaurantOrder::where('store_id', $store->id)
            ->where('status', 'Paid')
            ->where('created_at', '>=', $since)
            ->selectRaw('order_type, COUNT(*) as orders_count, SUM(total) as total_revenue')
            ->groupBy('order_type')
            ->get();

        return response()->json([
            'days' => $days,
            'top_items' => $topSelling,
            'slow_items' => $slowMoving,
            'sold_out_items' => $allMenuItems->where('is_available', false)->values(['id', 'name', 'remaining_portions']),
            'wastage_total_loss' => round((float) $wastageLogs->sum('total_loss'), 2),
            'wastage_count' => $wastageLogs->count(),
            'wastage_by_reason' => array_values($wastageByReason),
            'revenue_by_type' => $revenueByType,
        ]);
    }

    private function sendOrderNotification(
        Store $store,
        RestaurantOrder $order,
        string $eventType,
        ?string $userId = null,
        ?string $customMessage = null
    ): RestaurantNotification {
        $phone = trim((string) ($order->customer_phone ?? ''));
        $storeName = $store->store_name ?: 'Restaurant';
        $message = trim((string) ($customMessage ?? ''));
        if ($message === '') {
            if ($eventType === 'order_ready') {
                $message = "{$storeName}: Order {$order->order_number} is READY" . ($order->table_label ? " for Table {$order->table_label}" : " for pickup/delivery") . ".";
            } else {
                $message = "{$storeName}: Thank you! Order {$order->order_number} settled ($" . number_format((float) $order->total, 2) . ").";
            }
        }

        $webhookUrl = env('SMS_WEBHOOK_URL');
        $twilioSid = env('TWILIO_SID');
        $twilioToken = env('TWILIO_TOKEN');
        $twilioFrom = env('TWILIO_FROM');

        $provider = 'log';
        $status = 'queued';
        $providerResponse = $phone !== ''
            ? 'SMS gateway not configured; notification logged & queued safely.'
            : 'No customer phone provided; in-app ready alert logged.';

        if ($phone !== '' && !empty($webhookUrl)) {
            $provider = 'webhook';
            try {
                $res = Http::timeout(8)->post($webhookUrl, [
                    'to' => $phone,
                    'message' => $message,
                    'type' => $eventType,
                ]);
                $status = $res->successful() ? 'sent' : 'failed';
                $providerResponse = 'HTTP ' . $res->status();
            } catch (\Throwable $e) {
                $status = 'failed';
                $providerResponse = substr($e->getMessage(), 0, 200);
            }
        } elseif ($phone !== '' && !empty($twilioSid) && !empty($twilioToken) && !empty($twilioFrom)) {
            $provider = 'twilio';
            try {
                $res = Http::withBasicAuth($twilioSid, $twilioToken)
                    ->asForm()
                    ->timeout(8)
                    ->post("https://api.twilio.com/2010-04-01/Accounts/{$twilioSid}/Messages.json", [
                        'From' => $twilioFrom,
                        'To' => $phone,
                        'Body' => $message,
                    ]);
                $status = $res->successful() ? 'sent' : 'failed';
                $providerResponse = $res->successful() ? ('Twilio SID: ' . ($res->json('sid') ?? 'ok')) : ('Twilio HTTP ' . $res->status());
            } catch (\Throwable $e) {
                $status = 'failed';
                $providerResponse = substr($e->getMessage(), 0, 200);
            }
        }

        return RestaurantNotification::create([
            'store_id' => $store->id,
            'order_id' => $order->id,
            'channel' => $phone !== '' ? 'sms' : 'in_app',
            'recipient_name' => $order->customer_name,
            'phone' => $phone !== '' ? $phone : null,
            'event_type' => $eventType,
            'message' => $message,
            'provider' => $provider,
            'status' => $status,
            'provider_response' => $providerResponse,
            'sent_by' => $userId,
        ]);
    }
}
