export function normalizeEmail(email: string): string {
  return String(email ?? '').trim().toLowerCase();
}

const DOMAIN_TLD_REGEX =
  /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;
const LOCAL_PART_REGEX = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;

/**
 * Strictly validates standard local@domain.tld email addresses.
 * Rejects missing domain/TLD (e.g. "user@test"), consecutive dots, whitespace, and malformed characters.
 */
export function isValidEmail(email: string): boolean {
  const value = String(email ?? '').trim();
  if (!value || value.length > 254 || /\s/.test(value) || value.includes('..')) {
    return false;
  }
  const parts = value.split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || !LOCAL_PART_REGEX.test(local)) {
    return false;
  }
  if (!domain || domain.length > 253 || !domain.includes('.')) {
    return false;
  }
  return DOMAIN_TLD_REGEX.test(domain);
}

/**
 * Normalize phone by removing spaces, hyphens, and parentheses.
 */
export function normalizePhone(phone: string): string {
  return String(phone ?? '').trim().replace(/[\s\-()]+/g, '');
}

/**
 * Strictly validate phone numbers: optional leading '+' followed by 7-15 digits only.
 * Rejects letters (e.g. 'H', 'a', 's') and other non-numeric characters.
 */
export function isValidPhone(phone: string): boolean {
  const trimmed = String(phone ?? '').trim();
  if (!trimmed) return false;
  if (!/^\+?[0-9\s\-()]+$/.test(trimmed)) return false;
  const compact = normalizePhone(trimmed);
  return /^\+?\d{7,15}$/.test(compact);
}

/**
 * Restrict phone input to digits, optional leading '+', spaces, hyphens, and parentheses.
 */
export function sanitizePhoneInput(value: string): string {
  const cleaned = String(value ?? '').replace(/[^0-9+\s\-()]/g, '');
  // Keep '+' only at the very start if present
  if (cleaned.includes('+')) {
    const startsWithPlus = cleaned.trimStart().startsWith('+');
    const withoutPlus = cleaned.replace(/\+/g, '');
    return startsWithPlus ? `+${withoutPlus}` : withoutPlus;
  }
  return cleaned;
}

