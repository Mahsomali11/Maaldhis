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
}

