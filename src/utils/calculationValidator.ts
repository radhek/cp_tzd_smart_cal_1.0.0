import { CalculationResult } from '../types/calculator';

/**
 * Validates whether a calculation result is complete, finite, and safe to persist.
 * Rejects undefined, null, NaN, Infinity, -Infinity, and invalid data.
 */
export function isValidCalculationResult(result: CalculationResult | null | undefined): boolean {
  if (!result || !result.items || !Array.isArray(result.items) || result.items.length === 0) {
    return false;
  }

  for (const item of result.items) {
    if (item.value === undefined || item.value === null) {
      return false;
    }

    if (typeof item.value === 'number') {
      if (isNaN(item.value) || !isFinite(item.value)) {
        return false;
      }
    } else if (typeof item.value === 'string') {
      const s = item.value.trim().toLowerCase();
      if (
        s === 'nan' ||
        s === 'infinity' ||
        s === '-infinity' ||
        s === 'null' ||
        s === 'undefined' ||
        s === 'invalid date'
      ) {
        return false;
      }
    } else if (item.value instanceof Date) {
      if (isNaN(item.value.getTime())) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Validates whether calculation inputs are present and safe for serialization.
 */
export function isValidCalculationInputs(inputs: Record<string, any> | null | undefined): boolean {
  if (!inputs || typeof inputs !== 'object') {
    return false;
  }

  // Ensure JSON serializability
  try {
    const json = JSON.stringify(inputs);
    if (!json || json === '{}' && Object.keys(inputs).length > 0) {
      return false;
    }
  } catch {
    return false;
  }

  return true;
}
