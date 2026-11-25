<?php

namespace App\Models\Scopes;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;

class StaffActivityScope implements Scope
{
    protected $column;

    public function __construct($column)
    {
        $this->column = $column;
    }

    public function apply(Builder $builder, Model $model)
    {
        $user = request()->user();
        if (!$user) {
            // Fallback just in case
            $user = auth()->guard('sanctum')->user();
        }
        if (!$user) return;

        $ctx = \App\Support\PerformanceCache::getUserAccessContext($user->id, $user->email ?? null);
        $role = strtolower((string) ($ctx['role'] ?? ''));
        if ($ctx['is_admin'] || $ctx['is_owner'] || in_array($role, ['pharmacy_manager', 'clinic_admin'], true)) {
            return;
        }

        // 3. User is staff, restrict to their own activities
        $columns = (array) $this->column;
        $builder->where(function($q) use ($columns, $model, $user) {
            foreach ($columns as $index => $col) {
                if ($index === 0) {
                    $q->where($model->getTable() . '.' . $col, $user->id);
                } else {
                    $q->orWhere($model->getTable() . '.' . $col, $user->id);
                }
            }
        });
    }
}
