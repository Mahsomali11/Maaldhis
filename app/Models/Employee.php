<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Employee extends Model
{
    use HasUuids;

    protected $table = 'employees';
    protected $guarded = [];

    protected $casts = [
        'basic_salary' => 'decimal:2',
        'hire_date' => 'date:Y-m-d',
    ];

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }

    public function departmentRelation()
    {
        return $this->belongsTo(Department::class, 'department_id');
    }

    public function shift()
    {
        return $this->belongsTo(WorkShift::class, 'shift_id');
    }

    public function attendanceLogs()
    {
        return $this->hasMany(AttendanceLog::class, 'employee_id');
    }

    public function dailySummaries()
    {
        return $this->hasMany(AttendanceDailySummary::class, 'employee_id');
    }

    public function leaveRequests()
    {
        return $this->hasMany(LeaveRequest::class, 'employee_id');
    }

    public function biometricSyncs()
    {
        return $this->hasMany(BiometricDeviceUserSync::class, 'employee_id');
    }
}

