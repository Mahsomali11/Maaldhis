<?php

namespace App\Http\Controllers;

use App\Models\AttendanceDailySummary;
use App\Models\AttendanceLog;
use App\Models\BiometricDevice;
use App\Models\BiometricDeviceUserSync;
use App\Models\Department;
use App\Models\Employee;
use App\Models\LeaveRequest;
use App\Models\Store;
use App\Models\WorkShift;
use App\Services\AttendanceService;
use App\Support\StoreAccessHelper;
use Carbon\Carbon;
use Carbon\CarbonPeriod;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class HrmAttendanceController extends Controller
{
    public function __construct(protected AttendanceService $attendance)
    {
    }

    /**
     * Resolve and validate the tenant store_id from the request.
     */
    protected function resolveStoreId(Request $request): ?string
    {
        $storeId = $request->query('store_id')
            ?? $request->input('store_id')
            ?? $request->query('eq.store_id')
            ?? $request->input('eq.store_id');

        if (is_string($storeId) && str_starts_with($storeId, 'eq.')) {
            $storeId = substr($storeId, 3);
        }

        if (!$storeId) {
            $store = StoreAccessHelper::resolveActiveStore($request);
            $storeId = $store?->id;
        }

        if (!$storeId || !Store::where('id', $storeId)->exists()) {
            return null;
        }

        $this->attendance->ensureDefaultShift((string) $storeId);
        $this->attendance->ensureDefaultDepartment((string) $storeId);
        return (string) $storeId;
    }

    /**
     * Universal Biometric Device Push / Webhook Ingestion Endpoint.
     * Authenticates by device token/key and accepts ZKTeco, Hikvision, Suprema, or generic JSON/ATTLOG payloads.
     */
    public function ingestBiometricWebhook(Request $request)
    {
        $token = $request->header('X-Device-Token')
            ?? $request->header('X-Biometric-Key')
            ?? $request->bearerToken()
            ?? $request->query('api_token')
            ?? $request->query('device_token')
            ?? $request->input('api_token')
            ?? $request->input('device_token')
            ?? $request->input('api_key');

        if (!$token || !is_string($token)) {
            return response()->json([
                'error' => 'Missing biometric device token (provide X-Device-Token header, Bearer token, or api_token).',
            ], 401);
        }

        $device = BiometricDevice::where('api_token_or_key', trim($token))->first();
        if (!$device || $device->status === 'inactive') {
            return response()->json([
                'error' => 'Invalid or inactive biometric device token.',
            ], 401);
        }

        $storeId = (string) $device->store_id;
        $requestedStoreId = $request->query('store_id') ?? $request->input('store_id');
        if ($requestedStoreId && (string) $requestedStoreId !== $storeId) {
            return response()->json([
                'error' => 'Device token does not match the specified store_id.',
            ], 403);
        }

        $payload = $request->all();
        $rawBody = trim((string) $request->getContent());
        if (empty($payload['records']) && empty($payload['punches']) && empty($payload['raw_attlog']) && $rawBody !== '' && !str_starts_with($rawBody, '{') && !str_starts_with($rawBody, '[')) {
            $payload['raw_attlog'] = $rawBody;
        }

        $result = $this->attendance->ingestBiometricPayload($storeId, $device, $payload, 'biometric');
        $targetDate = $request->input('date') ? Carbon::parse($request->input('date'))->toDateString() : now()->toDateString();

        return response()->json([
            'success' => true,
            'store_id' => $storeId,
            'device_id' => $device->id,
            'device_name' => $device->device_name,
            'processed' => $result['processed'],
            'created' => $result['created'],
            'duplicates_skipped' => $result['duplicates_skipped'],
            'unmatched_identifiers' => $result['unmatched_identifiers'],
            'summaries_updated' => $result['summaries_updated'],
            'top_early_arrivals' => $this->attendance->getDailyTopEarlyArrivals($storeId, $targetDate, 3),
        ]);
    }

    /**
     * Load HRM & Attendance overview data (shifts, employees, devices, leave requests, today's top 3 early arrivals).
     */
    public function overview(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $date = $request->query('date')
            ? Carbon::parse($request->query('date'))->toDateString()
            : now()->toDateString();

        $shifts = WorkShift::withCount('employees')
            ->where('store_id', $storeId)
            ->orderByDesc('is_default')
            ->orderBy('name')
            ->get();

        $departments = Department::with(['manager:id,employee_code,full_name,position'])
            ->withCount('employees')
            ->where('store_id', $storeId)
            ->orderBy('code')
            ->orderBy('name')
            ->get();

        $employees = Employee::with([
            'shift:id,name,start_time,end_time,grace_minutes',
            'departmentRelation:id,name,code,status',
            'biometricSyncs:id,employee_id,biometric_device_id,action,status,attempts,last_attempted_at,synced_at,response_message',
        ])
            ->where('store_id', $storeId)
            ->orderBy('employee_code')
            ->orderBy('full_name')
            ->get()
            ->map(function (Employee $emp) {
                $emp->setAttribute('biometric_sync_summary', $this->summarizeSyncs($emp->biometricSyncs));
                return $emp;
            });

        $devices = BiometricDevice::where('store_id', $storeId)
            ->withCount([
                'userSyncs as synced_users_count' => fn($q) => $q->where('status', 'synced'),
                'userSyncs as pending_users_count' => fn($q) => $q->where('status', 'pending'),
                'userSyncs as failed_users_count' => fn($q) => $q->where('status', 'failed'),
            ])
            ->orderBy('created_at', 'desc')
            ->get();

        $recentUserSyncs = BiometricDeviceUserSync::with([
            'employee:id,employee_code,full_name,biometric_user_id',
            'device:id,device_name,brand_or_model',
        ])
            ->where('store_id', $storeId)
            ->orderByDesc('updated_at')
            ->limit(40)
            ->get();

        $leaves = LeaveRequest::with('employee:id,employee_code,full_name,department,position')
            ->where('store_id', $storeId)
            ->orderByDesc('created_at')
            ->limit(200)
            ->get();

        $topEarlyArrivals = $this->attendance->getDailyTopEarlyArrivals($storeId, $date, 3);

        $todaySummaries = AttendanceDailySummary::where('store_id', $storeId)
            ->whereDate('attendance_date', $date)
            ->get()
            ->keyBy('employee_id');

        $approvedLeavesToday = LeaveRequest::where('store_id', $storeId)
            ->where('status', 'approved')
            ->whereDate('start_date', '<=', $date)
            ->whereDate('end_date', '>=', $date)
            ->pluck('employee_id')
            ->flip();

        $activeEmployees = $employees->where('status', '!=', 'inactive');
        $presentCount = 0;
        $lateCount = 0;
        $earlyCount = 0;
        $absentCount = 0;
        $onLeaveCount = 0;

        foreach ($activeEmployees as $emp) {
            $sum = $todaySummaries->get($emp->id);
            if ($sum) {
                if ($sum->status === 'present' || $sum->status === 'half_day') {
                    $presentCount++;
                } elseif ($sum->status === 'late') {
                    $lateCount++;
                } elseif ($sum->status === 'on_leave') {
                    $onLeaveCount++;
                } else {
                    $absentCount++;
                }
                if ((int) $sum->early_minutes > 0) {
                    $earlyCount++;
                }
            } else {
                if ($emp->status === 'on_leave' || $approvedLeavesToday->has($emp->id)) {
                    $onLeaveCount++;
                } else {
                    $absentCount++;
                }
            }
        }

        $recentPunches = AttendanceLog::with([
            'employee:id,employee_code,full_name,department,position',
            'device:id,device_name,brand_or_model,location',
        ])
            ->where('store_id', $storeId)
            ->orderByDesc('punch_time')
            ->limit(15)
            ->get();

        return response()->json([
            'store_id' => $storeId,
            'date' => $date,
            'shifts' => $shifts,
            'departments' => $departments,
            'employees' => $employees,
            'devices' => $devices,
            'recent_user_syncs' => $recentUserSyncs,
            'leave_requests' => $leaves,
            'top_early_arrivals' => $topEarlyArrivals,
            'today_kpis' => [
                'total_employees' => $activeEmployees->count(),
                'present_count' => $presentCount,
                'late_count' => $lateCount,
                'early_arrivals_count' => $earlyCount,
                'absent_count' => $absentCount,
                'on_leave_count' => $onLeaveCount,
            ],
            'recent_punches' => $recentPunches,
        ]);
    }

    /**
     * Dual Report Mode 1: All Employees Attendance Report + Daily Top 3 Early Arrivals Spotlight.
     */
    public function allReport(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $from = $request->query('from')
            ? Carbon::parse($request->query('from'))->toDateString()
            : now()->toDateString();
        $to = $request->query('to')
            ? Carbon::parse($request->query('to'))->toDateString()
            : $from;
        $spotlightDate = $request->query('spotlight_date')
            ? Carbon::parse($request->query('spotlight_date'))->toDateString()
            : $to;

        $department = trim((string) $request->query('department', ''));
        $shiftId = trim((string) $request->query('shift_id', ''));
        $statusFilter = trim((string) $request->query('status', ''));
        $search = strtolower(trim((string) $request->query('search', '')));

        $employees = Employee::with('shift')
            ->where('store_id', $storeId)
            ->when($department !== '' && $department !== 'all', fn($q) => $q->where('department', $department))
            ->when($shiftId !== '' && $shiftId !== 'all', fn($q) => $q->where('shift_id', $shiftId))
            ->orderBy('employee_code')
            ->get()
            ->keyBy('id');

        $summaries = AttendanceDailySummary::where('store_id', $storeId)
            ->whereBetween('attendance_date', [$from, $to])
            ->whereIn('employee_id', $employees->keys())
            ->orderByDesc('attendance_date')
            ->orderBy('first_in_at')
            ->get();

        $approvedLeaves = LeaveRequest::where('store_id', $storeId)
            ->where('status', 'approved')
            ->whereDate('start_date', '<=', $to)
            ->whereDate('end_date', '>=', $from)
            ->get();

        $records = [];
        $summaryMap = [];
        foreach ($summaries as $sum) {
            $dateStr = Carbon::parse($sum->attendance_date)->toDateString();
            $summaryMap["{$sum->employee_id}|{$dateStr}"] = $sum;
        }

        // For single-day or multi-day ranges up to 31 days, ensure active employees without punch records show up as absent/on_leave on spotlight date
        $datesToInclude = [$spotlightDate];
        if ($from === $to) {
            $datesToInclude = [$from];
        }

        foreach ($summaries as $sum) {
            $emp = $employees->get($sum->employee_id);
            if (!$emp) {
                continue;
            }
            $records[] = $this->formatSummaryRecord($sum, $emp);
        }

        foreach ($datesToInclude as $dStr) {
            if ($dStr < $from || $dStr > $to) {
                continue;
            }
            foreach ($employees as $emp) {
                if ($emp->status === 'inactive') {
                    continue;
                }
                $key = "{$emp->id}|{$dStr}";
                if (isset($summaryMap[$key])) {
                    continue;
                }
                $onLeave = $approvedLeaves->first(function ($lv) use ($emp, $dStr) {
                    return $lv->employee_id === $emp->id
                        && Carbon::parse($lv->start_date)->toDateString() <= $dStr
                        && Carbon::parse($lv->end_date)->toDateString() >= $dStr;
                });
                $status = ($onLeave || $emp->status === 'on_leave') ? 'on_leave' : 'absent';
                $records[] = [
                    'id' => "virtual-{$emp->id}-{$dStr}",
                    'employee_id' => $emp->id,
                    'employee_code' => $emp->employee_code,
                    'full_name' => $emp->full_name,
                    'department' => $emp->department ?: 'General',
                    'position' => $emp->position ?: 'Staff',
                    'shift_id' => $emp->shift_id,
                    'shift_name' => $emp->shift?->name ?: 'General Shift',
                    'shift_start_time' => $emp->shift?->start_time ?: '08:00',
                    'shift_end_time' => $emp->shift?->end_time ?: '17:00',
                    'attendance_date' => $dStr,
                    'first_in_at' => null,
                    'first_in_time' => null,
                    'last_out_at' => null,
                    'last_out_time' => null,
                    'early_minutes' => 0,
                    'late_minutes' => 0,
                    'worked_minutes' => 0,
                    'worked_hours' => 0,
                    'overtime_minutes' => 0,
                    'overtime_hours' => 0,
                    'status' => $status,
                    'note' => $onLeave ? "Approved Leave: {$onLeave->leave_type}" : null,
                ];
            }
        }

        // Filter & sort records
        $filtered = array_values(array_filter($records, function ($r) use ($statusFilter, $search) {
            if ($statusFilter !== '' && $statusFilter !== 'all' && $r['status'] !== $statusFilter) {
                return false;
            }
            if ($search !== '') {
                $hay = strtolower($r['full_name'] . ' ' . $r['employee_code'] . ' ' . $r['department'] . ' ' . $r['position']);
                if (!str_contains($hay, $search)) {
                    return false;
                }
            }
            return true;
        }));

        usort($filtered, function ($a, $b) {
            if ($a['attendance_date'] !== $b['attendance_date']) {
                return strcmp($b['attendance_date'], $a['attendance_date']);
            }
            if ($a['first_in_at'] && $b['first_in_at']) {
                return strcmp($a['first_in_at'], $b['first_in_at']);
            }
            if ($a['first_in_at']) return -1;
            if ($b['first_in_at']) return 1;
            return strcmp($a['employee_code'], $b['employee_code']);
        });

        $kpis = [
            'total_employees' => $employees->where('status', '!=', 'inactive')->count(),
            'total_records' => count($filtered),
            'present_count' => count(array_filter($filtered, fn($r) => $r['status'] === 'present')),
            'late_count' => count(array_filter($filtered, fn($r) => $r['status'] === 'late')),
            'early_arrivals_count' => count(array_filter($filtered, fn($r) => $r['early_minutes'] > 0)),
            'absent_count' => count(array_filter($filtered, fn($r) => $r['status'] === 'absent')),
            'on_leave_count' => count(array_filter($filtered, fn($r) => $r['status'] === 'on_leave')),
            'total_worked_minutes' => array_sum(array_column($filtered, 'worked_minutes')),
            'total_overtime_minutes' => array_sum(array_column($filtered, 'overtime_minutes')),
        ];

        return response()->json([
            'store_id' => $storeId,
            'from' => $from,
            'to' => $to,
            'spotlight_date' => $spotlightDate,
            'top_early_arrivals' => $this->attendance->getDailyTopEarlyArrivals($storeId, $spotlightDate, 3),
            'kpis' => $kpis,
            'records' => $filtered,
        ]);
    }

    /**
     * Dual Report Mode 2: Personal Attendance Report for a selected employee over a date range.
     */
    public function personalReport(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $from = $request->query('from')
            ? Carbon::parse($request->query('from'))->toDateString()
            : now()->startOfMonth()->toDateString();
        $to = $request->query('to')
            ? Carbon::parse($request->query('to'))->toDateString()
            : now()->toDateString();

        $employeeId = $request->query('employee_id');
        $employee = $employeeId
            ? Employee::with('shift')->where('store_id', $storeId)->where('id', $employeeId)->first()
            : Employee::with('shift')->where('store_id', $storeId)->orderBy('employee_code')->first();

        if (!$employee) {
            return response()->json([
                'store_id' => $storeId,
                'from' => $from,
                'to' => $to,
                'employee' => null,
                'kpis' => [
                    'days_present' => 0,
                    'on_time_or_early_days' => 0,
                    'early_arrivals_count' => 0,
                    'total_early_minutes' => 0,
                    'late_count' => 0,
                    'total_late_minutes' => 0,
                    'days_absent' => 0,
                    'days_on_leave' => 0,
                    'total_worked_minutes' => 0,
                    'total_worked_hours' => 0,
                    'total_overtime_minutes' => 0,
                    'total_overtime_hours' => 0,
                ],
                'records' => [],
                'logs' => [],
            ]);
        }

        $summaries = AttendanceDailySummary::where('store_id', $storeId)
            ->where('employee_id', $employee->id)
            ->whereBetween('attendance_date', [$from, $to])
            ->orderByDesc('attendance_date')
            ->get();

        $logs = AttendanceLog::with('device:id,device_name,brand_or_model')
            ->where('store_id', $storeId)
            ->where('employee_id', $employee->id)
            ->whereDate('punch_time', '>=', $from)
            ->whereDate('punch_time', '<=', $to)
            ->orderByDesc('punch_time')
            ->get();

        $records = $summaries->map(fn($s) => $this->formatSummaryRecord($s, $employee))->values()->all();

        $daysPresent = count(array_filter($records, fn($r) => in_array($r['status'], ['present', 'late', 'half_day'], true)));
        $onTimeOrEarly = count(array_filter($records, fn($r) => $r['first_in_at'] !== null && $r['late_minutes'] === 0));
        $earlyCount = count(array_filter($records, fn($r) => $r['early_minutes'] > 0));
        $totalEarlyMins = array_sum(array_column($records, 'early_minutes'));
        $lateCount = count(array_filter($records, fn($r) => $r['late_minutes'] > 0 || $r['status'] === 'late'));
        $totalLateMins = array_sum(array_column($records, 'late_minutes'));
        $daysAbsent = count(array_filter($records, fn($r) => $r['status'] === 'absent'));
        $daysOnLeave = count(array_filter($records, fn($r) => $r['status'] === 'on_leave'));
        $workedMins = array_sum(array_column($records, 'worked_minutes'));
        $overtimeMins = array_sum(array_column($records, 'overtime_minutes'));

        return response()->json([
            'store_id' => $storeId,
            'from' => $from,
            'to' => $to,
            'employee' => $employee,
            'kpis' => [
                'days_present' => $daysPresent,
                'on_time_or_early_days' => $onTimeOrEarly,
                'early_arrivals_count' => $earlyCount,
                'total_early_minutes' => $totalEarlyMins,
                'late_count' => $lateCount,
                'total_late_minutes' => $totalLateMins,
                'days_absent' => $daysAbsent,
                'days_on_leave' => $daysOnLeave,
                'total_worked_minutes' => $workedMins,
                'total_worked_hours' => round($workedMins / 60, 2),
                'total_overtime_minutes' => $overtimeMins,
                'total_overtime_hours' => round($overtimeMins / 60, 2),
            ],
            'records' => $records,
            'logs' => $logs,
        ]);
    }

    protected function formatSummaryRecord(AttendanceDailySummary $sum, Employee $emp): array
    {
        return [
            'id' => $sum->id,
            'employee_id' => $emp->id,
            'employee_code' => $emp->employee_code,
            'full_name' => $emp->full_name,
            'department' => $emp->department ?: 'General',
            'position' => $emp->position ?: 'Staff',
            'shift_id' => $emp->shift_id,
            'shift_name' => $emp->shift?->name ?: 'General Shift',
            'shift_start_time' => $emp->shift?->start_time ?: '08:00',
            'shift_end_time' => $emp->shift?->end_time ?: '17:00',
            'attendance_date' => Carbon::parse($sum->attendance_date)->toDateString(),
            'first_in_at' => $sum->first_in_at ? Carbon::parse($sum->first_in_at)->format('Y-m-d H:i:s') : null,
            'first_in_time' => $sum->first_in_at ? Carbon::parse($sum->first_in_at)->format('h:i A') : null,
            'last_out_at' => $sum->last_out_at ? Carbon::parse($sum->last_out_at)->format('Y-m-d H:i:s') : null,
            'last_out_time' => $sum->last_out_at ? Carbon::parse($sum->last_out_at)->format('h:i A') : null,
            'early_minutes' => (int) $sum->early_minutes,
            'late_minutes' => (int) $sum->late_minutes,
            'worked_minutes' => (int) $sum->worked_minutes,
            'worked_hours' => round(((int) $sum->worked_minutes) / 60, 2),
            'overtime_minutes' => (int) $sum->overtime_minutes,
            'overtime_hours' => round(((int) $sum->overtime_minutes) / 60, 2),
            'status' => $sum->status,
            'note' => $sum->note,
        ];
    }

    /**
     * List all managed Departments for the store.
     */
    public function indexDepartments(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $departments = Department::with(['manager:id,employee_code,full_name,position'])
            ->withCount('employees')
            ->where('store_id', $storeId)
            ->orderBy('code')
            ->orderBy('name')
            ->get();

        return response()->json([
            'store_id' => $storeId,
            'departments' => $departments,
        ]);
    }

    /**
     * Create a managed Department.
     */
    public function storeDepartment(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'code' => [
                'nullable',
                'string',
                'max:40',
                Rule::unique('departments', 'code')->where('store_id', $storeId),
            ],
            'manager_employee_id' => ['nullable', 'uuid'],
            'description' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', Rule::in(['active', 'inactive'])],
        ]);

        $code = !empty($validated['code'])
            ? strtoupper(trim($validated['code']))
            : $this->generateNextDepartmentCode($storeId);

        $department = Department::create([
            'store_id' => $storeId,
            'name' => trim($validated['name']),
            'code' => $code,
            'manager_employee_id' => !empty($validated['manager_employee_id']) ? $validated['manager_employee_id'] : null,
            'description' => !empty($validated['description']) ? trim($validated['description']) : null,
            'status' => $validated['status'] ?? 'active',
        ]);

        return response()->json([
            'department' => $department->load('manager:id,employee_code,full_name,position')->loadCount('employees'),
            'message' => "Department {$department->name} ({$department->code}) created.",
        ], 201);
    }

    protected function generateNextDepartmentCode(string $storeId): string
    {
        $count = Department::where('store_id', $storeId)->count() + 1;
        do {
            $candidate = sprintf('DEPT-%03d', $count++);
        } while (Department::where('store_id', $storeId)->where('code', $candidate)->exists());

        return $candidate;
    }

    /**
     * Update a managed Department and keep linked employees' department name in sync.
     */
    public function updateDepartment(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $department = Department::where('store_id', $storeId)->where('id', $id)->first();
        if (!$department) {
            return response()->json(['error' => 'Department not found'], 404);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'code' => [
                'sometimes',
                'string',
                'max:40',
                Rule::unique('departments', 'code')->where('store_id', $storeId)->ignore($department->id),
            ],
            'manager_employee_id' => ['nullable', 'uuid'],
            'description' => ['nullable', 'string', 'max:255'],
            'status' => ['sometimes', Rule::in(['active', 'inactive'])],
        ]);

        if (isset($validated['name'])) {
            $validated['name'] = trim($validated['name']);
        }
        if (isset($validated['code'])) {
            $validated['code'] = strtoupper(trim($validated['code']));
        }

        $department->update($validated);

        if (isset($validated['name'])) {
            Employee::where('store_id', $storeId)
                ->where('department_id', $department->id)
                ->update(['department' => $department->name]);
        }

        return response()->json([
            'department' => $department->fresh(['manager:id,employee_code,full_name,position'])->loadCount('employees'),
            'message' => 'Department updated successfully.',
        ]);
    }

    /**
     * Delete a managed Department.
     */
    public function destroyDepartment(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $department = Department::where('store_id', $storeId)->where('id', $id)->first();
        if (!$department) {
            return response()->json(['error' => 'Department not found'], 404);
        }

        if (Department::where('store_id', $storeId)->count() <= 1) {
            return response()->json(['error' => 'Cannot delete the only department in this workspace.'], 422);
        }

        $department->delete();
        return response()->json(['message' => 'Department deleted successfully.']);
    }

    /**
     * Resolve or auto-create a Department record for an employee.
     */
    protected function resolveEmployeeDepartment(string $storeId, ?string $departmentId, ?string $departmentName): ?Department
    {
        if ($departmentId) {
            $byId = Department::where('store_id', $storeId)->where('id', $departmentId)->first();
            if ($byId) {
                return $byId;
            }
        }

        $cleanName = trim((string) ($departmentName ?: 'General'));
        $byName = Department::where('store_id', $storeId)
            ->whereRaw('LOWER(name) = ?', [strtolower($cleanName)])
            ->first();

        if ($byName) {
            return $byName;
        }

        return Department::create([
            'store_id' => $storeId,
            'name' => $cleanName,
            'code' => $this->generateNextDepartmentCode($storeId),
            'status' => 'active',
        ]);
    }

    /**
     * Comprehensive Employee Detail Profile & Monthly Attendance Report (`GET /api/hrm/employees/{id}`).
     */
    public function employeeShow(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $employee = Employee::with(['shift', 'departmentRelation:id,name,code,status'])
            ->where('store_id', $storeId)
            ->where('id', $id)
            ->first();

        if (!$employee) {
            return response()->json(['error' => 'Employee not found'], 404);
        }

        $monthParam = trim((string) $request->query('month', now()->format('Y-m')));
        if (!preg_match('/^\d{4}-\d{2}$/', $monthParam)) {
            $monthParam = now()->format('Y-m');
        }

        $monthStart = Carbon::parse("{$monthParam}-01")->startOfMonth();
        $monthEnd = (clone $monthStart)->endOfMonth();
        $from = $monthStart->toDateString();
        $to = $monthEnd->toDateString();
        $todayStr = now()->toDateString();

        $summaries = AttendanceDailySummary::where('store_id', $storeId)
            ->where('employee_id', $employee->id)
            ->whereBetween('attendance_date', [$from, $to])
            ->orderByDesc('attendance_date')
            ->get();

        $summaryByDate = [];
        foreach ($summaries as $sum) {
            $summaryByDate[Carbon::parse($sum->attendance_date)->toDateString()] = $sum;
        }

        $approvedLeaves = LeaveRequest::where('store_id', $storeId)
            ->where('employee_id', $employee->id)
            ->where('status', 'approved')
            ->whereDate('start_date', '<=', $to)
            ->whereDate('end_date', '>=', $from)
            ->get();

        $workDays = $employee->shift?->work_days_json;
        if (!is_array($workDays) || empty($workDays)) {
            $workDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        }

        $calendarDays = [];
        $period = CarbonPeriod::create($from, $to);
        foreach ($period as $dt) {
            $dStr = $dt->toDateString();
            $weekdayShort = $dt->format('D'); // Mon, Tue, ...
            $sum = $summaryByDate[$dStr] ?? null;

            $leaveOnDay = $approvedLeaves->first(function ($lv) use ($dStr) {
                return Carbon::parse($lv->start_date)->toDateString() <= $dStr
                    && Carbon::parse($lv->end_date)->toDateString() >= $dStr;
            });

            if ($sum) {
                $rec = $this->formatSummaryRecord($sum, $employee);
                $calendarDays[] = [
                    'date' => $dStr,
                    'day' => (int) $dt->format('j'),
                    'weekday' => $weekdayShort,
                    'status' => $rec['status'],
                    'first_in_time' => $rec['first_in_time'],
                    'last_out_time' => $rec['last_out_time'],
                    'early_minutes' => $rec['early_minutes'],
                    'late_minutes' => $rec['late_minutes'],
                    'worked_minutes' => $rec['worked_minutes'],
                    'worked_hours' => $rec['worked_hours'],
                    'overtime_minutes' => $rec['overtime_minutes'],
                    'overtime_hours' => $rec['overtime_hours'],
                    'note' => $rec['note'],
                ];
            } elseif ($leaveOnDay) {
                $calendarDays[] = [
                    'date' => $dStr,
                    'day' => (int) $dt->format('j'),
                    'weekday' => $weekdayShort,
                    'status' => 'on_leave',
                    'first_in_time' => null,
                    'last_out_time' => null,
                    'early_minutes' => 0,
                    'late_minutes' => 0,
                    'worked_minutes' => 0,
                    'worked_hours' => 0,
                    'overtime_minutes' => 0,
                    'overtime_hours' => 0,
                    'note' => "Approved Leave: {$leaveOnDay->leave_type}",
                ];
            } elseif ($dStr > $todayStr) {
                $calendarDays[] = [
                    'date' => $dStr,
                    'day' => (int) $dt->format('j'),
                    'weekday' => $weekdayShort,
                    'status' => 'upcoming',
                    'first_in_time' => null,
                    'last_out_time' => null,
                    'early_minutes' => 0,
                    'late_minutes' => 0,
                    'worked_minutes' => 0,
                    'worked_hours' => 0,
                    'overtime_minutes' => 0,
                    'overtime_hours' => 0,
                    'note' => null,
                ];
            } elseif (!in_array($weekdayShort, $workDays, true)) {
                $calendarDays[] = [
                    'date' => $dStr,
                    'day' => (int) $dt->format('j'),
                    'weekday' => $weekdayShort,
                    'status' => 'off_day',
                    'first_in_time' => null,
                    'last_out_time' => null,
                    'early_minutes' => 0,
                    'late_minutes' => 0,
                    'worked_minutes' => 0,
                    'worked_hours' => 0,
                    'overtime_minutes' => 0,
                    'overtime_hours' => 0,
                    'note' => 'Weekly Rest Day',
                ];
            } else {
                $calendarDays[] = [
                    'date' => $dStr,
                    'day' => (int) $dt->format('j'),
                    'weekday' => $weekdayShort,
                    'status' => 'absent',
                    'first_in_time' => null,
                    'last_out_time' => null,
                    'early_minutes' => 0,
                    'late_minutes' => 0,
                    'worked_minutes' => 0,
                    'worked_hours' => 0,
                    'overtime_minutes' => 0,
                    'overtime_hours' => 0,
                    'note' => null,
                ];
            }
        }

        $dailyRecords = $summaries->map(fn($s) => $this->formatSummaryRecord($s, $employee))->values()->all();

        $daysPresent = count(array_filter($dailyRecords, fn($r) => in_array($r['status'], ['present', 'late', 'half_day'], true)));
        $onTimeOrEarly = count(array_filter($dailyRecords, fn($r) => $r['first_in_at'] !== null && $r['late_minutes'] === 0));
        $earlyCount = count(array_filter($dailyRecords, fn($r) => $r['early_minutes'] > 0));
        $totalEarlyMins = array_sum(array_column($dailyRecords, 'early_minutes'));
        $lateCount = count(array_filter($dailyRecords, fn($r) => $r['late_minutes'] > 0 || $r['status'] === 'late'));
        $totalLateMins = array_sum(array_column($dailyRecords, 'late_minutes'));
        $daysAbsent = count(array_filter($calendarDays, fn($c) => $c['status'] === 'absent'));
        $daysOnLeave = count(array_filter($calendarDays, fn($c) => $c['status'] === 'on_leave'));
        $workedMins = array_sum(array_column($dailyRecords, 'worked_minutes'));
        $overtimeMins = array_sum(array_column($dailyRecords, 'overtime_minutes'));

        $employeeLeaves = LeaveRequest::where('store_id', $storeId)
            ->where('employee_id', $employee->id)
            ->orderByDesc('start_date')
            ->limit(50)
            ->get();

        $recentPunches = AttendanceLog::with('device:id,device_name,brand_or_model')
            ->where('store_id', $storeId)
            ->where('employee_id', $employee->id)
            ->whereDate('punch_time', '>=', $from)
            ->whereDate('punch_time', '<=', $to)
            ->orderByDesc('punch_time')
            ->get();

        $biometricSyncs = BiometricDeviceUserSync::with('device:id,device_name,brand_or_model,location,connection_type,status')
            ->where('store_id', $storeId)
            ->where('employee_id', $employee->id)
            ->orderByDesc('updated_at')
            ->get();

        return response()->json([
            'store_id' => $storeId,
            'month' => $monthParam,
            'from' => $from,
            'to' => $to,
            'employee' => $employee,
            'biometric_syncs' => $biometricSyncs,
            'biometric_sync_summary' => $this->summarizeSyncs($biometricSyncs),
            'monthly_kpis' => [
                'days_present' => $daysPresent,
                'on_time_or_early_days' => $onTimeOrEarly,
                'early_arrivals_count' => $earlyCount,
                'total_early_minutes' => $totalEarlyMins,
                'late_count' => $lateCount,
                'total_late_minutes' => $totalLateMins,
                'days_absent' => $daysAbsent,
                'days_on_leave' => $daysOnLeave,
                'total_worked_minutes' => $workedMins,
                'total_worked_hours' => round($workedMins / 60, 2),
                'total_overtime_minutes' => $overtimeMins,
                'total_overtime_hours' => round($overtimeMins / 60, 2),
            ],
            'calendar_days' => $calendarDays,
            'daily_records' => $dailyRecords,
            'leave_requests' => $employeeLeaves,
            'recent_punches' => $recentPunches,
        ]);
    }

    /**
     * Create Employee.
     */
    public function storeEmployee(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $validated = $request->validate([
            'employee_code' => [
                'nullable',
                'string',
                'max:40',
                Rule::unique('employees', 'employee_code')->where('store_id', $storeId),
            ],
            'full_name' => ['required', 'string', 'max:150'],
            'phone' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email', 'max:150'],
            'department_id' => ['nullable', 'uuid'],
            'department' => ['nullable', 'string', 'max:100'],
            'position' => ['nullable', 'string', 'max:100'],
            'shift_id' => ['nullable', 'uuid'],
            'biometric_user_id' => [
                'nullable',
                'string',
                'max:80',
                Rule::unique('employees', 'biometric_user_id')->where('store_id', $storeId),
            ],
            'basic_salary' => ['nullable', 'numeric', 'min:0'],
            'hire_date' => ['nullable', 'date'],
            'status' => ['nullable', Rule::in(['active', 'inactive', 'on_leave'])],
            'auto_sync_biometric' => ['nullable', 'boolean'],
        ]);

        $code = !empty($validated['employee_code'])
            ? strtoupper(trim($validated['employee_code']))
            : $this->generateNextEmployeeCode($storeId);

        $biometricUserId = !empty($validated['biometric_user_id'])
            ? trim($validated['biometric_user_id'])
            : $this->attendance->generateNextBiometricUserId($storeId);

        $defaultShift = $this->attendance->ensureDefaultShift($storeId);
        $dept = $this->resolveEmployeeDepartment(
            $storeId,
            $validated['department_id'] ?? null,
            $validated['department'] ?? 'General'
        );

        $employee = Employee::create([
            'store_id' => $storeId,
            'employee_code' => $code,
            'full_name' => trim($validated['full_name']),
            'phone' => $validated['phone'] ?? null,
            'email' => $validated['email'] ?? null,
            'department_id' => $dept?->id,
            'department' => $dept?->name ?: (!empty($validated['department']) ? trim($validated['department']) : 'General'),
            'position' => !empty($validated['position']) ? trim($validated['position']) : 'Staff',
            'shift_id' => $validated['shift_id'] ?? $defaultShift->id,
            'biometric_user_id' => $biometricUserId,
            'basic_salary' => (float) ($validated['basic_salary'] ?? 0),
            'hire_date' => $validated['hire_date'] ?? now()->toDateString(),
            'status' => $validated['status'] ?? 'active',
        ]);

        $autoSync = $request->has('auto_sync_biometric') ? (bool) $request->boolean('auto_sync_biometric') : true;
        $syncs = [];
        if ($autoSync && $employee->status !== 'inactive') {
            $syncs = $this->attendance->enqueueEmployeeSync($employee, null, 'upsert', true);
        }

        return response()->json([
            'employee' => $employee->load(['shift', 'departmentRelation:id,name,code,status', 'biometricSyncs']),
            'biometric_syncs' => $syncs,
            'message' => "Employee {$employee->full_name} ({$employee->employee_code}) created.",
        ], 201);
    }

    protected function generateNextEmployeeCode(string $storeId): string
    {
        $count = Employee::where('store_id', $storeId)->count() + 1;
        do {
            $candidate = sprintf('EMP-%03d', $count);
            $exists = Employee::where('store_id', $storeId)->where('employee_code', $candidate)->exists();
            $count++;
        } while ($exists);

        return $candidate;
    }

    /**
     * Update Employee.
     */
    public function updateEmployee(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $employee = Employee::where('store_id', $storeId)->where('id', $id)->first();
        if (!$employee) {
            return response()->json(['error' => 'Employee not found'], 404);
        }

        $validated = $request->validate([
            'employee_code' => [
                'sometimes',
                'string',
                'max:40',
                Rule::unique('employees', 'employee_code')->where('store_id', $storeId)->ignore($employee->id),
            ],
            'full_name' => ['sometimes', 'string', 'max:150'],
            'phone' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email', 'max:150'],
            'department_id' => ['nullable', 'uuid'],
            'department' => ['nullable', 'string', 'max:100'],
            'position' => ['nullable', 'string', 'max:100'],
            'shift_id' => ['nullable', 'uuid'],
            'biometric_user_id' => [
                'nullable',
                'string',
                'max:80',
                Rule::unique('employees', 'biometric_user_id')->where('store_id', $storeId)->ignore($employee->id),
            ],
            'basic_salary' => ['nullable', 'numeric', 'min:0'],
            'hire_date' => ['nullable', 'date'],
            'status' => ['sometimes', Rule::in(['active', 'inactive', 'on_leave'])],
            'auto_sync_biometric' => ['nullable', 'boolean'],
        ]);

        if (array_key_exists('department_id', $validated) || array_key_exists('department', $validated)) {
            $dept = $this->resolveEmployeeDepartment(
                $storeId,
                $validated['department_id'] ?? null,
                $validated['department'] ?? $employee->department
            );
            if ($dept) {
                $validated['department_id'] = $dept->id;
                $validated['department'] = $dept->name;
            }
        }

        unset($validated['auto_sync_biometric']);
        if (array_key_exists('biometric_user_id', $validated) && empty($validated['biometric_user_id'])) {
            $validated['biometric_user_id'] = $this->attendance->generateNextBiometricUserId($storeId);
        }

        $employee->update($validated);
        $employee = $employee->fresh(['shift', 'departmentRelation:id,name,code,status']);

        $autoSync = $request->has('auto_sync_biometric') ? (bool) $request->boolean('auto_sync_biometric') : true;
        $syncs = [];
        if ($autoSync) {
            $action = $employee->status === 'inactive' ? 'delete' : 'upsert';
            $syncs = $this->attendance->enqueueEmployeeSync($employee, null, $action, true);
        }

        return response()->json([
            'employee' => $employee->load('biometricSyncs'),
            'biometric_syncs' => $syncs,
            'message' => 'Employee updated successfully.',
        ]);
    }

    /**
     * Delete Employee.
     */
    public function destroyEmployee(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $employee = Employee::where('store_id', $storeId)->where('id', $id)->first();
        if (!$employee) {
            return response()->json(['error' => 'Employee not found'], 404);
        }

        $employee->delete();
        return response()->json(['message' => 'Employee deleted successfully.']);
    }

    /**
     * Create Work Shift.
     */
    public function storeShift(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'start_time' => ['required', 'string', 'max:10'],
            'end_time' => ['required', 'string', 'max:10'],
            'grace_minutes' => ['nullable', 'integer', 'min:0', 'max:240'],
            'work_days_json' => ['nullable', 'array'],
            'is_default' => ['nullable', 'boolean'],
        ]);

        if (!empty($validated['is_default'])) {
            WorkShift::where('store_id', $storeId)->update(['is_default' => false]);
        }

        $shift = WorkShift::create([
            'store_id' => $storeId,
            'name' => trim($validated['name']),
            'start_time' => substr(trim($validated['start_time']), 0, 5),
            'end_time' => substr(trim($validated['end_time']), 0, 5),
            'grace_minutes' => (int) ($validated['grace_minutes'] ?? 10),
            'work_days_json' => $validated['work_days_json'] ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            'is_default' => (bool) ($validated['is_default'] ?? false),
        ]);

        return response()->json([
            'shift' => $shift,
            'message' => "Shift {$shift->name} created.",
        ], 201);
    }

    /**
     * Update Work Shift.
     */
    public function updateShift(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $shift = WorkShift::where('store_id', $storeId)->where('id', $id)->first();
        if (!$shift) {
            return response()->json(['error' => 'Shift not found'], 404);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'start_time' => ['sometimes', 'string', 'max:10'],
            'end_time' => ['sometimes', 'string', 'max:10'],
            'grace_minutes' => ['sometimes', 'integer', 'min:0', 'max:240'],
            'work_days_json' => ['nullable', 'array'],
            'is_default' => ['sometimes', 'boolean'],
        ]);

        if (!empty($validated['is_default'])) {
            WorkShift::where('store_id', $storeId)->where('id', '!=', $shift->id)->update(['is_default' => false]);
        }

        $shift->update($validated);

        return response()->json([
            'shift' => $shift->fresh(),
            'message' => 'Shift updated successfully.',
        ]);
    }

    /**
     * Delete Work Shift.
     */
    public function destroyShift(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $shift = WorkShift::where('store_id', $storeId)->where('id', $id)->first();
        if (!$shift) {
            return response()->json(['error' => 'Shift not found'], 404);
        }

        if (WorkShift::where('store_id', $storeId)->count() <= 1) {
            return response()->json(['error' => 'Cannot delete the only work shift for this store.'], 422);
        }

        $shift->delete();
        $this->attendance->ensureDefaultShift($storeId);

        return response()->json(['message' => 'Shift deleted successfully.']);
    }

    /**
     * Register a Universal Biometric Device connector.
     */
    public function storeDevice(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $validated = $request->validate([
            'device_name' => ['required', 'string', 'max:120'],
            'serial_number' => ['nullable', 'string', 'max:100'],
            'brand_or_model' => ['nullable', 'string', 'max:100'],
            'location' => ['nullable', 'string', 'max:120'],
            'connection_type' => ['nullable', Rule::in(['push_api', 'webhook', 'sync_import'])],
            'push_url' => ['nullable', 'string', 'max:500'],
            'ip_address' => ['nullable', 'string', 'max:80'],
            'port' => ['nullable', 'integer', 'min:1', 'max:65535'],
            'status' => ['nullable', Rule::in(['online', 'offline', 'inactive'])],
        ]);

        $token = 'bio_' . Str::lower(Str::random(32));

        $device = BiometricDevice::create([
            'store_id' => $storeId,
            'device_name' => trim($validated['device_name']),
            'serial_number' => !empty($validated['serial_number']) ? trim($validated['serial_number']) : 'SN-' . strtoupper(Str::random(8)),
            'brand_or_model' => !empty($validated['brand_or_model']) ? trim($validated['brand_or_model']) : 'ZKTeco / Universal',
            'location' => $validated['location'] ?? 'Main Entrance',
            'connection_type' => $validated['connection_type'] ?? 'push_api',
            'api_token_or_key' => $token,
            'push_url' => !empty($validated['push_url']) ? trim($validated['push_url']) : null,
            'ip_address' => !empty($validated['ip_address']) ? trim($validated['ip_address']) : null,
            'port' => $validated['port'] ?? null,
            'last_seen_at' => now(),
            'status' => $validated['status'] ?? 'online',
        ]);

        return response()->json([
            'device' => $device,
            'message' => "Biometric device {$device->device_name} registered.",
        ], 201);
    }

    /**
     * Update Biometric Device or rotate token.
     */
    public function updateDevice(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $device = BiometricDevice::where('store_id', $storeId)->where('id', $id)->first();
        if (!$device) {
            return response()->json(['error' => 'Biometric device not found'], 404);
        }

        $validated = $request->validate([
            'device_name' => ['sometimes', 'string', 'max:120'],
            'serial_number' => ['nullable', 'string', 'max:100'],
            'brand_or_model' => ['nullable', 'string', 'max:100'],
            'location' => ['nullable', 'string', 'max:120'],
            'connection_type' => ['sometimes', Rule::in(['push_api', 'webhook', 'sync_import'])],
            'push_url' => ['nullable', 'string', 'max:500'],
            'ip_address' => ['nullable', 'string', 'max:80'],
            'port' => ['nullable', 'integer', 'min:1', 'max:65535'],
            'status' => ['sometimes', Rule::in(['online', 'offline', 'inactive'])],
            'regenerate_token' => ['nullable', 'boolean'],
        ]);

        if (!empty($validated['regenerate_token'])) {
            $device->api_token_or_key = 'bio_' . Str::lower(Str::random(32));
        }

        unset($validated['regenerate_token']);
        $device->fill($validated);
        $device->save();

        return response()->json([
            'device' => $device->fresh(),
            'message' => 'Biometric device updated.',
        ]);
    }

    /**
     * Delete Biometric Device.
     */
    public function destroyDevice(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $device = BiometricDevice::where('store_id', $storeId)->where('id', $id)->first();
        if (!$device) {
            return response()->json(['error' => 'Biometric device not found'], 404);
        }

        $device->delete();
        return response()->json(['message' => 'Biometric device removed.']);
    }

    /**
     * Record manual attendance punch or import batch logs (JSON / CSV / ZKTeco ATTLOG) for the active store.
     */
    public function recordManualOrImportAttendance(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $deviceId = $request->input('device_id');
        $device = $deviceId
            ? BiometricDevice::where('store_id', $storeId)->where('id', $deviceId)->first()
            : null;

        $source = $request->input('source', $device ? 'biometric' : 'manual');
        if (!in_array($source, ['biometric', 'manual', 'import'], true)) {
            $source = 'manual';
        }

        // Single manual entry with optional check_in & check_out on a date
        if ($request->filled('employee_id') && $request->filled('attendance_date') && ($request->filled('check_in_time') || $request->filled('check_out_time'))) {
            $date = Carbon::parse($request->input('attendance_date'))->toDateString();
            $empId = (string) $request->input('employee_id');
            $note = $request->input('note');
            $records = [];

            if ($request->filled('check_in_time')) {
                $inTime = substr(trim((string) $request->input('check_in_time')), 0, 8);
                if (strlen($inTime) === 5) {
                    $inTime .= ':00';
                }
                $records[] = [
                    'employee_id' => $empId,
                    'punch_time' => "{$date} {$inTime}",
                    'punch_type' => 'in',
                    'note' => $note,
                ];
            }

            if ($request->filled('check_out_time')) {
                $outTime = substr(trim((string) $request->input('check_out_time')), 0, 8);
                if (strlen($outTime) === 5) {
                    $outTime .= ':00';
                }
                $records[] = [
                    'employee_id' => $empId,
                    'punch_time' => "{$date} {$outTime}",
                    'punch_type' => 'out',
                    'note' => $note,
                ];
            }

            $res = $this->attendance->ingestBiometricPayload($storeId, $device, ['records' => $records], $source);
            return response()->json([
                'result' => $res,
                'top_early_arrivals' => $this->attendance->getDailyTopEarlyArrivals($storeId, $date, 3),
                'message' => "Recorded {$res['created']} attendance punch(es).",
            ], 201);
        }

        // Batch or single raw payload / ATTLOG / JSON import
        $res = $this->attendance->ingestBiometricPayload($storeId, $device, $request->all(), $source);

        return response()->json([
            'result' => $res,
            'top_early_arrivals' => $this->attendance->getDailyTopEarlyArrivals($storeId, now()->toDateString(), 3),
            'message' => "Processed {$res['processed']} record(s): {$res['created']} new, {$res['duplicates_skipped']} duplicate(s).",
        ], 201);
    }

    /**
     * Create a Leave Request.
     */
    public function storeLeaveRequest(Request $request)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $validated = $request->validate([
            'employee_id' => ['required', 'uuid'],
            'leave_type' => ['required', 'string', 'max:60'],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'reason' => ['nullable', 'string', 'max:1000'],
            'status' => ['nullable', Rule::in(['pending', 'approved', 'rejected'])],
        ]);

        $employee = Employee::where('store_id', $storeId)->where('id', $validated['employee_id'])->first();
        if (!$employee) {
            return response()->json(['error' => 'Employee not found for this store'], 404);
        }

        $start = Carbon::parse($validated['start_date'])->startOfDay();
        $end = Carbon::parse($validated['end_date'])->startOfDay();
        $daysCount = max(1, (int) $start->diffInDays($end) + 1);
        $status = $validated['status'] ?? 'pending';

        $leave = LeaveRequest::create([
            'store_id' => $storeId,
            'employee_id' => $employee->id,
            'leave_type' => trim($validated['leave_type']),
            'start_date' => $start->toDateString(),
            'end_date' => $end->toDateString(),
            'days_count' => $daysCount,
            'reason' => $validated['reason'] ?? null,
            'status' => $status,
            'approved_by' => $status === 'approved' && $request->user() ? (string) $request->user()->id : null,
        ]);

        if ($status === 'approved') {
            $this->syncLeaveDailySummaries($storeId, (string) $employee->id, $start->toDateString(), $end->toDateString());
        }

        return response()->json([
            'leave_request' => $leave->load('employee:id,employee_code,full_name,department,position'),
            'message' => 'Leave request recorded.',
        ], 201);
    }

    /**
     * Approve or reject a Leave Request.
     */
    public function updateLeaveStatus(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $leave = LeaveRequest::where('store_id', $storeId)->where('id', $id)->first();
        if (!$leave) {
            return response()->json(['error' => 'Leave request not found'], 404);
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in(['pending', 'approved', 'rejected'])],
        ]);

        $leave->update([
            'status' => $validated['status'],
            'approved_by' => $validated['status'] === 'approved' && $request->user() ? (string) $request->user()->id : null,
        ]);

        $this->syncLeaveDailySummaries(
            $storeId,
            (string) $leave->employee_id,
            Carbon::parse($leave->start_date)->toDateString(),
            Carbon::parse($leave->end_date)->toDateString()
        );

        return response()->json([
            'leave_request' => $leave->fresh('employee:id,employee_code,full_name,department,position'),
            'message' => "Leave request marked as {$validated['status']}.",
        ]);
    }

    /**
     * Push a single employee to all active biometric devices or a specific device (`POST /api/hrm/employees/{employee}/push-biometric`).
     */
    public function pushEmployeeToBiometric(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $employee = Employee::where('store_id', $storeId)->where('id', $id)->first();
        if (!$employee) {
            return response()->json(['error' => 'Employee not found'], 404);
        }

        if (empty($employee->biometric_user_id)) {
            $employee->biometric_user_id = $this->attendance->generateNextBiometricUserId($storeId);
            $employee->save();
        }

        $deviceId = $request->input('device_id') ? (string) $request->input('device_id') : null;
        if ($deviceId && !BiometricDevice::where('store_id', $storeId)->where('id', $deviceId)->exists()) {
            return response()->json(['error' => 'Selected biometric device not found for this store'], 404);
        }

        $action = $employee->status === 'inactive' ? 'delete' : 'upsert';
        $syncs = $this->attendance->enqueueEmployeeSync($employee, $deviceId, $action, true);

        $syncedCount = collect($syncs)->where('status', 'synced')->count();
        $pendingCount = collect($syncs)->where('status', 'pending')->count();
        $failedCount = collect($syncs)->where('status', 'failed')->count();

        return response()->json([
            'employee_id' => $employee->id,
            'biometric_user_id' => $employee->biometric_user_id,
            'queued' => count($syncs),
            'synced' => $syncedCount,
            'pending' => $pendingCount,
            'failed' => $failedCount,
            'syncs' => $syncs,
            'message' => count($syncs) === 0
                ? 'No active biometric devices connected for this store.'
                : "Biometric upload processed ({$syncedCount} synced, {$pendingCount} queued for polling, {$failedCount} failed).",
        ]);
    }

    /**
     * Bulk upload all active (or pending) employees to a specific biometric device (`POST /api/hrm/devices/{device}/push-employees`).
     */
    public function pushDeviceEmployees(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $device = BiometricDevice::where('store_id', $storeId)->where('id', $id)->first();
        if (!$device) {
            return response()->json(['error' => 'Biometric device not found'], 404);
        }

        $mode = $request->input('mode', 'all'); // all|pending
        $employeesQuery = Employee::where('store_id', $storeId)->where('status', '!=', 'inactive');
        if ($mode === 'pending') {
            $syncedIds = BiometricDeviceUserSync::where('biometric_device_id', $device->id)
                ->where('status', 'synced')
                ->pluck('employee_id')
                ->all();
            if (!empty($syncedIds)) {
                $employeesQuery->whereNotIn('id', $syncedIds);
            }
        }

        $employees = $employeesQuery->orderBy('employee_code')->get();
        $syncs = [];

        foreach ($employees as $emp) {
            if (empty($emp->biometric_user_id)) {
                $emp->biometric_user_id = $this->attendance->generateNextBiometricUserId($storeId);
                $emp->save();
            }
            $res = $this->attendance->enqueueEmployeeSync($emp, $device->id, 'upsert', true);
            if (!empty($res[0])) {
                $syncs[] = $res[0];
            }
        }

        $syncedCount = collect($syncs)->where('status', 'synced')->count();
        $pendingCount = collect($syncs)->where('status', 'pending')->count();
        $failedCount = collect($syncs)->where('status', 'failed')->count();

        return response()->json([
            'device_id' => $device->id,
            'device_name' => $device->device_name,
            'processed' => count($syncs),
            'synced' => $syncedCount,
            'pending' => $pendingCount,
            'failed' => $failedCount,
            'syncs' => $syncs,
            'message' => "Uploaded {$employees->count()} employee(s) to {$device->device_name} ({$syncedCount} synced, {$pendingCount} queued for polling, {$failedCount} failed).",
        ]);
    }

    /**
     * Download a ready-to-import CSV/TAB user roster for offline USB biometric terminals (`GET /api/hrm/devices/{device}/export-users`).
     */
    public function exportDeviceUsers(Request $request, string $id)
    {
        $storeId = $this->resolveStoreId($request);
        if (!$storeId) {
            return response()->json(['error' => 'Valid store_id is required'], 422);
        }

        $device = BiometricDevice::where('store_id', $storeId)->where('id', $id)->first();
        if (!$device) {
            return response()->json(['error' => 'Biometric device not found'], 404);
        }

        $format = strtolower((string) $request->query('format', 'csv'));
        $delimiter = $format === 'tab' || $format === 'txt' ? "\t" : ',';
        $ext = $format === 'tab' || $format === 'txt' ? 'txt' : 'csv';

        $employees = Employee::where('store_id', $storeId)
            ->where('status', '!=', 'inactive')
            ->orderBy('employee_code')
            ->get();

        $lines = [];
        $lines[] = implode($delimiter, ['PIN', 'EmployeeCode', 'FullName', 'Department', 'Position', 'Status', 'CardNo', 'Privilege']);
        foreach ($employees as $emp) {
            $pin = $emp->biometric_user_id ?: $emp->employee_code;
            $row = [
                $pin,
                $emp->employee_code,
                $emp->full_name,
                $emp->department ?: 'General',
                $emp->position ?: 'Staff',
                $emp->status,
                '',
                '0',
            ];
            if ($delimiter === ',') {
                $row = array_map(fn($v) => '"' . str_replace('"', '""', (string) $v) . '"', $row);
            } else {
                $row = array_map(fn($v) => preg_replace('/[\r\n\t]+/', ' ', (string) $v), $row);
            }
            $lines[] = implode($delimiter, $row);
        }

        $safeName = preg_replace('/[^a-zA-Z0-9_-]+/', '-', $device->device_name);
        $filename = "biometric-users-{$safeName}.{$ext}";

        return response(implode("\r\n", $lines), 200, [
            'Content-Type' => $ext === 'csv' ? 'text/csv; charset=UTF-8' : 'text/plain; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }

    /**
     * ZKTeco ADMS / iClock Command Polling Endpoint (`GET /api/iclock/getrequest`).
     * Returns pending C:<cmd_id>:DATA UPDATE/DELETE USERINFO commands for the polling device.
     */
    public function zktecoGetRequest(Request $request)
    {
        $device = $this->resolvePollingDevice($request);
        if (!$device) {
            return response('ERROR: Device not registered', 401, ['Content-Type' => 'text/plain']);
        }

        $device->update([
            'last_seen_at' => now(),
            'status' => 'online',
        ]);

        $pendingSyncs = BiometricDeviceUserSync::with('employee')
            ->where('biometric_device_id', $device->id)
            ->whereIn('status', ['pending', 'failed'])
            ->orderBy('updated_at')
            ->limit(50)
            ->get();

        if ($pendingSyncs->isEmpty()) {
            return response('OK', 200, ['Content-Type' => 'text/plain']);
        }

        $commands = [];
        foreach ($pendingSyncs as $sync) {
            if (!$sync->employee) {
                continue;
            }
            $commands[] = $this->attendance->buildZktecoAdmsCommand($sync, $sync->employee);
            $sync->update([
                'attempts' => ((int) $sync->attempts) + 1,
                'last_attempted_at' => now(),
            ]);
        }

        if (empty($commands)) {
            return response('OK', 200, ['Content-Type' => 'text/plain']);
        }

        return response(implode("\r\n", $commands), 200, ['Content-Type' => 'text/plain']);
    }

    /**
     * ZKTeco ADMS / iClock Command Execution Confirmation Endpoint (`POST /api/iclock/devicecmd`).
     * Marks matching BiometricDeviceUserSync records as synced upon Return=0 confirmation.
     */
    public function zktecoDeviceCmd(Request $request)
    {
        $device = $this->resolvePollingDevice($request);
        if (!$device) {
            return response('ERROR: Device not registered', 401, ['Content-Type' => 'text/plain']);
        }

        $confirmations = [];
        $rawBody = trim((string) $request->getContent());

        if ($request->filled('ID')) {
            $confirmations[] = [
                'id' => (string) $request->input('ID'),
                'return' => (string) $request->input('Return', '0'),
            ];
        } elseif ($request->filled('id')) {
            $confirmations[] = [
                'id' => (string) $request->input('id'),
                'return' => (string) ($request->input('Return') ?? $request->input('return') ?? '0'),
            ];
        } elseif ($rawBody !== '') {
            $lines = preg_split('/\r\n|\r|\n/', $rawBody);
            foreach ($lines as $line) {
                $line = trim($line);
                if ($line === '') {
                    continue;
                }
                parse_str($line, $parsed);
                if (!empty($parsed['ID']) || !empty($parsed['id'])) {
                    $confirmations[] = [
                        'id' => (string) ($parsed['ID'] ?? $parsed['id']),
                        'return' => (string) ($parsed['Return'] ?? $parsed['return'] ?? '0'),
                    ];
                }
            }
        }

        foreach ($confirmations as $conf) {
            $sync = BiometricDeviceUserSync::where('biometric_device_id', $device->id)
                ->where('id', $conf['id'])
                ->first();

            if (!$sync) {
                continue;
            }

            if ($conf['return'] === '0' || strtolower($conf['return']) === 'ok') {
                $sync->update([
                    'status' => 'synced',
                    'synced_at' => now(),
                    'response_message' => 'Confirmed by ZKTeco ADMS devicecmd (Return=0)',
                ]);
            } else {
                $sync->update([
                    'status' => 'failed',
                    'response_message' => "ZKTeco ADMS devicecmd error Return={$conf['return']}",
                ]);
            }
        }

        $device->update([
            'last_seen_at' => now(),
            'last_sync_at' => now(),
            'status' => 'online',
        ]);

        return response('OK', 200, ['Content-Type' => 'text/plain']);
    }

    protected function resolvePollingDevice(Request $request): ?BiometricDevice
    {
        $token = $request->header('X-Device-Token')
            ?? $request->bearerToken()
            ?? $request->query('api_token')
            ?? $request->input('api_token');

        if ($token && is_string($token)) {
            $dev = BiometricDevice::where('api_token_or_key', trim($token))
                ->where('status', '!=', 'inactive')
                ->first();
            if ($dev) {
                return $dev;
            }
        }

        $sn = $request->query('SN') ?? $request->input('SN') ?? $request->query('sn') ?? $request->input('sn');
        if ($sn && is_string($sn)) {
            return BiometricDevice::where('serial_number', trim($sn))
                ->where('status', '!=', 'inactive')
                ->first();
        }

        return null;
    }

    protected function summarizeSyncs($syncs): array
    {
        $collection = collect($syncs);
        $total = $collection->count();
        $synced = $collection->where('status', 'synced')->count();
        $pending = $collection->where('status', 'pending')->count();
        $failed = $collection->where('status', 'failed')->count();

        $overall = 'none';
        if ($failed > 0) {
            $overall = 'failed';
        } elseif ($pending > 0) {
            $overall = 'pending';
        } elseif ($synced > 0) {
            $overall = 'synced';
        }

        return [
            'status' => $overall,
            'total' => $total,
            'synced' => $synced,
            'pending' => $pending,
            'failed' => $failed,
        ];
    }

    protected function syncLeaveDailySummaries(string $storeId, string $employeeId, string $startDate, string $endDate): void
    {
        $period = CarbonPeriod::create($startDate, $endDate);
        $count = 0;
        foreach ($period as $dt) {
            if ($count++ > 60) {
                break;
            }
            $this->attendance->recalculateDailySummary($storeId, $employeeId, $dt->toDateString());
        }
    }
}

