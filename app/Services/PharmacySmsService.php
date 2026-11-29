<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class PharmacySmsService
{
    /**
     * Send or queue a pharmacy SMS reminder (pickup ready or medication refill due).
     * Never throws if SMS gateway env vars are unconfigured; logs every attempt cleanly.
     */
    public function sendReminder(array $payload): array
    {
        $storeId = (string) $payload['store_id'];
        $phone = trim((string) $payload['phone']);
        $message = trim((string) $payload['message']);
        $reminderType = (string) ($payload['reminder_type'] ?? 'pickup');
        $recipientName = $payload['recipient_name'] ?? null;
        $patientId = $payload['patient_id'] ?? null;
        $prescriptionId = $payload['prescription_id'] ?? null;
        $sentBy = $payload['sent_by'] ?? 'Pharmacist';

        $webhookUrl = env('SMS_WEBHOOK_URL');
        $twilioSid = env('TWILIO_SID');
        $twilioToken = env('TWILIO_TOKEN');
        $twilioFrom = env('TWILIO_FROM');

        $provider = 'log';
        $status = 'queued';
        $providerResponse = 'SMS gateway not configured; reminder logged & queued safely.';

        if (!empty($webhookUrl)) {
            $provider = 'webhook';
            try {
                $res = Http::timeout(8)->post($webhookUrl, [
                    'to' => $phone,
                    'message' => $message,
                    'type' => $reminderType,
                ]);
                if ($res->successful()) {
                    $status = 'sent';
                    $providerResponse = 'HTTP ' . $res->status();
                } else {
                    $status = 'failed';
                    $providerResponse = 'HTTP ' . $res->status() . ': ' . substr($res->body(), 0, 200);
                }
            } catch (\Throwable $e) {
                $status = 'failed';
                $providerResponse = substr($e->getMessage(), 0, 200);
            }
        } elseif (!empty($twilioSid) && !empty($twilioToken) && !empty($twilioFrom)) {
            $provider = 'twilio';
            try {
                $res = Http::withBasicAuth($twilioSid, $twilioToken)
                    ->asForm()
                    ->timeout(8)
                    ->post("https://api.twilio.com/2010-04-01/Accounts/{$twilioSid}/Messages.json", [
                        'From' => $twilioFrom,
                        'To' => $phone,
                        'Body' => $message,
                    ]);
                if ($res->successful()) {
                    $status = 'sent';
                    $providerResponse = 'Twilio SID: ' . ($res->json('sid') ?? 'ok');
                } else {
                    $status = 'failed';
                    $providerResponse = 'Twilio HTTP ' . $res->status();
                }
            } catch (\Throwable $e) {
                $status = 'failed';
                $providerResponse = substr($e->getMessage(), 0, 200);
            }
        }

        $logId = (string) Str::uuid();
        $now = now();
        $row = [
            'id' => $logId,
            'store_id' => $storeId,
            'patient_id' => $patientId,
            'prescription_id' => $prescriptionId,
            'recipient_name' => $recipientName,
            'phone' => $phone,
            'reminder_type' => $reminderType,
            'message' => $message,
            'provider' => $provider,
            'status' => $status,
            'provider_response' => $providerResponse,
            'sent_by' => $sentBy,
            'created_at' => $now,
            'updated_at' => $now,
        ];

        DB::table('pharmacy_sms_logs')->insert($row);

        return [
            'success' => $status !== 'failed',
            'status' => $status,
            'provider' => $provider,
            'log' => $row,
        ];
    }
}

