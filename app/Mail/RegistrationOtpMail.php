<?php

namespace App\Mail;

use App\Support\PerformanceCache;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class RegistrationOtpMail extends Mailable
{
    use Queueable, SerializesModels;

    public string $otpCode;
    public string $recipientName;
    public int $expiresMinutes;
    public string $systemName;

    public function __construct(string $otpCode, string $recipientName = '', int $expiresMinutes = 10)
    {
        $this->otpCode = $otpCode;
        $this->recipientName = trim($recipientName);
        $this->expiresMinutes = $expiresMinutes;

        $branding = PerformanceCache::getSystemBranding();
        $this->systemName = (string) ($branding['system_name'] ?? config('app.name', 'Maaldhis'));
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "Verify your email address — {$this->systemName}",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.registration-otp',
            text: 'emails.registration-otp-text',
        );
    }
}

