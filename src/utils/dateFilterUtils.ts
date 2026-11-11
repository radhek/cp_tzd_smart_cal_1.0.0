export type DateRangePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export interface DateRangeFilter {
  preset: DateRangePreset;
  startDate?: number; // ms timestamp
  endDate?: number;   // ms timestamp
}

/**
 * Returns the exact millisecond start and end boundaries for a given date range preset.
 * Deterministic with respect to the passed referenceTime (defaults to Date.now()).
 */
export function getDateRangeTimestamps(
  preset: DateRangePreset,
  customStart?: number,
  customEnd?: number,
  referenceTime: number = Date.now()
): { start: number; end: number } {
  const ref = new Date(referenceTime);

  switch (preset) {
    case 'today': {
      const start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 0, 0, 0, 0).getTime();
      const end = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 23, 59, 59, 999).getTime();
      return { start, end };
    }

    case 'yesterday': {
      const yesterday = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 1);
      const start = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 0, 0, 0, 0).getTime();
      const end = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 23, 59, 59, 999).getTime();
      return { start, end };
    }

    case 'this_week': {
      // Assuming week starts on Monday
      const day = ref.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + diffToMonday);
      const sunday = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + diffToMonday + 6);
      const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate(), 0, 0, 0, 0).getTime();
      const end = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate(), 23, 59, 59, 999).getTime();
      return { start, end };
    }

    case 'this_month': {
      const start = new Date(ref.getFullYear(), ref.getMonth(), 1, 0, 0, 0, 0).getTime();
      const lastDay = new Date(ref.getFullYear(), ref.getMonth() + 1, 0).getDate();
      const end = new Date(ref.getFullYear(), ref.getMonth(), lastDay, 23, 59, 59, 999).getTime();
      return { start, end };
    }

    case 'last_month': {
      const start = new Date(ref.getFullYear(), ref.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
      const lastDay = new Date(ref.getFullYear(), ref.getMonth(), 0).getDate();
      const end = new Date(ref.getFullYear(), ref.getMonth() - 1, lastDay, 23, 59, 59, 999).getTime();
      return { start, end };
    }

    case 'this_year': {
      const start = new Date(ref.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
      const end = new Date(ref.getFullYear(), 11, 31, 23, 59, 59, 999).getTime();
      return { start, end };
    }

    case 'custom': {
      const start = customStart ?? 0;
      const end = customEnd ?? Infinity;
      return { start, end };
    }

    case 'all':
    default:
      return { start: 0, end: Infinity };
  }
}

/**
 * Returns a human-friendly localized description of the date range.
 */
export function formatDateRangeLabel(
  preset: DateRangePreset,
  start?: number,
  end?: number
): string {
  switch (preset) {
    case 'today':
      return 'Today';
    case 'yesterday':
      return 'Yesterday';
    case 'this_week':
      return 'This Week';
    case 'this_month':
      return 'This Month';
    case 'last_month':
      return 'Last Month';
    case 'this_year':
      return 'This Year';
    case 'custom': {
      if (start && end && end !== Infinity) {
        const s = new Date(start).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
        const e = new Date(end).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
        return `${s} - ${e}`;
      }
      return 'Custom Range';
    }
    case 'all':
    default:
      return 'All Time';
  }
}
