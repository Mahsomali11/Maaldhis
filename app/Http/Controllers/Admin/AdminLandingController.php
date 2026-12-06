<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Plan;
use App\Models\SystemSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;

/**
 * Manages public Landing Page configuration and live Plan sync
 * while keeping all tenant store data strictly private and isolated.
 */
class AdminLandingController extends Controller
{
    public const SETTING_KEY = 'landing_page_config';

    public static function defaultConfig(): array
    {
        return [
            'hero_badge' => 'Five Business Models · Standardized in $ USD',
            'hero_headline' => 'One Disciplined Platform for Every Store, Pharmacy & Clinic.',
            'hero_subheadline' => 'Run Retail & Wholesale POS, FEFO Pharmacy Dispensaries, Dental Clinics, and HRM Biometric Attendance with automated IFRS/GAAP double-entry accounting—strictly isolated per branch.',
            'primary_cta_label' => 'Get Started Free',
            'secondary_cta_label' => 'Explore Workspaces',
            'highlights' => [
                'Offline IndexedDB',
                'IFRS/GAAP Ledger',
                'Per-Store Isolation',
            ],
            'faqs' => [
                [
                    'q' => 'Can I manage Retail, Pharmacy, and Dental branches from one owner account?',
                    'a' => 'Yes. Each branch keeps its own immutable business_type, inventory, patients, carts, and double-entry ledger strictly isolated by store_id, while you switch safely via the Store Switch modal and review all branches in the Owner Multi-Store Executive Summary.',
                ],
                [
                    'q' => 'What happens if the internet drops during a busy POS or clinic shift?',
                    'a' => 'Maaldhis caches store data locally in IndexedDB and queues offline operations cleanly, showing live sync status until connectivity returns.',
                ],
                [
                    'q' => 'What currency does Maaldhis use?',
                    'a' => 'Maaldhis enforces Dollar ($ / USD) as the sole default currency across all stores, receipts, credit records, dental invoices, and executive summaries—eliminating exchange-rate confusion.',
                ],
                [
                    'q' => 'How does the Pharmacy module prevent dispensing expired medicine?',
                    'a' => 'Maaldhis tracks inventory at the batch/lot and base_units level, prioritizes First-Expired, First-Out (FEFO) batches automatically, blocks expired lots, and supports Partial Dispensing with dispensed_quantity tracking.',
                ],
                [
                    'q' => 'How is this marketing site connected to the Maaldhis SaaS app?',
                    'a' => 'This landing page deploys independently on its own domain and links Sign In and Start Free directly to your configured Maaldhis SaaS application URL without sharing cookies or sessions.',
                ],
            ],
            'contact_email' => 'support@maaldhis.com',
            'contact_phone' => '',
            'footer_tagline' => 'Multi-Industry SaaS ERP & POS ($ USD)',
        ];
    }

    private function loadMergedConfig(): array
    {
        $defaults = self::defaultConfig();
        if (!Schema::hasTable('system_settings')) {
            return $defaults;
        }

        $row = SystemSetting::where('setting_key', self::SETTING_KEY)->first();
        if (!$row || empty($row->setting_value)) {
            return $defaults;
        }

        $decoded = json_decode((string) $row->setting_value, true);
        if (!is_array($decoded)) {
            return $defaults;
        }

        return array_merge($defaults, array_filter($decoded, fn ($v) => $v !== null));
    }

    /**
     * Super Admin: retrieve editable landing page configuration.
     */
    public function adminShow(): JsonResponse
    {
        return response()->json([
            'config' => $this->loadMergedConfig(),
        ]);
    }

    /**
     * Super Admin: update landing page configuration.
     */
    public function adminUpdate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'hero_badge' => 'required|string|max:120',
            'hero_headline' => 'required|string|max:240',
            'hero_subheadline' => 'required|string|max:600',
            'primary_cta_label' => 'required|string|max:60',
            'secondary_cta_label' => 'required|string|max:60',
            'highlights' => 'nullable|array|max:6',
            'highlights.*' => 'string|max:80',
            'faqs' => 'nullable|array|max:15',
            'faqs.*.q' => 'required|string|max:255',
            'faqs.*.a' => 'required|string|max:1200',
            'contact_email' => 'nullable|string|max:120',
            'contact_phone' => 'nullable|string|max:60',
            'footer_tagline' => 'nullable|string|max:160',
        ]);

        $payload = array_merge(self::defaultConfig(), [
            'hero_badge' => trim($validated['hero_badge']),
            'hero_headline' => trim($validated['hero_headline']),
            'hero_subheadline' => trim($validated['hero_subheadline']),
            'primary_cta_label' => trim($validated['primary_cta_label']),
            'secondary_cta_label' => trim($validated['secondary_cta_label']),
            'highlights' => array_values(array_filter(array_map('trim', $validated['highlights'] ?? []))),
            'faqs' => array_values(array_map(fn ($f) => [
                'q' => trim((string) $f['q']),
                'a' => trim((string) $f['a']),
            ], $validated['faqs'] ?? [])),
            'contact_email' => trim((string) ($validated['contact_email'] ?? '')),
            'contact_phone' => trim((string) ($validated['contact_phone'] ?? '')),
            'footer_tagline' => trim((string) ($validated['footer_tagline'] ?? '')),
        ]);

        SystemSetting::updateOrCreate(
            ['setting_key' => self::SETTING_KEY],
            [
                'setting_value' => json_encode($payload),
                'description' => 'Public landing page editorial content and contact configuration',
            ]
        );

        AuditLog::create([
            'admin_user_id' => $request->user()?->id,
            'action' => 'landing_page_settings_updated',
            'entity_type' => 'system_setting',
            'entity_id' => self::SETTING_KEY,
            'details' => [
                'hero_headline' => $payload['hero_headline'],
                'faqs_count' => count($payload['faqs']),
            ],
        ]);

        return response()->json([
            'success' => true,
            'config' => $payload,
        ]);
    }

    /**
     * Public: return sanitized landing page content (zero tenant/store data).
     */
    public function publicConfig(): JsonResponse
    {
        return response()->json([
            'config' => $this->loadMergedConfig(),
        ]);
    }

    /**
     * Public: return active subscription plans configured in Admin Plans.
     */
    public function publicPlans(): JsonResponse
    {
        if (!Schema::hasTable('plans')) {
            return response()->json(['plans' => []]);
        }

        $plans = Plan::where('is_active', true)
            ->orderBy('monthly_price')
            ->orderBy('price')
            ->get([
                'id',
                'name',
                'monthly_price',
                'yearly_price',
                'price',
                'duration',
                'max_stores',
                'max_users',
                'max_devices',
                'storage_limit',
                'features',
            ])
            ->map(function (Plan $plan) {
                $rawFeatures = $plan->features;
                if (is_string($rawFeatures)) {
                    $decoded = json_decode($rawFeatures, true);
                    $rawFeatures = is_array($decoded) ? $decoded : [];
                }
                $enabledKeys = [];
                if (is_array($rawFeatures)) {
                    if (array_is_list($rawFeatures)) {
                        $enabledKeys = array_values(array_filter($rawFeatures, 'is_string'));
                    } else {
                        foreach ($rawFeatures as $k => $v) {
                            if ($v) {
                                $enabledKeys[] = (string) $k;
                            }
                        }
                    }
                }

                return [
                    'id' => $plan->id,
                    'name' => $plan->name,
                    'monthly_price' => round((float) ($plan->monthly_price ?? $plan->price ?? 0), 2),
                    'yearly_price' => round((float) ($plan->yearly_price ?? 0), 2),
                    'duration' => $plan->duration ?: 'monthly',
                    'max_stores' => (int) ($plan->max_stores ?? 1),
                    'max_users' => (int) ($plan->max_users ?? 1),
                    'max_devices' => (int) ($plan->max_devices ?? 1),
                    'storage_limit' => (int) ($plan->storage_limit ?? 1),
                    'enabled_features' => $enabledKeys,
                ];
            })
            ->values();

        return response()->json([
            'plans' => $plans,
        ]);
    }
}

