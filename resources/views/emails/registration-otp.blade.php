<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Email Verification Code</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
        <tr>
            <td align="center">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:32px;">
                    <tr>
                        <td>
                            <h1 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#111827;">{{ $systemName }}</h1>
                            <p style="margin:0 0 20px;font-size:14px;color:#4b5563;">
                                {{ $recipientName !== '' ? "Hi {$recipientName}," : 'Hello,' }}
                            </p>
                            <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#374151;">
                                Use the 6-digit verification code below to verify your email address and continue creating your account:
                            </p>
                            <div style="margin:24px 0;padding:18px 24px;background-color:#f9fafb;border:1px dashed #d1d5db;border-radius:10px;text-align:center;">
                                <span style="font-size:32px;font-weight:800;letter-spacing:10px;color:#111827;font-family:'Courier New',Courier,monospace;">{{ $otpCode }}</span>
                            </div>
                            <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4b5563;">
                                This verification code expires in <strong>{{ $expiresMinutes }} minutes</strong>.
                            </p>
                            <p style="margin:0;font-size:12px;line-height:1.5;color:#6b7280;">
                                If you did not request this code, you can safely ignore this email.
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>

