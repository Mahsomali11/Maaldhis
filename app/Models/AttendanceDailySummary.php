<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class AttendanceDailySummary extends Model
{
    use HasUuids;

    protected $table = 'attendance_daily_summaries';
    protected $guarded = [];

    protected $casts = [
        'attendance_date' => 'date:Y-m-d',
        'first_in_at' => 'datetime',
        'last_out_at' => 'datetime',
        'scheduled_start_at' => 'datetime',
        'scheduled_end_at' => 'datetime',
        'early_minutes' => 'integer',
        'late_minutes' => 'integer',
        'worked_minutes' => 'integer',
        'overtime_minutes' => 'integer',
    ];

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }

    public function employee()
    {
        return $this->belongsTo(Employee::class, 'employee_id');
    }
}

