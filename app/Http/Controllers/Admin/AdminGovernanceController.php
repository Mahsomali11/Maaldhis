<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\CustomerDebt;
use App\Models\License;
use App\Models\Payment;
use App\Models\PharmacySale;
use App\Models\Sale;
use App\Models\Store;
use App\Models\SystemAnnouncement;
use App\Models\Treatment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class AdminGovernanceController extends Controller
{
    /**
     * Global Audit & Security Log combining audit_logs and license_extension_logs.
     */
    public function auditLogs(Request $request): JsonResponse
    {
        $storeId = trim((string) ($request->query('store_id') ?? ''));
        $actor = trim((string) ($request->query('actor') ?? ''));
        $action = trim((string) ($request->query('action') ?? ''));
        $from = trim((string) ($request->query('from') ?? ''));
        $to = trim((string) ($request->query('to') ?? ''));

        $storesById = Store::pluck('store_name', 'id')->all();

        $auditQuery = AuditLog::query()->orderByDesc('created_at');
        if ($storeId !== '') {
            $auditQuery->where('store_id', $storeId);
        }
        if ($action !== '' && $action !== 'all') {
            $auditQuery->where('action', $action);
        }
        if ($actor !== '') {
            $auditQuery->where('actor_name', 'like', '%' . $actor . '%');
        }
        if ($from !== '') {
            $auditQuery->whereDate('created_at', '>=', $from);
        }
        if ($to !== '') {
            $auditQuery->whereDate('created_at', '<=', $to);
        }

        $rows = $auditQuery->limit(250)->get()->map(function ($log) use ($storesById) {
            return [
                'id' => 'audit_' . $log->id,
                'source' => 'audit_logs',
                'store_id' => $log->store_id,
                'store_name' => $log->store_id ? ($storesById[$log->store_id] ?? 'Store') : 'Platform',
                'actor_name' => $log->actor_name ?: 'Admin',
                'action' => $log->action,
                'entity_type' => $log->entity_type,
                'entity_id' => $log->entity_id,
                'details' => $log->details,
                'ip_address' => $log->ip_address,
                'created_at' => $log->created_at?->toIso8601String(),
            ];
        });

        if (Schema::hasTable('license_extension_logs')) {
            $extQuery = DB::table('license_extension_logs')->orderByDesc('created_at');
            if ($storeId !== '') {
                $extQuery->where('store_id', $storeId);
            }
            if ($from !== '') {
                $extQuery->whereDate('created_at', '>=', $from);
            }
            if ($to !== '') {
                $extQuery->whereDate('created_at', '<=', $to);
            }
            $extRows = $extQuery->limit(100)->get()->map(function ($ext) use ($storesById) {
                $act = $ext->action_type ?? 'license_extended';
                return [
                    'id' => 'licext_' . $ext->id,
                    'source' => 'license_extension_logs',
                    'store_id' => $ext->store_id ?? null,
                    'store_name' => !empty($ext->store_id) ? ($storesById[$ext->store_id] ?? 'Store') : 'Platform',
                    'actor_name' => $ext->admin_name ?? 'Super Admin',
                    'action' => $act,
                    'entity_type' => 'license',
                    'entity_id' => $ext->license_id ?? null,
                    'details' => [
                        'billing_status' => $ext->billing_status ?? null,
                        'amount' => $ext->amount ?? null,
                        'new_expiry_date' => $ext->new_expiry_date ?? null,
                        'notes' => $ext->notes ?? null,
                    ],
                    'ip_address' => null,
                    'created_at' => (string) $ext->created_at,
                ];
            });

            if ($action !== '' && $action !== 'all') {
                $extRows = $extRows->filter(fn ($r) => $r['action'] === $action);
            }
            if ($actor !== '') {
                $extRows = $extRows->filter(fn ($r) => stripos((string) $r['actor_name'], $actor) !== false);
            }
            $rows = $rows->concat($extRows);
        }

        $sorted = $rows->sortByDesc('created_at')->values()->take(300);

        return response()->json([
            'logs' => $sorted,
            'stores' => Store::select('id', 'store_name', 'business_type')->orderBy('store_name')->get(),
        ]);
    }

    /**
     * Super Admin CRUD for targeted system announcements.
     */
    public function announcementsIndex(): JsonResponse
    {
        return response()->json(SystemAnnouncement::orderByDesc('created_at')->get());
    }

    public function storeAnnouncement(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'message' => 'required|string|max:2000',
            'image_url' => 'nullable|string',
            'severity' => 'required|in:info,warning,maintenance',
            'target_business_type' => 'nullable|string|max:60',
            'is_active' => 'nullable|boolean',
            'starts_at' => 'nullable|date',
            'ends_at' => 'nullable|date',
            'duration_hours' => 'nullable|integer|min:1|max:8760',
            'duration_label' => 'nullable|string|max:60',
        ]);

        $startsAt = !empty($validated['starts_at']) ? \Carbon\Carbon::parse($validated['starts_at']) : null;
        $endsAt = !empty($validated['ends_at']) ? \Carbon\Carbon::parse($validated['ends_at']) : null;

        if (!$endsAt && !empty($validated['duration_hours'])) {
            $base = $startsAt ? $startsAt->copy() : now();
            $endsAt = $base->addHours((int) $validated['duration_hours']);
        }

        if ($startsAt && $endsAt && $endsAt->lt($startsAt)) {
            return response()->json([
                'message' => 'End date/time must be after the start date/time.',
            ], 422);
        }

        $durationLabel = !empty($validated['duration_label'])
            ? trim((string) $validated['duration_label'])
            : ($this->formatAnnouncementDurationLabel($startsAt, $endsAt, $validated['duration_hours'] ?? null));

        $createData = [
            'id' => (string) Str::uuid(),
            'title' => $validated['title'],
            'message' => $validated['message'],
            'image_url' => !empty($validated['image_url']) ? $validated['image_url'] : null,
            'severity' => $validated['severity'],
            'target_business_type' => !empty($validated['target_business_type']) ? $validated['target_business_type'] : null,
            'is_active' => $validated['is_active'] ?? true,
            'starts_at' => $startsAt,
            'ends_at' => $endsAt,
            'created_by' => $request->user()?->id ? (string) $request->user()->id : null,
        ];
        if (Schema::hasColumn('system_announcements', 'duration_label')) {
            $createData['duration_label'] = $durationLabel;
        }

        $ann = SystemAnnouncement::create($createData);

        return response()->json($ann, 201);
    }

    public function updateAnnouncement(Request $request, string $id): JsonResponse
    {
        $ann = SystemAnnouncement::findOrFail($id);
        $validated = $request->validate([
            'title' => 'sometimes|required|string|max:255',
            'message' => 'sometimes|required|string|max:2000',
            'image_url' => 'nullable|string',
            'severity' => 'sometimes|in:info,warning,maintenance',
            'target_business_type' => 'nullable|string|max:60',
            'is_active' => 'sometimes|boolean',
            'starts_at' => 'nullable|date',
            'ends_at' => 'nullable|date',
            'duration_hours' => 'nullable|integer|min:1|max:8760',
            'duration_label' => 'nullable|string|max:60',
        ]);

        $updates = collect($validated)->except(['duration_hours'])->all();

        $scheduleTouched = array_key_exists('starts_at', $validated)
            || array_key_exists('ends_at', $validated)
            || array_key_exists('duration_hours', $validated)
            || array_key_exists('duration_label', $validated);

        if ($scheduleTouched) {
            $startsAt = array_key_exists('starts_at', $validated)
                ? (!empty($validated['starts_at']) ? \Carbon\Carbon::parse($validated['starts_at']) : null)
                : ($ann->starts_at ? \Carbon\Carbon::parse($ann->starts_at) : null);

            $endsAt = array_key_exists('ends_at', $validated)
                ? (!empty($validated['ends_at']) ? \Carbon\Carbon::parse($validated['ends_at']) : null)
                : ($ann->ends_at ? \Carbon\Carbon::parse($ann->ends_at) : null);

            if (!empty($validated['duration_hours']) && empty($validated['ends_at'])) {
                $base = $startsAt ? $startsAt->copy() : now();
                $endsAt = $base->addHours((int) $validated['duration_hours']);
            }

            if ($startsAt && $endsAt && $endsAt->lt($startsAt)) {
                return response()->json([
                    'message' => 'End date/time must be after the start date/time.',
                ], 422);
            }

            $updates['starts_at'] = $startsAt;
            $updates['ends_at'] = $endsAt;

            if (Schema::hasColumn('system_announcements', 'duration_label')) {
                $updates['duration_label'] = array_key_exists('duration_label', $validated) && !empty($validated['duration_label'])
                    ? trim((string) $validated['duration_label'])
                    : $this->formatAnnouncementDurationLabel($startsAt, $endsAt, $validated['duration_hours'] ?? null);
            }
        } elseif (!Schema::hasColumn('system_announcements', 'duration_label')) {
            unset($updates['duration_label']);
        }

        $ann->update($updates);
        return response()->json($ann->fresh());
    }

    private function formatAnnouncementDurationLabel(
        ?\Carbon\Carbon $startsAt,
        ?\Carbon\Carbon $endsAt,
        ?int $durationHours = null
    ): ?string {
        if ($durationHours !== null && $durationHours > 0) {
            if ($durationHours % 24 === 0) {
                $days = (int) ($durationHours / 24);
                return $days === 1 ? '24 Hours' : "{$days} Days";
            }
            return "{$durationHours} Hours";
        }
        if ($startsAt && $endsAt) {
            $hours = max(1, (int) round($startsAt->diffInMinutes($endsAt) / 60));
            if ($hours >= 24 && $hours % 24 === 0) {
                $days = (int) ($hours / 24);
                return $days === 1 ? '1 Day' : "{$days} Days";
            }
            return $hours === 1 ? '1 Hour' : "{$hours} Hours";
        }
        if ($endsAt) {
            return 'Until ' . $endsAt->format('M j, Y H:i');
        }
        return null;
    }

    public function destroyAnnouncement(string $id): JsonResponse
    {
        SystemAnnouncement::findOrFail($id)->delete();
        return response()->json(null, 204);
    }

    /**
     * Tenant-facing active announcements filtered by store business_type.
     */
    public function activeAnnouncements(Request $request): JsonResponse
    {
        if (!Schema::hasTable('system_announcements')) {
            return response()->json([]);
        }

        $bType = trim((string) ($request->query('business_type') ?? ''));
        $now = now();

        $query = SystemAnnouncement::where('is_active', true)
            ->where(function ($q) use ($now) {
                $q->whereNull('starts_at')->orWhere('starts_at', '<=', $now);
            })
            ->where(function ($q) use ($now) {
                $q->whereNull('ends_at')->orWhere('ends_at', '>=', $now);
            })
            ->orderByDesc('created_at');

        if ($bType !== '') {
            $query->where(function ($q) use ($bType) {
                $q->whereNull('target_business_type')->orWhere('target_business_type', $bType);
            });
        } else {
            $query->whereNull('target_business_type');
        }

        return response()->json($query->limit(5)->get());
    }

    /**
     * Super Admin read-only System Health & Storage Diagnostics.
     */
    public function systemHealth(): JsonResponse
    {
        $dbOk = true;
        $dbError = null;
        try {
            DB::select('SELECT 1');
        } catch (\Throwable $e) {
            $dbOk = false;
            $dbError = $e->getMessage();
        }

        $jobsCount = Schema::hasTable('jobs') ? DB::table('jobs')->count() : 0;
        $failedJobsCount = Schema::hasTable('failed_jobs') ? DB::table('failed_jobs')->count() : 0;

        $publicStoragePath = storage_path('app/public');
        $storageFolders = [];
        if (is_dir($publicStoragePath)) {
            $dirs = array_filter(glob($publicStoragePath . DIRECTORY_SEPARATOR . '*') ?: [], 'is_dir');
            foreach ($dirs as $dir) {
                $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS));
                $count = 0;
                $bytes = 0;
                foreach ($files as $file) {
                    if ($file->isFile()) {
                        $count++;
                        $bytes += $file->getSize();
                    }
                }
                $storageFolders[] = [
                    'folder' => basename($dir),
                    'files' => $count,
                    'bytes' => $bytes,
                ];
            }
        }

        $storesByModel = Store::select('business_type', DB::raw('COUNT(*) as total'))
            ->groupBy('business_type')
            ->get();

        $today = now()->toDateString();
        $in14Days = now()->addDays(14)->toDateString();
        $storesMap = Store::select('id', 'store_name', 'business_type')->get()->keyBy('id');
        $expiringLicenses = License::where('status', 'active')
            ->whereNotNull('expiry_date')
            ->whereBetween('expiry_date', [$today, $in14Days])
            ->orderBy('expiry_date')
            ->get()
            ->map(function ($lic) use ($storesMap) {
                $s = $lic->store_id ? $storesMap->get($lic->store_id) : null;
                return [
                    'id' => $lic->id,
                    'expiry_date' => $lic->expiry_date,
                    'store' => $s ? ['store_name' => $s->store_name, 'business_type' => $s->business_type] : null,
                ];
            });
        $expiredCount = License::where(function ($q) use ($today) {
            $q->where('status', 'expired')
                ->orWhere(function ($q2) use ($today) {
                    $q2->whereNotNull('expiry_date')->where('expiry_date', '<', $today);
                });
        })->count();

        return response()->json([
            'database' => [
                'ok' => $dbOk,
                'connection' => config('database.default'),
                'error' => $dbError,
            ],
            'queue' => [
                'pending_jobs' => $jobsCount,
                'failed_jobs' => $failedJobsCount,
            ],
            'storage_folders' => $storageFolders,
            'stores_by_model' => $storesByModel,
            'licenses' => [
                'expiring_soon' => $expiringLicenses,
                'expired_count' => $expiredCount,
            ],
            'php_version' => PHP_VERSION,
            'laravel_version' => app()->version(),
        ]);
    }

    /**
     * Read-only Executive Summary for Store Owners with multiple owned stores (strict store_id isolation).
     */
    public function ownerStoresSummary(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        $ownedStores = Store::where('owner_user_id', $user->id)->orderBy('store_name')->get();
        if ($ownedStores->count() < 2) {
            return response()->json([]);
        }

        $summaries = $ownedStores->map(function (Store $store) {
            $sid = (string) $store->id;
            $bType = $store->business_type ?? 'standard_retail';
            $isDental = in_array($bType, ['dental_clinic', 'dental'], true);
            $isPharmacy = $bType === 'pharmacy' || (!empty($store->has_pharmacy_module) && !$isDental);

            if ($isDental) {
                $salesTotal = (float) Treatment::where('store_id', $sid)->sum('total_amount');
                $receivables = (float) Treatment::where('store_id', $sid)->sum('balance_amount');
            } elseif ($isPharmacy) {
                $salesTotal = (float) PharmacySale::where('store_id', $sid)->sum('total_amount');
                $receivables = (float) CustomerDebt::where('store_id', $sid)->sum('balance_amount');
            } else {
                $salesTotal = (float) Sale::where('store_id', $sid)->sum('total');
                $receivables = (float) CustomerDebt::where('store_id', $sid)->sum('balance_amount');
            }

            $collections = (float) Payment::where('store_id', $sid)->where('direction', 'in')->sum('amount');
            $license = License::where('store_id', $sid)->orderByDesc('expiry_date')->first();

            return [
                'store_id' => $sid,
                'store_name' => $store->store_name,
                'business_type' => $bType,
                'currency' => '$',
                'license_status' => $license?->status ?? 'trial',
                'sales_total' => round($salesTotal, 2),
                'collections_total' => round($collections, 2),
                'receivables_total' => round($receivables, 2),
            ];
        });

        return response()->json($summaries->values());
    }
}
