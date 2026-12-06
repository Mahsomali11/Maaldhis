<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\BusinessModel;
use App\Models\Store;
use App\Support\PerformanceCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Serves and manages central business models synchronized across Admin and Registration.
 */
class AdminBusinessModelController extends Controller
{
    public const ALLOWED_BADGE_COLORS = [
        'emerald', 'amber', 'cyan', 'teal', 'indigo', 'purple', 'rose', 'blue',
    ];

    /**
     * Public endpoint: active business models available on registration & store creation.
     */
    public function publicIndex(): JsonResponse
    {
        return response()->json(PerformanceCache::getActiveBusinessModels());
    }

    /**
     * Admin endpoint: all business models (active and inactive) with store usage counts.
     */
    public function adminIndex(): JsonResponse
    {
        $models = PerformanceCache::getAllBusinessModels();
        $counts = Store::select('business_type', DB::raw('COUNT(*) as total'))
            ->groupBy('business_type')
            ->pluck('total', 'business_type')
            ->all();

        $enriched = array_map(function (array $m) use ($counts) {
            $m['stores_count'] = (int) ($counts[$m['slug']] ?? 0);
            return $m;
        }, $models);

        return response()->json($enriched);
    }

    /**
     * Admin endpoint: create a new business model and immediately publish to registration.
     */
    public function store(Request $request): JsonResponse
    {
        BusinessModel::ensureDefaultsSeeded();

        $rawSlug = trim((string) ($request->input('slug') ?: $request->input('name', '')));
        $normalizedSlug = BusinessModel::normalizeSlug($rawSlug);
        $request->merge(['slug' => $normalizedSlug]);

        $validated = $request->validate([
            'name' => 'required|string|min:2|max:120',
            'slug' => [
                'required',
                'string',
                'min:2',
                'max:80',
                'regex:/^[a-z0-9]+(?:_[a-z0-9]+)*$/',
                Rule::unique('business_models', 'slug'),
            ],
            'description' => 'nullable|string|max:500',
            'badge_color' => ['nullable', 'string', Rule::in(self::ALLOWED_BADGE_COLORS)],
            'default_landing_route' => ['nullable', 'string', Rule::in(['/dashboard', '/dental/dashboard', '/pharmacy/dashboard', '/hrm-dashboard', '/restaurant/dashboard'])],
            'has_pharmacy_module' => 'nullable|boolean',
            'is_active' => 'nullable|boolean',
            'sort_order' => 'nullable|integer|min:0|max:9999',
        ], [
            'slug.unique' => 'A business model with this identifier slug already exists.',
            'slug.regex' => 'Slug must contain lowercase letters, numbers, and underscores only.',
        ]);

        $landingRoute = $validated['default_landing_route'] ?? '/dashboard';
        $hasPharmacy = $normalizedSlug === 'pharmacy'
            || $landingRoute === '/pharmacy/dashboard'
            || (bool) ($validated['has_pharmacy_module'] ?? false);

        $model = BusinessModel::create([
            'name' => trim($validated['name']),
            'slug' => $normalizedSlug,
            'description' => trim((string) ($validated['description'] ?? '')) ?: null,
            'badge_color' => $validated['badge_color'] ?? 'indigo',
            'default_landing_route' => $landingRoute,
            'has_pharmacy_module' => $hasPharmacy,
            'is_active' => array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : true,
            'is_system' => false,
            'sort_order' => $validated['sort_order'] ?? ((int) BusinessModel::max('sort_order') + 10),
        ]);

        return response()->json($model, 201);
    }

    /**
     * Admin endpoint: update or activate/deactivate a business model.
     */
    public function update(Request $request, string $id): JsonResponse
    {
        $model = BusinessModel::findOrFail($id);

        $validated = $request->validate([
            'name' => 'sometimes|required|string|min:2|max:120',
            'description' => 'nullable|string|max:500',
            'badge_color' => ['nullable', 'string', Rule::in(self::ALLOWED_BADGE_COLORS)],
            'default_landing_route' => ['nullable', 'string', Rule::in(['/dashboard', '/dental/dashboard', '/pharmacy/dashboard', '/hrm-dashboard', '/restaurant/dashboard'])],
            'has_pharmacy_module' => 'nullable|boolean',
            'is_active' => 'nullable|boolean',
            'sort_order' => 'nullable|integer|min:0|max:9999',
        ]);

        if (isset($validated['name'])) {
            $validated['name'] = trim($validated['name']);
        }
        if (array_key_exists('description', $validated)) {
            $validated['description'] = trim((string) ($validated['description'] ?? '')) ?: null;
        }
        if ($model->is_system) {
            // Protect core system routing behavior on built-in models
            unset($validated['default_landing_route'], $validated['has_pharmacy_module']);
            if ($model->slug === 'standard_retail' && array_key_exists('is_active', $validated) && !$validated['is_active']) {
                return response()->json([
                    'message' => 'Standard Retail cannot be deactivated because it serves as the platform default.',
                ], 422);
            }
        }

        $model->update($validated);
        return response()->json($model->fresh());
    }

    /**
     * Admin endpoint: delete a custom unused business model.
     */
    public function destroy(string $id): JsonResponse
    {
        $model = BusinessModel::findOrFail($id);

        if ($model->is_system) {
            return response()->json([
                'message' => 'Built-in system business models cannot be deleted. You may edit or disable optional models instead.',
            ], 422);
        }

        if (Store::where('business_type', $model->slug)->exists()) {
            return response()->json([
                'message' => 'This business model is assigned to existing stores and cannot be deleted. Deactivate it to hide it from new registrations instead.',
            ], 422);
        }

        $model->delete();
        return response()->json(['deleted' => true]);
    }
}

