/**
 * Shared input validation and numeric sanitization helpers.
 */

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/;

export const isValidUpiId = value => {
  const clean = (value || '').trim();
  if (!clean) return true; // Optional unless required explicitly
  return UPI_REGEX.test(clean);
};

export const isValidPhoneNumber = value => {
  const clean = (value || '').trim();
  if (!clean) return false;
  const digits = clean.replace(/[\s+()-]/g, '');
  return /^\d{7,15}$/.test(digits);
};

/**
 * Strips negative signs and invalid characters from decimal input while
 * preserving trailing decimal point during typing (e.g. "12.").
 */
export const sanitizePositiveDecimalInput = raw => {
  const text = String(raw ?? '').replace(/[^0-9.]/g, '');
  const firstDot = text.indexOf('.');
  if (firstDot === -1) {
    return text;
  }
  const intPart = text.slice(0, firstDot);
  const decPart = text.slice(firstDot + 1).replace(/\./g, '').slice(0, 2);
  return `${intPart}.${decPart}`;
};

