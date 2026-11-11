import { RepeatFrequency, SnoozeOption, ReminderStatus, FinanceReminder } from '../types/finance';

/**
 * Calculates the next occurrence timestamp for a recurring reminder.
 * Safely handles month-end days (e.g. Jan 31 -> Feb 28/29) and leap years.
 */
export function calculateNextOccurrence(
  currentDueDate: number,
  frequency: RepeatFrequency,
  customIntervalDays: number = 1
): number {
  if (frequency === 'none') {
    return currentDueDate;
  }

  const current = new Date(currentDueDate);
  const next = new Date(currentDueDate);

  switch (frequency) {
    case 'daily': {
      const step = Math.max(1, customIntervalDays || 1);
      next.setDate(next.getDate() + step);
      break;
    }

    case 'weekly': {
      const step = Math.max(1, customIntervalDays || 1);
      next.setDate(next.getDate() + 7 * step);
      break;
    }

    case 'monthly': {
      const step = Math.max(1, customIntervalDays || 1);
      const originalDay = current.getDate();
      const targetMonth = current.getMonth() + step;

      // Set to 1st of target month first to avoid premature overflow
      next.setDate(1);
      next.setMonth(targetMonth);

      // Find total days in the target month (day 0 of month + 1)
      const daysInTargetMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      // Clamp day to available days in month (e.g. 31 -> 28/29 for Feb, 31 -> 30 for Apr)
      const clampedDay = Math.min(originalDay, daysInTargetMonth);
      next.setDate(clampedDay);
      break;
    }

    case 'yearly': {
      const step = Math.max(1, customIntervalDays || 1);
      const originalMonth = current.getMonth();
      const originalDay = current.getDate();
      const targetYear = current.getFullYear() + step;

      next.setDate(1);
      next.setFullYear(targetYear, originalMonth, 1);

      const daysInTargetMonth = new Date(targetYear, originalMonth + 1, 0).getDate();
      const clampedDay = Math.min(originalDay, daysInTargetMonth);
      next.setDate(clampedDay);
      break;
    }

    case 'custom': {
      const step = Math.max(1, customIntervalDays || 1);
      next.setDate(next.getDate() + step);
      break;
    }

    default:
      return currentDueDate;
  }

  return next.getTime();
}

/**
 * Calculates the snoozed timestamp for a reminder without altering its original due date.
 */
export function calculateSnoozeDate(
  snoozeOption: SnoozeOption,
  customDate?: number,
  now: number = Date.now()
): number {
  switch (snoozeOption) {
    case '1_hour':
      return now + 60 * 60 * 1000;
    case 'tomorrow':
      return now + 24 * 60 * 60 * 1000;
    case '3_days':
      return now + 3 * 24 * 60 * 60 * 1000;
    case '1_week':
      return now + 7 * 24 * 60 * 60 * 1000;
    case 'custom':
      return customDate && customDate > now ? customDate : now + 24 * 60 * 60 * 1000;
    default:
      return now + 24 * 60 * 60 * 1000;
  }
}

/**
 * Dynamically resolves the effective status of a reminder:
 * 'completed' | 'cancelled' | 'snoozed' | 'overdue' | 'upcoming'
 */
export function getEffectiveReminderStatus(
  reminder: FinanceReminder,
  now: number = Date.now()
): ReminderStatus {
  if (reminder.status === 'completed' || reminder.isCompleted) {
    return 'completed';
  }
  if (reminder.status === 'cancelled') {
    return 'cancelled';
  }
  if (reminder.status === 'snoozed' && reminder.snoozedUntil && reminder.snoozedUntil > now) {
    return 'snoozed';
  }
  if (reminder.dueDate < now) {
    return 'overdue';
  }
  return 'upcoming';
}

/**
 * Formats a timestamp into YYYY-MM-DD for simple text date inputs.
 */
export function formatDateInput(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a timestamp into HH:MM (24h) for simple text time inputs.
 */
export function formatTimeInput(timestamp: number): string {
  const d = new Date(timestamp);
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Combines YYYY-MM-DD and HH:MM into a millisecond timestamp.
 */
export function combineDateTime(dateStr: string, timeStr: string = '09:00'): number {
  const [yearStr, monthStr, dayStr] = dateStr.trim().split('-');
  const [hourStr, minStr] = timeStr.trim().split(':');

  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10) - 1;
  const day = parseInt(dayStr, 10);
  const hour = parseInt(hourStr || '9', 10);
  const min = parseInt(minStr || '0', 10);

  if (isNaN(year) || isNaN(month) || isNaN(day)) {
    return Date.now();
  }

  const d = new Date(year, month, day, isNaN(hour) ? 9 : hour, isNaN(min) ? 0 : min, 0, 0);
  return d.getTime();
}

/**
 * Human-readable relative due status description (e.g. "Overdue by 2 days", "Due today", "In 3 days").
 */
export function formatRelativeDueDate(
  dueDate: number,
  now: number = Date.now()
): { label: string; isOverdue: boolean; isToday: boolean } {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const startOfDue = new Date(dueDate);
  startOfDue.setHours(0, 0, 0, 0);

  const diffDays = Math.round((startOfDue.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) {
    const absDays = Math.abs(diffDays);
    return {
      label: absDays === 1 ? 'Overdue by 1 day' : `Overdue by ${absDays} days`,
      isOverdue: true,
      isToday: false,
    };
  }
  if (diffDays === 0) {
    return {
      label: 'Due today',
      isOverdue: false,
      isToday: true,
    };
  }
  if (diffDays === 1) {
    return {
      label: 'Due tomorrow',
      isOverdue: false,
      isToday: false,
    };
  }
  return {
    label: `Due in ${diffDays} days`,
    isOverdue: false,
    isToday: false,
  };
}

/**
 * Checks whether a reminder has an explicit, valid scheduled time configured.
 * Returns false if reminderTime is null, 0, or if the timestamp represents
 * a date-only boundary at midnight (00:00:00.000).
 */
export function hasConfiguredTime(
  reminderTime?: number | null,
  dueDate?: number | null
): boolean {
  if (reminderTime === null || reminderTime === 0) {
    return false;
  }
  const ts = reminderTime !== undefined && reminderTime !== null ? reminderTime : dueDate;
  if (!ts || isNaN(ts) || ts <= 0) {
    return false;
  }

  const d = new Date(ts);
  const isLocalMidnight =
    d.getHours() === 0 &&
    d.getMinutes() === 0 &&
    d.getSeconds() === 0 &&
    d.getMilliseconds() === 0;

  const isUtcMidnight =
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0;

  if (isLocalMidnight || isUtcMidnight) {
    return false;
  }
  return true;
}

/**
 * Formats an exact due date, e.g. "9 Nov 2026" in English, or localized in GU/HI.
 */
export function formatExactDueDate(timestamp: number, locale: string = 'en'): string {
  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return '';

  if (locale && locale.startsWith('en')) {
    const day = d.getDate();
    const month = d.toLocaleDateString('en-US', { month: 'short' });
    const year = d.getFullYear();
    return `${day} ${month} ${year}`;
  }

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/**
 * Formats an exact reminder time, e.g. "12:45 PM" in English, or localized.
 */
export function formatExactReminderTime(timestamp: number, locale: string = 'en'): string {
  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return '';

  if (locale && locale.startsWith('en')) {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  }

  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export type ReminderDisplayStatus =
  | 'upcoming'
  | 'due_today'
  | 'overdue'
  | 'completed'
  | 'snoozed'
  | 'cancelled';

/**
 * Resolves the visual presentation status for reminder cards:
 * 'upcoming' | 'due_today' | 'overdue' | 'completed' | 'snoozed' | 'cancelled'
 */
export function getReminderDisplayStatus(
  reminder: FinanceReminder,
  now: number = Date.now()
): ReminderDisplayStatus {
  if (reminder.status === 'completed' || reminder.isCompleted) {
    return 'completed';
  }
  if (reminder.status === 'cancelled') {
    return 'cancelled';
  }
  if (reminder.status === 'snoozed' && reminder.snoozedUntil && reminder.snoozedUntil > now) {
    return 'snoozed';
  }

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const startOfDue = new Date(reminder.dueDate);
  startOfDue.setHours(0, 0, 0, 0);

  const diffDays = Math.round((startOfDue.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) {
    return 'overdue';
  }

  if (diffDays === 0) {
    const hasTime = hasConfiguredTime(reminder.reminderTime, reminder.dueDate);
    const triggerTime = reminder.reminderTime || reminder.dueDate;
    if (hasTime && triggerTime < now) {
      return 'overdue';
    }
    return 'due_today';
  }

  return 'upcoming';
}

/**
 * Returns the timestamp for sorting reminders by their next active scheduled occurrence.
 */
export function getNextScheduledTime(reminder: FinanceReminder): number {
  if (reminder.status === 'snoozed' && reminder.snoozedUntil) {
    return reminder.snoozedUntil;
  }
  return reminder.reminderTime || reminder.dueDate;
}

/**
 * Sorts active reminders by their next scheduled date and time, earliest first.
 * In 'all' tab, active reminders appear first, followed by completed/cancelled ones.
 */
export function sortReminders(
  reminders: FinanceReminder[],
  filter?: string
): FinanceReminder[] {
  return [...reminders].sort((a, b) => {
    const aActive = !a.isCompleted && a.status !== 'completed' && a.status !== 'cancelled';
    const bActive = !b.isCompleted && b.status !== 'completed' && b.status !== 'cancelled';

    if (aActive && !bActive) return -1;
    if (!aActive && bActive) return 1;

    if (aActive && bActive) {
      const aTime = getNextScheduledTime(a);
      const bTime = getNextScheduledTime(b);
      return aTime - bTime;
    }

    const aComp = a.completedAt || a.dueDate;
    const bComp = b.completedAt || b.dueDate;
    return bComp - aComp;
  });
}
