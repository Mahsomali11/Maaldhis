<?php

namespace App\Services;

use App\Models\AttendanceDailySummary;
use App\Models\AttendanceLog;
use App\Models\BiometricDevice;
use App\Models\BiometricDeviceUserSync;
use App\Models\Department;
use App\Models\Employee;
use App\Models\LeaveRequest;
use App\Models\WorkShift;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;

class AttendanceService
{
    /**
     * Ensure the store has at least one default work shift.
     */
    public function ensureDefaultShift(string $storeId): WorkShift
    {
        $default = WorkShift::where('store_id', $storeId)
            ->orderByDesc('is_default')
            ->orderBy('created_at')
            ->first();

        if ($default) {
            return $default;
        }

        return WorkShift::create([
            'store_id' => $storeId,
            'name' => 'General Morning Shift',
            'start_time' => '08:00',
            'end_time' => '17:00',
            'grace_minutes' => 10,
            'work_days_json' => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            'is_default' => true,
        ]);
    }

    /**
     * Ensure the store has at least one default department and sync any unlinked employee department strings.
     */
    public function ensureDefaultDepartment(string $storeId): ?Department
    {
        if (!Schema::hasTable('departments')) {
            return null;
        }

        $default = Department::where('store_id', $storeId)
            ->orderBy('created_at')
            ->first();

        if (!$default) {
            $default = Department::create([
                'store_id' => $storeId,
                'name' => 'General',
                'code' => 'DEPT-001',
                'description' => 'General Operations & Staff Department',
                'status' => 'active',
            ]);
        }

        // Backfill department_id for any existing employees that only have a string department name
        $unlinked = Employee::where('store_id', $storeId)->whereNull('department_id')->get();
        foreach ($unlinked as $emp) {
            $deptName = trim((string) ($emp->department ?: 'General'));
            $dept = Department::where('store_id', $storeId)
                ->whereRaw('LOWER(name) = ?', [strtolower($deptName)])
                ->first();

            if (!$dept) {
                $nextNum = Department::where('store_id', $storeId)->count() + 1;
                do {
                    $code = sprintf('DEPT-%03d', $nextNum++);
                } while (Department::where('store_id', $storeId)->where('code', $code)->exists());

                $dept = Department::create([
                    'store_id' => $storeId,
                    'name' => $deptName,
                    'code' => $code,
                    'status' => 'active',
                ]);
            }

            $emp->update([
                'department_id' => $dept->id,
                'department' => $dept->name,
            ]);
        }

        return $default;
    }

    /**
     * Universal biometric punch normalizer and ingestion processor.
     * Supports ZKTeco (ADMS/Push/BioTime/ATTLOG), Hikvision ISAPI, Suprema BioStar, generic JSON webhooks, and CSV rows.
     */
    public function ingestBiometricPayload(
        string $storeId,
        ?BiometricDevice $device,
        array $payload,
        string $source = 'biometric'
    ): array {
        $this->ensureDefaultShift($storeId);

        $rawRecords = $this->extractRawRecordsFromPayload($payload);
        $createdCount = 0;
        $duplicateCount = 0;
        $unmatchedUsers = [];
        $affectedPairs = [];
        $ingestedLogs = [];

        foreach ($rawRecords as $raw) {
            $normalized = $this->normalizeSinglePunch($raw);
            if (!$normalized['user_identifier'] || !$normalized['punch_time']) {
                continue;
            }

            $employee = $this->resolveEmployee($storeId, (string) $normalized['user_identifier']);
            if (!$employee) {
                $unmatchedUsers[] = (string) $normalized['user_identifier'];
                continue;
            }

            $punchCarbon = Carbon::parse($normalized['punch_time']);
            $punchTimeStr = $punchCarbon->format('Y-m-d H:i:s');
            $punchType = in_array($normalized['punch_type'], ['in', 'out', 'auto'], true)
                ? $normalized['punch_type']
                : 'auto';

            $existing = AttendanceLog::where('store_id', $storeId)
                ->where('employee_id', $employee->id)
                ->where('punch_time', $punchTimeStr)
                ->where('punch_type', $punchType)
                ->first();

            if ($existing) {
                $duplicateCount++;
                $log = $existing;
            } else {
                $log = AttendanceLog::create([
                    'store_id' => $storeId,
                    'employee_id' => $employee->id,
                    'biometric_user_id' => $employee->biometric_user_id ?: (string) $normalized['user_identifier'],
                    'device_id' => $device?->id,
                    'punch_time' => $punchTimeStr,
                    'punch_type' => $punchType,
                    'source' => $source,
                    'note' => $normalized['note'] ?? null,
                    'raw_payload' => is_array($raw) ? $raw : ['raw' => (string) $raw],
                ]);
                $createdCount++;
            }

            $ingestedLogs[] = $log;
            $dateKey = $punchCarbon->toDateString();
            $affectedPairs["{$employee->id}|{$dateKey}"] = [
                'employee_id' => (string) $employee->id,
                'date' => $dateKey,
            ];
        }

        if ($device) {
            $device->update([
                'last_seen_at' => now(),
                'status' => 'online',
            ]);
        }

        $summaries = [];
        foreach ($affectedPairs as $pair) {
            $summaries[] = $this->recalculateDailySummary($storeId, $pair['employee_id'], $pair['date']);
        }

        return [
            'processed' => count($rawRecords),
            'created' => $createdCount,
            'duplicates_skipped' => $duplicateCount,
            'unmatched_identifiers' => array_values(array_unique($unmatchedUsers)),
            'summaries_updated' => count($summaries),
            'logs' => $ingestedLogs,
        ];
    }

    /**
     * Extract an array of individual punch items from any vendor payload shape.
     */
    protected function extractRawRecordsFromPayload(array $payload): array
    {
        // 1. ZKTeco raw text ATTLOG lines ("101\t2026-11-24 07:45:00\t0\t1")
        if (!empty($payload['raw_attlog']) && is_string($payload['raw_attlog'])) {
            $lines = preg_split('/\r\n|\r|\n/', trim($payload['raw_attlog']));
            $parsed = [];
            foreach ($lines as $line) {
                $line = trim($line);
                if ($line === '') {
                    continue;
                }
                $parts = preg_split('/[\t,;]+/', $line);
                if (count($parts) >= 2) {
                    $parsed[] = [
                        'biometric_user_id' => trim($parts[0]),
                        'punch_time' => trim($parts[1]),
                        'punch_state' => isset($parts[2]) ? trim($parts[2]) : 'auto',
                    ];
                }
            }
            return $parsed;
        }

        // 2. Hikvision ISAPI AccessControllerEvent wrapper
        if (!empty($payload['AccessControllerEvent']) && is_array($payload['AccessControllerEvent'])) {
            $ev = $payload['AccessControllerEvent'];
            return [[
                'biometric_user_id' => $ev['employeeNoString'] ?? $ev['employeeNo'] ?? $ev['cardNo'] ?? null,
                'punch_time' => $payload['dateTime'] ?? $ev['dateTime'] ?? $ev['time'] ?? now()->toDateTimeString(),
                'punch_type' => $ev['attendanceStatus'] ?? $ev['subEventType'] ?? 'auto',
                'vendor' => 'Hikvision',
            ]];
        }

        // 3. Batch arrays (records, punches, data, logs, Event.rows)
        foreach (['records', 'punches', 'data', 'logs', 'rows'] as $listKey) {
            if (!empty($payload[$listKey]) && is_array($payload[$listKey]) && array_is_list($payload[$listKey])) {
                return $payload[$listKey];
            }
        }

        // 4. Direct numeric-indexed list
        if (array_is_list($payload)) {
            return $payload;
        }

        // 5. Single punch object
        return [$payload];
    }

    /**
     * Normalize a single vendor punch item into [user_identifier, punch_time, punch_type, note].
     */
    protected function normalizeSinglePunch(mixed $raw): array
    {
        if (!is_array($raw)) {
            return ['user_identifier' => null, 'punch_time' => null, 'punch_type' => 'auto', 'note' => null];
        }

        // Suprema nested user_id.user_id support
        $supremaUser = is_array($raw['user_id'] ?? null) ? ($raw['user_id']['user_id'] ?? null) : null;

        $userIdentifier = $raw['employee_id']
            ?? $raw['biometric_user_id']
            ?? $supremaUser
            ?? $raw['user_id']
            ?? $raw['userid']
            ?? $raw['pin']
            ?? $raw['PIN']
            ?? $raw['emp_code']
            ?? $raw['employee_code']
            ?? $raw['employeeNoString']
            ?? $raw['employeeNo']
            ?? $raw['badge_number']
            ?? null;

        $punchTime = $raw['punch_time']
            ?? $raw['timestamp']
            ?? $raw['datetime']
            ?? $raw['dateTime']
            ?? $raw['checktime']
            ?? $raw['time']
            ?? $raw['VerifyDate']
            ?? null;

        $rawType = strtolower(trim((string) (
            $raw['punch_type']
            ?? $raw['type']
            ?? $raw['direction']
            ?? $raw['status']
            ?? $raw['punch_state']
            ?? $raw['attendanceStatus']
            ?? $raw['tna_key']
            ?? 'auto'
        )));

        $punchType = match ($rawType) {
            '0', 'in', 'checkin', 'check_in', 'check-in', '1', 'entry', 'clock_in' => (
                // Note: ZKTeco uses 0=Check-In, 1=Check-Out; Suprema tna_key uses 1=In, 2=Out
                isset($raw['tna_key']) && $rawType === '1'
                    ? 'in'
                    : ($rawType === '1' ? 'out' : 'in')
            ),
            'out', 'checkout', 'check_out', 'check-out', '2', '4', '5', 'exit', 'clock_out' => 'out',
            default => 'auto',
        };

        return [
            'user_identifier' => $userIdentifier !== null ? trim((string) $userIdentifier) : null,
            'punch_time' => $punchTime ? trim((string) $punchTime) : null,
            'punch_type' => $punchType,
            'note' => $raw['note'] ?? $raw['reason'] ?? null,
        ];
    }

    /**
     * Resolve an Employee within a store by UUID, biometric_user_id, or employee_code.
     */
    public function resolveEmployee(string $storeId, string $identifier): ?Employee
    {
        $clean = trim($identifier);
        if ($clean === '') {
            return null;
        }

        return Employee::where('store_id', $storeId)
            ->where(function ($q) use ($clean) {
                $q->where('id', $clean)
                    ->orWhere('biometric_user_id', $clean)
                    ->orWhere('employee_code', $clean);
            })
            ->first();
    }

    /**
     * Recalculate and persist the daily attendance summary for an employee on a specific date.
     */
    public function recalculateDailySummary(string $storeId, string $employeeId, string $dateStr): AttendanceDailySummary
    {
        $date = Carbon::parse($dateStr)->toDateString();
        $employee = Employee::with('shift')->where('store_id', $storeId)->where('id', $employeeId)->firstOrFail();
        $shift = $employee->shift ?: $this->ensureDefaultShift($storeId);

        $startTimeStr = substr(trim((string) ($shift->start_time ?: '08:00')), 0, 5);
        $endTimeStr = substr(trim((string) ($shift->end_time ?: '17:00')), 0, 5);
        $graceMinutes = max(0, (int) ($shift->grace_minutes ?? 10));

        $scheduledStart = Carbon::parse("{$date} {$startTimeStr}:00");
        $scheduledEnd = Carbon::parse("{$date} {$endTimeStr}:00");
        if ($scheduledEnd->lessThanOrEqualTo($scheduledStart)) {
            $scheduledEnd->addDay();
        }

        $logs = AttendanceLog::where('store_id', $storeId)
            ->where('employee_id', $employeeId)
            ->whereDate('punch_time', $date)
            ->orderBy('punch_time', 'asc')
            ->get();

        $approvedLeave = LeaveRequest::where('store_id', $storeId)
            ->where('employee_id', $employeeId)
            ->where('status', 'approved')
            ->whereDate('start_date', '<=', $date)
            ->whereDate('end_date', '>=', $date)
            ->first();

        if ($logs->isEmpty()) {
            $status = ($approvedLeave || $employee->status === 'on_leave') ? 'on_leave' : 'absent';
            return AttendanceDailySummary::updateOrCreate(
                [
                    'store_id' => $storeId,
                    'employee_id' => $employeeId,
                    'attendance_date' => $date,
                ],
                [
                    'first_in_at' => null,
                    'last_out_at' => null,
                    'scheduled_start_at' => $scheduledStart,
                    'scheduled_end_at' => $scheduledEnd,
                    'early_minutes' => 0,
                    'late_minutes' => 0,
                    'worked_minutes' => 0,
                    'overtime_minutes' => 0,
                    'status' => $status,
                    'note' => $approvedLeave ? "Approved Leave: {$approvedLeave->leave_type}" : null,
                ]
            );
        }

        // Determine first check-in and last check-out
        $inLogs = $logs->filter(fn($l) => in_array($l->punch_type, ['in', 'auto'], true));
        $firstInLog = $inLogs->first() ?: $logs->first();
        $firstIn = Carbon::parse($firstInLog->punch_time);

        $outLogs = $logs->filter(fn($l) => $l->punch_type === 'out' && Carbon::parse($l->punch_time)->greaterThanOrEqualTo($firstIn));
        $lastOut = null;
        if ($outLogs->isNotEmpty()) {
            $lastOut = Carbon::parse($outLogs->last()->punch_time);
        } elseif ($logs->count() >= 2) {
            $candidateLast = Carbon::parse($logs->last()->punch_time);
            if ($candidateLast->greaterThan($firstIn)) {
                $lastOut = $candidateLast;
            }
        }

        // Calculate early vs late arrival relative to scheduled shift start
        $earlyMinutes = 0;
        $lateMinutes = 0;
        $status = 'present';

        if ($firstIn->lessThanOrEqualTo($scheduledStart)) {
            $earlyMinutes = (int) round($firstIn->diffInSeconds($scheduledStart) / 60);
            $lateMinutes = 0;
            $status = 'present';
        } else {
            $diffLate = (int) floor($scheduledStart->diffInSeconds($firstIn) / 60);
            if ($diffLate <= $graceMinutes) {
                $earlyMinutes = 0;
                $lateMinutes = 0;
                $status = 'present';
            } else {
                $earlyMinutes = 0;
                $lateMinutes = $diffLate;
                $status = 'late';
            }
        }

        // Calculate worked & overtime minutes
        $workedMinutes = 0;
        $overtimeMinutes = 0;
        if ($lastOut && $lastOut->greaterThan($firstIn)) {
            $workedMinutes = (int) round($firstIn->diffInSeconds($lastOut) / 60);
            $scheduledDuration = max(60, (int) round($scheduledStart->diffInSeconds($scheduledEnd) / 60));
            $overtimeMinutes = max(0, $workedMinutes - $scheduledDuration);
        }

        $latestNote = $logs->pluck('note')->filter()->last();

        return AttendanceDailySummary::updateOrCreate(
            [
                'store_id' => $storeId,
                'employee_id' => $employeeId,
                'attendance_date' => $date,
            ],
            [
                'first_in_at' => $firstIn,
                'last_out_at' => $lastOut,
                'scheduled_start_at' => $scheduledStart,
                'scheduled_end_at' => $scheduledEnd,
                'early_minutes' => $earlyMinutes,
                'late_minutes' => $lateMinutes,
                'worked_minutes' => $workedMinutes,
                'overtime_minutes' => $overtimeMinutes,
                'status' => $status,
                'note' => $latestNote ?: null,
            ]
        );
    }

    /**
     * Get the Daily Top 3 Early Arrivals (Maalin Walba 3-da Ugu Soo Horreeya) for a given date.
     * Filters to employees who checked in early or on time (late_minutes = 0) ranked by first_in_at ascending.
     */
    public function getDailyTopEarlyArrivals(string $storeId, string $dateStr, int $limit = 3): array
    {
        $date = Carbon::parse($dateStr)->toDateString();

        $rows = DB::table('attendance_daily_summaries as ads')
            ->join('employees as emp', 'emp.id', '=', 'ads.employee_id')
            ->leftJoin('work_shifts as ws', 'ws.id', '=', 'emp.shift_id')
            ->where('ads.store_id', $storeId)
            ->whereDate('ads.attendance_date', $date)
            ->whereNotNull('ads.first_in_at')
            ->where('ads.late_minutes', '=', 0)
            ->whereIn('ads.status', ['present', 'half_day'])
            ->orderBy('ads.first_in_at', 'asc')
            ->orderByDesc('ads.early_minutes')
            ->limit($limit)
            ->get([
                'ads.id as summary_id',
                'ads.employee_id',
                'ads.attendance_date',
                'ads.first_in_at',
                'ads.last_out_at',
                'ads.scheduled_start_at',
                'ads.early_minutes',
                'ads.worked_minutes',
                'emp.employee_code',
                'emp.full_name',
                'emp.department',
                'emp.position',
                'ws.name as shift_name',
                'ws.start_time as shift_start_time',
            ]);

        $ranked = [];
        foreach ($rows as $idx => $row) {
            $firstIn = Carbon::parse($row->first_in_at);
            $earlyMins = (int) $row->early_minutes;
            $ranked[] = [
                'rank' => $idx + 1,
                'summary_id' => $row->summary_id,
                'employee_id' => $row->employee_id,
                'employee_code' => $row->employee_code,
                'full_name' => $row->full_name,
                'department' => $row->department ?: 'General',
                'position' => $row->position ?: 'Staff',
                'shift_name' => $row->shift_name ?: 'General Shift',
                'first_in_at' => $firstIn->format('Y-m-d H:i:s'),
                'first_in_time' => $firstIn->format('h:i A'),
                'scheduled_start_time' => $row->scheduled_start_at
                    ? Carbon::parse($row->scheduled_start_at)->format('h:i A')
                    : ($row->shift_start_time ?: '08:00 AM'),
                'early_minutes' => $earlyMins,
                'early_label' => $earlyMins > 0 ? "{$earlyMins}m early" : 'On time',
            ];
        }

        return $ranked;
    }

    /**
     * Generate the next unique numeric biometric_user_id for a store (starting at 101).
     */
    public function generateNextBiometricUserId(string $storeId): string
    {
        $existingIds = Employee::where('store_id', $storeId)
            ->whereNotNull('biometric_user_id')
            ->pluck('biometric_user_id')
            ->all();

        $maxNum = 100;
        $used = [];
        foreach ($existingIds as $val) {
            $trimmed = trim((string) $val);
            if ($trimmed === '') {
                continue;
            }
            $used[$trimmed] = true;
            if (ctype_digit($trimmed)) {
                $num = (int) $trimmed;
                if ($num > $maxNum) {
                    $maxNum = $num;
                }
            }
        }

        $candidateNum = $maxNum + 1;
        while (isset($used[(string) $candidateNum])) {
            $candidateNum++;
        }

        return (string) $candidateNum;
    }

    /**
     * Enqueue (and optionally dispatch immediately) biometric user sync records for an employee.
     */
    public function enqueueEmployeeSync(
        Employee $employee,
        ?string $specificDeviceId = null,
        string $action = 'upsert',
        bool $dispatchNow = true
    ): array {
        if (!Schema::hasTable('biometric_device_user_syncs')) {
            return [];
        }

        $storeId = (string) $employee->store_id;
        $action = $action === 'delete' ? 'delete' : 'upsert';

        $devicesQuery = BiometricDevice::where('store_id', $storeId)
            ->where('status', '!=', 'inactive');

        if ($specificDeviceId) {
            $devicesQuery->where('id', $specificDeviceId);
        }

        $devices = $devicesQuery->get();
        $results = [];

        foreach ($devices as $device) {
            $sync = BiometricDeviceUserSync::updateOrCreate(
                [
                    'biometric_device_id' => $device->id,
                    'employee_id' => $employee->id,
                ],
                [
                    'store_id' => $storeId,
                    'action' => $action,
                    'status' => 'pending',
                    'response_message' => 'Queued for biometric terminal sync',
                ]
            );

            if ($dispatchNow) {
                $sync = $this->dispatchDeviceUserSync($sync, $device, $employee);
            }

            $results[] = $sync->load('device:id,device_name,brand_or_model,location,connection_type,status');
        }

        return $results;
    }

    /**
     * Attempt direct HTTP/webhook user provisioning when a device has a push_url configured;
     * otherwise keep it pending for ZKTeco ADMS polling (getrequest/devicecmd) or USB export.
     */
    public function dispatchDeviceUserSync(
        BiometricDeviceUserSync $sync,
        BiometricDevice $device,
        Employee $employee
    ): BiometricDeviceUserSync {
        $pushUrl = trim((string) ($device->push_url ?? ''));
        if ($pushUrl === '') {
            $sync->update([
                'status' => 'pending',
                'response_message' => 'Queued for ADMS command polling / terminal sync',
            ]);
            return $sync->fresh();
        }

        $sync->attempts = ((int) $sync->attempts) + 1;
        $sync->last_attempted_at = now();

        $payload = [
            'action' => $sync->action,
            'biometric_user_id' => $employee->biometric_user_id ?: $employee->employee_code,
            'employee_code' => $employee->employee_code,
            'full_name' => $employee->full_name,
            'department' => $employee->department ?: 'General',
            'position' => $employee->position ?: 'Staff',
            'status' => $employee->status,
            'device_serial' => $device->serial_number,
            'brand_or_model' => $device->brand_or_model,
            'sync_id' => $sync->id,
        ];

        try {
            $response = Http::timeout(8)
                ->withHeaders([
                    'X-Device-Token' => (string) $device->api_token_or_key,
                    'Authorization' => 'Bearer ' . (string) $device->api_token_or_key,
                    'Accept' => 'application/json',
                ])
                ->post($pushUrl, $payload);

            if ($response->successful()) {
                $sync->status = 'synced';
                $sync->synced_at = now();
                $sync->response_message = 'HTTP ' . $response->status() . ': ' . mb_substr(trim((string) $response->body()) ?: 'OK', 0, 240);
                $sync->save();

                $device->update([
                    'last_seen_at' => now(),
                    'last_sync_at' => now(),
                    'status' => 'online',
                ]);
            } else {
                $sync->status = 'failed';
                $sync->response_message = 'HTTP ' . $response->status() . ': ' . mb_substr(trim((string) $response->body()) ?: 'Provisioning rejected', 0, 240);
                $sync->save();
            }
        } catch (\Throwable $e) {
            $sync->status = 'failed';
            $sync->response_message = mb_substr($e->getMessage(), 0, 240);
            $sync->save();
        }

        return $sync->fresh();
    }

    /**
     * Format a standard ZKTeco ADMS / iClock command line for a pending user sync record.
     */
    public function buildZktecoAdmsCommand(BiometricDeviceUserSync $sync, Employee $employee): string
    {
        $pin = preg_replace('/[\r\n\t]+/', ' ', (string) ($employee->biometric_user_id ?: $employee->employee_code));
        $name = preg_replace('/[\r\n\t]+/', ' ', (string) $employee->full_name);

        if ($sync->action === 'delete' || $employee->status === 'inactive') {
            return "C:{$sync->id}:DATA DELETE USERINFO PIN={$pin}";
        }

        return "C:{$sync->id}:DATA UPDATE USERINFO PIN={$pin}\tName={$name}\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=0000000100000000";
    }
}

