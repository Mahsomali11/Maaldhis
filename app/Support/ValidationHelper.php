<?php

namespace App\Support;

class ValidationHelper
{
    /**
     * Normalize an email address for consistent validation and persistence.
     */
    public static function normalizeEmail(?string $email): string
    {
        return strtolower(trim((string) ($email ?? '')));
    }

    /**
     * Strictly validate an email address in standard local@domain.tld format.
     * Rejects missing/malformed TLD (e.g. user@test), consecutive dots, whitespace, and invalid characters.
     */
    public static function isValidEmail(?string $email): bool
    {
        $normalized = trim((string) ($email ?? ''));
        if ($normalized === '' || strlen($normalized) > 254) {
            return false;
        }
        if (preg_match('/\s/', $normalized) || str_contains($normalized, '..')) {
            return false;
        }
        if (filter_var($normalized, FILTER_VALIDATE_EMAIL) === false) {
            return false;
        }

        $parts = explode('@', $normalized);
        if (count($parts) !== 2) {
            return false;
        }
        [$local, $domain] = $parts;
        if ($local === '' || strlen($local) > 64 || str_starts_with($local, '.') || str_ends_with($local, '.')) {
            return false;
        }
        if ($domain === '' || strlen($domain) > 253 || !str_contains($domain, '.')) {
            return false;
        }

        return (bool) preg_match(
            '/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/',
            $domain
        );
    }

    /**
     * Build Laravel validation rules enforcing strict email format (without external DNS calls).
     */
    public static function emailRules(bool $required = true, ?string $uniqueRule = null): array
    {
        $rules = [
            $required ? 'required' : 'nullable',
            'string',
            'email:rfc',
            'max:254',
            function (string $attribute, mixed $value, \Closure $fail): void {
                if ($value === null || trim((string) $value) === '') {
                    return;
                }
                if (!self::isValidEmail((string) $value)) {
                    $fail('Please enter a valid email address (e.g. name@example.com).');
                }
            },
        ];

        if ($uniqueRule !== null && $uniqueRule !== '') {
            $rules[] = $uniqueRule;
        }

        return $rules;
    }

    /**
     * Normalize a phone number by trimming and stripping spaces/hyphens/parentheses.
     */
    public static function normalizePhone(?string $phone): string
    {
        $trimmed = trim((string) ($phone ?? ''));
        if ($trimmed === '') {
            return '';
        }
        return preg_replace('/[\s\-()]+/', '', $trimmed) ?? $trimmed;
    }

    /**
     * Strictly validate a phone number: optional leading '+' followed by 7 to 15 digits only.
     * Rejects letters (e.g. 'H', 'a', 's') or non-numeric characters.
     */
    public static function isValidPhone(?string $phone): bool
    {
        $trimmed = trim((string) ($phone ?? ''));
        if ($trimmed === '') {
            return false;
        }
        if (!preg_match('/^\+?[0-9\s\-()]+$/', $trimmed)) {
            return false;
        }
        $compact = self::normalizePhone($trimmed);
        return (bool) preg_match('/^\+?\d{7,15}$/', $compact);
    }

    /**
     * Build Laravel validation rules enforcing digits-only phone numbers (optional leading '+', 7-15 digits).
     */
    public static function phoneRules(bool $required = false): array
    {
        return [
            $required ? 'required' : 'nullable',
            'string',
            'max:25',
            function (string $attribute, mixed $value, \Closure $fail): void {
                if ($value === null || trim((string) $value) === '') {
                    return;
                }
                if (!self::isValidPhone((string) $value)) {
                    $fail('Phone number must contain only digits (7–15 digits, optional leading +).');
                }
            },
        ];
    }
}

