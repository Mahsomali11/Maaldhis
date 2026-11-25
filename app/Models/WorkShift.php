<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class WorkShift extends Model
{
    use HasUuids;

    protected $table = 'work_shifts';
    protected $guarded = [];

    protected $casts = [
        'grace_minutes' => 'integer',
        'work_days_json' => 'array',
        'is_default' => 'boolean',
    ];

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }

    public function employees()
    {
        return $this->hasMany(Employee::class, 'shift_id');
    }
}

