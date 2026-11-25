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

