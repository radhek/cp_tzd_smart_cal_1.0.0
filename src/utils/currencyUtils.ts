import { CurrencyCode } from '../types/finance';

export const DEFAULT_CURRENCY: CurrencyCode = 'INR';

/**
 * Converts major currency units (e.g. ₹100.50) to integer minor currency units (e.g. 10050 paise).
 * Avoids binary floating-point representation errors using precision rounding.
 */
export function toMinorUnits(amount: number | string): number {
  const numeric = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(numeric) || !isFinite(numeric)) return 0;
  return Math.round(numeric * 100);
}

/**
 * Converts integer minor currency units (e.g. 10050 paise) to major currency units (e.g. 100.50).
 */
export function fromMinorUnits(minorUnits: number): number {
  if (isNaN(minorUnits) || !isFinite(minorUnits)) return 0;
  return minorUnits / 100;
}

/**
 * Formats integer minor currency units into a formatted locale string.
 * Example: 2500000 -> "₹25,000.00"
 */
export function formatCurrency(
  minorUnits: number,
  currencyCode: CurrencyCode = DEFAULT_CURRENCY,
  locale = 'en-IN'
): string {
  const major = fromMinorUnits(minorUnits);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    // Fallback if locale or currency code is unsupported
    const symbol = currencyCode === 'INR' ? '₹' : `${currencyCode} `;
    return `${symbol}${major.toFixed(2)}`;
  }
}

/**
 * Formats integer minor currency units into an integer or standard decimal string without currency symbol.
 * Example: 2500000 -> "25,000.00"
 */
export function formatCurrencyAmountOnly(
  minorUnits: number,
  locale = 'en-IN'
): string {
  const major = fromMinorUnits(minorUnits);
  try {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return major.toFixed(2);
  }
}

/**
 * Parses user text input (e.g. "1,250.50" or "500") into integer minor currency units (125050 or 50000).
 */
export function parseCurrencyInput(input: string): number {
  if (!input) return 0;
  // Clean whitespace, commas, currency symbols
  const cleaned = input.replace(/[^\d.-]/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : toMinorUnits(parsed);
}
