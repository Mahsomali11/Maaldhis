<?php

namespace App\Services;

use App\Mail\RegistrationOtpMail;
use App\Models\EmailVerification;
use App\Support\ValidationHelper;
use Carbon\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

class RegistrationOtpService
{
    public const OTP_EXPIRY_MINUTES = 10;
    public const RESEND_COOLDOWN_SECONDS = 60;
    public const MAX_ATTEMPTS = 5;
    public const VERIFICATION_TOKEN_TTL_MINUTES = 30;

    public static function maskEmail(string $email): string
    {
        $normalized = ValidationHelper::normalizeEmail($email);
        $parts = explode('@', $normalized);
        if (count($parts) !== 2) {
            return $normalized;
        }
        [$local, $domain] = $parts;
        $len = strlen($local);
        if ($len <= 1) {
            $maskedLocal = '*';
        } elseif ($len === 2) {
            $maskedLocal = $local[0] . '*';
        } else {
            $maskedLocal = $local[0] . str_repeat('*', min(4, $len - 2)) . $local[$len - 1];
        }

        return $maskedLocal . '@' . $domain;
    }

    /**
     * Generate a 6-digit hashed OTP and send it via Laravel's Mailer.
     */
    public function sendOtp(string $rawEmail, string $fullName = '', bool $isResend = false): array
    {
        $email = ValidationHelper::normalizeEmail($rawEmail);
        $existing = EmailVerification::where('email', $email)->first();

        if ($existing && $existing->last_sent_at) {
            $elapsed = (int) $existing->last_sent_at->diffInSeconds(now(), false);
            if ($elapsed >= 0 && $elapsed < self::RESEND_COOLDOWN_SECONDS) {
                $retryAfter = self::RESEND_COOLDOWN_SECONDS - $elapsed;
                if ($isResend) {
                    return [
                        'sent' => false,
                        'status' => 429,
                        'message' => "Please wait {$retryAfter} seconds before requesting a new code.",
                        'retry_after' => $retryAfter,
                    ];
                }

                // If Step 1 is re-submitted quickly for the same unverified email while an unexpired OTP exists,
                // keep the active OTP valid instead of blocking navigation back to the verification screen.
                if (!empty($existing->code_hash) && $existing->expires_at && $existing->expires_at->isFuture()) {
                    return [
                        'sent' => true,
                        'status' => 200,
                        'email' => $email,
                        'masked_email' => self::maskEmail($email),
                        'expires_in' => max(1, (int) now()->diffInSeconds($existing->expires_at, false)),
                        'cooldown_seconds' => $retryAfter,
                    ];
                }
            }
        }

        $otp = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $expiresAt = now()->addMinutes(self::OTP_EXPIRY_MINUTES);

        $record = EmailVerification::updateOrCreate(
            ['email' => $email],
            [
                'code_hash' => Hash::make($otp),
                'verification_token_hash' => null,
                'attempts' => 0,
                'expires_at' => $expiresAt,
                'verified_at' => null,
                'last_sent_at' => now(),
            ]
        );

        try {
            Mail::to($email)->send(new RegistrationOtpMail($otp, $fullName, self::OTP_EXPIRY_MINUTES));
        } catch (\Throwable $e) {
            $record->delete();
            throw $e;
        }

        return [
            'sent' => true,
            'status' => 200,
            'email' => $email,
            'masked_email' => self::maskEmail($email),
            'expires_in' => self::OTP_EXPIRY_MINUTES * 60,
            'cooldown_seconds' => self::RESEND_COOLDOWN_SECONDS,
        ];
    }

    /**
     * Verify a 6-digit OTP code, invalidate it once matched, and issue a single-use verification token.
     */
    public function verifyOtp(string $rawEmail, string $otp): array
    {
        $email = ValidationHelper::normalizeEmail($rawEmail);
        $cleanOtp = trim($otp);

        if (!preg_match('/^\d{6}$/', $cleanOtp)) {
            return [
                'verified' => false,
                'status' => 422,
                'message' => 'Please enter a valid 6-digit verification code.',
            ];
        }

        $record = EmailVerification::where('email', $email)->first();
        if (!$record || empty($record->code_hash)) {
            return [
                'verified' => false,
                'status' => 422,
                'message' => 'No active verification code found. Please request a new code.',
            ];
        }

        if (!$record->expires_at || $record->expires_at->isPast()) {
            $record->update(['code_hash' => null]);
            return [
                'verified' => false,
                'status' => 422,
                'message' => 'Verification code has expired. Please request a new code.',
            ];
        }

        if ($record->attempts >= self::MAX_ATTEMPTS) {
            $record->update(['code_hash' => null]);
            return [
                'verified' => false,
                'status' => 422,
                'message' => 'Too many invalid attempts. Please request a new verification code.',
            ];
        }

        if (!Hash::check($cleanOtp, $record->code_hash)) {
            $record->increment('attempts');
            $remaining = max(0, self::MAX_ATTEMPTS - (int) $record->attempts);
            if ($remaining === 0) {
                $record->update(['code_hash' => null]);
                return [
                    'verified' => false,
                    'status' => 422,
                    'message' => 'Too many invalid attempts. Please request a new verification code.',
                ];
            }

            return [
                'verified' => false,
                'status' => 422,
                'message' => 'Invalid verification code. Please check your email and try again.',
            ];
        }

        $verificationToken = Str::random(64);
        $verifiedAt = now();
        $record->update([
            'code_hash' => null,
            'verified_at' => $verifiedAt,
            'verification_token_hash' => hash('sha256', $verificationToken),
        ]);

        return [
            'verified' => true,
            'status' => 200,
            'email' => $email,
            'verification_token' => $verificationToken,
            'verified_at' => $verifiedAt,
        ];
    }

    /**
     * Validate and return verified timestamp for a single-use verification token without deleting it yet.
     */
    public function findValidVerifiedRecord(string $rawEmail, ?string $token): ?EmailVerification
    {
        $email = ValidationHelper::normalizeEmail($rawEmail);
        $cleanToken = trim((string) ($token ?? ''));
        if ($email === '' || $cleanToken === '') {
            return null;
        }

        $record = EmailVerification::where('email', $email)
            ->where('verification_token_hash', hash('sha256', $cleanToken))
            ->whereNotNull('verified_at')
            ->first();

        if (!$record || !$record->verified_at) {
            return null;
        }

        if ($record->verified_at->lt(now()->subMinutes(self::VERIFICATION_TOKEN_TTL_MINUTES))) {
            return null;
        }

        return $record;
    }
}

