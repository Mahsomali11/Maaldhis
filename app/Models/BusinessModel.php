<?php

namespace App\Models;

use App\Support\PerformanceCache;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/**
 * Central platform catalog of configurable store business models/types.
 */
class BusinessModel extends Model
{
    use HasUuids;

    protected $table = 'business_models';

    protected $guarded = [];

    protected $casts = [
        'has_pharmacy_module' => 'boolean',
        'is_active' => 'boolean',
        'is_system' => 'boolean',
        'sort_order' => 'integer',
    ];

    public const DEFAULT_MODELS = [
        [
            'slug' => 'standard_retail',
            'name' => 'Standard Retail',
            'description' => 'General POS, integer item quantities & standard inventory',
            'badge_color' => 'emerald',
            'default_landing_route' => '/dashboard',
            'has_pharmacy_module' => false,
            'is_active' => true,
            'is_system' => true,
            'sort_order' => 10,
        ],
        [
            'slug' => 'grocery_bulk',
            'name' => 'Grocery / Bulk Retail',
            'description' => 'Fractional decimal quantities & wholesale/retail dual-unit conversion',
            'badge_color' => 'amber',
            'default_landing_route' => '/dashboard',
            'has_pharmacy_module' => false,
            'is_active' => true,
            'is_system' => true,
            'sort_order' => 20,
        ],
        [
            'slug' => 'dental_clinic',
            'name' => 'Dental Clinic',
            'description' => 'Patients, appointments, odontogram charting & treatment billing',
            'badge_color' => 'cyan',
            'default_landing_route' => '/dental/dashboard',
            'has_pharmacy_module' => false,
            'is_active' => true,
            'is_system' => true,
            'sort_order' => 30,
        ],
        [
            'slug' => 'restaurant',
            'name' => 'Full Restaurant Pro',
            'description' => 'Tables & zones, Dine-In/Takeaway/Delivery, KOT kitchen flow, modifiers, wastage & IFRS accounting',
            'badge_color' => 'rose',
            'default_landing_route' => '/restaurant/dashboard',
            'has_pharmacy_module' => false,
            'is_active' => true,
            'is_system' => true,
            'sort_order' => 35,
        ],
        [
            'slug' => 'pharmacy',
            'name' => 'Pharmacy & Dispensary',
            'description' => 'Brand/generic drug catalog, multi-unit packaging, FEFO batches & prescriptions',
            'badge_color' => 'teal',
            'default_landing_route' => '/pharmacy/dashboard',
            'has_pharmacy_module' => true,
            'is_active' => true,
            'is_system' => true,
            'sort_order' => 40,
        ],
        [
            'slug' => 'hrm',
            'name' => 'HRM & Biometric Attendance',
            'description' => 'Workforce directory, universal biometric devices, shifts, leaves & smart attendance analytics',
            'badge_color' => 'indigo',
            'default_landing_route' => '/dashboard',
            'has_pharmacy_module' => false,
            'is_active' => true,
            'is_system' => true,
            'sort_order' => 50,
        ],
    ];

    protected static function booted(): void
    {
        static::saved(function () {
            PerformanceCache::forgetBusinessModels();
        });

        static::deleted(function () {
            PerformanceCache::forgetBusinessModels();
        });
    }

    /**
     * Normalize any user-provided label/slug into a safe snake_case slug.
     */
    public static function normalizeSlug(string $value): string
    {
        $slug = Str::slug(trim($value), '_');
        $slug = preg_replace('/_+/', '_', (string) $slug);
        $slug = trim((string) $slug, '_');
        return substr($slug, 0, 80);
    }

    /**
     * Seed default system business models idempotently if missing.
     */
    public static function ensureDefaultsSeeded(): void
    {
        foreach (self::DEFAULT_MODELS as $defaults) {
            if (!static::where('slug', $defaults['slug'])->exists()) {
                static::create($defaults);
            }
        }
    }
}

