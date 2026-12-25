/**
 * Normalizes Indian phone input to canonical "+91XXXXXXXXXX" format.
 * Returns null if the input does not represent a valid 10-digit Indian phone number.
 */
export function normalizeIndianPhone(input: string): string | null {
  const cleaned = input.replace(/[\s\-().]/g, '');
  let digits = cleaned;

  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (!/^\d{10}$/.test(digits)) {
    return null;
  }

  if (/^(\d)\1{9}$/.test(digits)) {
    return null;
  }

  return `+91${digits}`;
}

/**
 * Formats "+919876543210" as "+91 98765 43210" for readable display.
 */
export function formatPhoneDisplay(phone: string): string {
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) return phone;
  const ten = normalized.slice(3);
  return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`;
}

/**
 * Extracts digits-only E.164 format without "+" for wa.me links (e.g. "919876543210").
 */
export function toWhatsAppDigits(phone: string): string {
  const normalized = normalizeIndianPhone(phone);
  if (normalized) {
    return normalized.slice(1);
  }
  return phone.replace(/\D/g, '');
}
