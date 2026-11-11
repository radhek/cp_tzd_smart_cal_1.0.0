import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { runMigrations, setDatabaseInstance, closeDatabase } from '../src/services/workspace/database';
import { FinanceRepository } from '../src/services/finance/financeRepository';
import { FinanceReminder } from '../src/types/finance';
import {
  hasConfiguredTime,
  formatExactDueDate,
  formatExactReminderTime,
  getReminderDisplayStatus,
  getNextScheduledTime,
  sortReminders,
  getEffectiveReminderStatus,
} from '../src/utils/reminderDateUtils';
import enTranslations from '../src/i18n/locales/en/translation.json';
import hiTranslations from '../src/i18n/locales/hi/translation.json';
import guTranslations from '../src/i18n/locales/gu/translation.json';

function createExpoSqliteAdapter(syncDb: DatabaseSync) {
  return {
    execAsync: async (sql: string) => {
      syncDb.exec(sql);
    },
    getFirstAsync: async <T>(sql: string, ...params: any[]): Promise<T | null> => {
      const stmt = syncDb.prepare(sql);
      const row = stmt.get(...params);
      return (row as T) ?? null;
    },
    getAllAsync: async <T>(sql: string, ...params: any[]): Promise<T[]> => {
      const stmt = syncDb.prepare(sql);
      const rows = stmt.all(...params);
      return rows as T[];
    },
    runAsync: async (sql: string, ...params: any[]) => {
      const stmt = syncDb.prepare(sql);
      const res = stmt.run(...params);
      return { lastInsertRowId: Number(res.lastInsertRowid), changes: Number(res.changes) };
    },
    withTransactionAsync: async <T>(cb: () => Promise<T>): Promise<T> => {
      syncDb.exec('BEGIN TRANSACTION;');
      try {
        const result = await cb();
        syncDb.exec('COMMIT;');
        return result;
      } catch (err) {
        syncDb.exec('ROLLBACK;');
        throw err;
      }
    },
  };
}

async function setupFreshTestDatabase() {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  return { syncDb, adapter };
}

// =========================================================================
// SCENARIO 1: Reminder with a specific time
// =========================================================================
test('SCENARIO 1: Reminder with a specific scheduled time', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const targetDate = new Date(2026, 10, 9, 12, 45, 0, 0); // 9 Nov 2026, 12:45 PM
  const targetTimestamp = targetDate.getTime();

  const reminder = await FinanceRepository.createReminder({
    title: 'Vendor Bill Payment',
    amount: 150000,
    currencyCode: 'INR',
    dueDate: targetTimestamp,
    reminderTime: targetTimestamp,
    type: 'bill_payment',
    repeatFrequency: 'none',
  });

  assert.ok(reminder.id);
  assert.equal(reminder.dueDate, targetTimestamp);
  assert.equal(reminder.reminderTime, targetTimestamp);

  // Time is configured
  assert.equal(hasConfiguredTime(reminder.reminderTime, reminder.dueDate), true);

  // Format exact date & time
  const formattedDate = formatExactDueDate(reminder.dueDate, 'en');
  const formattedTime = formatExactReminderTime(reminder.reminderTime, 'en');

  assert.equal(formattedDate, '9 Nov 2026');
  assert.equal(formattedTime, '12:45 PM');

  await closeDatabase();
});

// =========================================================================
// SCENARIO 2: Reminder without a time
// =========================================================================
test('SCENARIO 2: Reminder without a scheduled time (Time not set)', () => {
  // Midnight local date-only
  const midnightDate = new Date(2026, 10, 9, 0, 0, 0, 0).getTime();
  assert.equal(hasConfiguredTime(midnightDate, midnightDate), false);

  // Explicit null/0 reminderTime
  assert.equal(hasConfiguredTime(null, midnightDate), false);
  assert.equal(hasConfiguredTime(0, midnightDate), false);
  assert.equal(hasConfiguredTime(undefined, undefined), false);

  // Check localization strings exist for "Time not set"
  assert.equal(enTranslations.finance.reminders.timeNotSet, 'Time not set');
  assert.equal(hiTranslations.finance.reminders.timeNotSet, 'समय सेट नहीं है');
  assert.equal(guTranslations.finance.reminders.timeNotSet, 'સમય સેટ કરેલ નથી');
});

// =========================================================================
// SCENARIO 3: Overdue reminder
// =========================================================================
test('SCENARIO 3: Overdue reminder status evaluation', () => {
  const fixedNow = new Date(2026, 10, 9, 14, 0, 0, 0).getTime(); // 9 Nov 2026, 2:00 PM

  // Reminder due 2 days ago
  const pastDueDate = new Date(2026, 10, 7, 10, 0, 0, 0).getTime();
  const pastReminder: FinanceReminder = {
    id: 'rem-past',
    title: 'Past Electricity Bill',
    dueDate: pastDueDate,
    reminderTime: pastDueDate,
    type: 'bill_payment',
    repeatFrequency: 'none',
    status: 'upcoming',
    isCompleted: false,
    currencyCode: 'INR',
    isNotificationEnabled: true,
    createdAt: pastDueDate - 86400000,
    updatedAt: pastDueDate - 86400000,
  };

  const status = getReminderDisplayStatus(pastReminder, fixedNow);
  assert.equal(status, 'overdue');

  // Reminder due today at 9:00 AM (earlier than 2:00 PM now)
  const earlierTodayDate = new Date(2026, 10, 9, 9, 0, 0, 0).getTime();
  const earlierTodayReminder: FinanceReminder = {
    ...pastReminder,
    dueDate: earlierTodayDate,
    reminderTime: earlierTodayDate,
  };
  const earlierStatus = getReminderDisplayStatus(earlierTodayReminder, fixedNow);
  assert.equal(earlierStatus, 'overdue');
});

// =========================================================================
// SCENARIO 4: Completed reminder
// =========================================================================
test('SCENARIO 4: Completed reminder status evaluation', () => {
  const fixedNow = new Date(2026, 10, 9, 14, 0, 0, 0).getTime();
  const pastDueDate = new Date(2026, 10, 7, 10, 0, 0, 0).getTime();

  const completedReminder: FinanceReminder = {
    id: 'rem-completed',
    title: 'Settled Loan',
    dueDate: pastDueDate,
    reminderTime: pastDueDate,
    type: 'payment_due',
    repeatFrequency: 'none',
    status: 'completed',
    isCompleted: true,
    completedAt: fixedNow - 3600000,
    currencyCode: 'INR',
    isNotificationEnabled: false,
    createdAt: pastDueDate,
    updatedAt: fixedNow,
  };

  const status = getReminderDisplayStatus(completedReminder, fixedNow);
  assert.equal(status, 'completed');
  assert.equal(getEffectiveReminderStatus(completedReminder, fixedNow), 'completed');
});

// =========================================================================
// SCENARIO 5: Snoozed reminder
// =========================================================================
test('SCENARIO 5: Snoozed reminder status evaluation', () => {
  const fixedNow = new Date(2026, 10, 9, 14, 0, 0, 0).getTime();
  const pastDueDate = new Date(2026, 10, 7, 10, 0, 0, 0).getTime();
  const snoozedUntil = fixedNow + 7200000; // 2 hours in the future

  const snoozedReminder: FinanceReminder = {
    id: 'rem-snoozed',
    title: 'Follow Up Later',
    dueDate: pastDueDate,
    reminderTime: pastDueDate,
    snoozedUntil,
    type: 'purchase_followup',
    repeatFrequency: 'none',
    status: 'snoozed',
    isCompleted: false,
    currencyCode: 'INR',
    isNotificationEnabled: true,
    createdAt: pastDueDate,
    updatedAt: fixedNow,
  };

  const status = getReminderDisplayStatus(snoozedReminder, fixedNow);
  assert.equal(status, 'snoozed');

  // getNextScheduledTime should use snoozedUntil for sorting
  assert.equal(getNextScheduledTime(snoozedReminder), snoozedUntil);
});

// =========================================================================
// SCENARIO 6: Recurring reminder
// =========================================================================
test('SCENARIO 6: Recurring reminder configuration and translations', () => {
  assert.equal(enTranslations.finance.reminders.repeat.daily, 'Daily');
  assert.equal(enTranslations.finance.reminders.repeat.weekly, 'Weekly');
  assert.equal(enTranslations.finance.reminders.repeat.monthly, 'Monthly');
  assert.equal(enTranslations.finance.reminders.repeat.yearly, 'Yearly');
  assert.equal(enTranslations.finance.reminders.repeat.custom, 'Custom Interval');

  assert.equal(guTranslations.finance.reminders.repeat.monthly, 'માસિક');
  assert.equal(hiTranslations.finance.reminders.repeat.monthly, 'मासिक');
});

// =========================================================================
// SCENARIO 7: Linked person and purchase
// =========================================================================
test('SCENARIO 7: Linked person and purchase relationships', async () => {
  const { syncDb } = await setupFreshTestDatabase();

  const person = await FinanceRepository.createPerson({
    name: 'Rahul Sharma',
    role: 'customer',
    phone: '+91 9876543210',
  });

  const purchase = await FinanceRepository.createPurchase({
    title: 'Raw Timber Wood Batch',
    subtotal: 5000000,
    discountAmount: 0,
    taxAmount: 0,
    currencyCode: 'INR',
    purchaseDate: Date.now(),
    vendorId: person.id,
    items: [
      {
        name: 'Timber Logs',
        quantity: 1,
        unitPrice: 5000000,
        subtotal: 5000000,
        currencyCode: 'INR',
      },
    ],
  });

  const reminder = await FinanceRepository.createReminder({
    title: 'Collect Payment from Rahul',
    amount: 5000000,
    currencyCode: 'INR',
    dueDate: Date.now() + 86400000,
    reminderTime: Date.now() + 86400000,
    type: 'money_collection',
    personId: person.id,
    purchaseId: purchase.id,
  });

  assert.equal(reminder.personId, person.id);
  assert.equal(reminder.purchaseId, purchase.id);

  await closeDatabase();
});

// =========================================================================
// SCENARIO 8: Reminder with amount and notes
// =========================================================================
test('SCENARIO 8: Reminder with amount and notes', async () => {
  const { syncDb } = await setupFreshTestDatabase();

  const reminder = await FinanceRepository.createReminder({
    title: 'Annual Office Lease',
    description: 'Quarterly advance payment for the 3rd floor workspace.',
    amount: 7500000, // ₹75,000.00 in minor units
    currencyCode: 'INR',
    dueDate: Date.now() + 86400000 * 10,
    reminderTime: Date.now() + 86400000 * 10,
    type: 'bill_payment',
  });

  assert.equal(reminder.amount, 7500000);
  assert.equal(reminder.description, 'Quarterly advance payment for the 3rd floor workspace.');

  await closeDatabase();
});

// =========================================================================
// SCENARIO 9: Long Gujarati/Hindi titles
// =========================================================================
test('SCENARIO 9: Long Gujarati/Hindi titles with unicode characters', async () => {
  const { syncDb } = await setupFreshTestDatabase();

  const gujaratiTitle = 'ઓફિસ ભાડું અને વીજળી બિલ સમયસર ચૂકવણી કરવી - દિવાળી બોનસ રિમાઇન્ડર 🪔✨';
  const gujaratiNotes = 'આ મહિને વીજળી બિલ અને જીએસટી ચૂકવણી સમયસર કરવાની છે.';

  const remGu = await FinanceRepository.createReminder({
    title: gujaratiTitle,
    description: gujaratiNotes,
    amount: 2500000,
    currencyCode: 'INR',
    dueDate: Date.now() + 86400000,
    reminderTime: Date.now() + 86400000,
    type: 'bill_payment',
  });

  assert.equal(remGu.title, gujaratiTitle);
  assert.equal(remGu.description, gujaratiNotes);

  const hindiTitle = 'कार्यालय का किराया एवं बिजली बिल समय पर भुगतान करना - आवश्यक 💡🏢';
  const remHi = await FinanceRepository.createReminder({
    title: hindiTitle,
    amount: 1500000,
    currencyCode: 'INR',
    dueDate: Date.now() + 86400000 * 2,
    reminderTime: Date.now() + 86400000 * 2,
    type: 'bill_payment',
  });

  assert.equal(remHi.title, hindiTitle);

  await closeDatabase();
});

// =========================================================================
// SCENARIO 10: Device timezone, date formatting & sorting
// =========================================================================
test('SCENARIO 10: Date formatting and active sorting by next scheduled time earliest first', () => {
  const baseTimestamp = new Date(2026, 10, 9, 10, 0, 0, 0).getTime(); // 9 Nov 2026, 10:00 AM

  // Test en formatting
  const enDate = formatExactDueDate(baseTimestamp, 'en');
  const enTime = formatExactReminderTime(baseTimestamp, 'en');
  assert.equal(enDate, '9 Nov 2026');
  assert.equal(enTime, '10:00 AM');

  // Test Gujarati and Hindi date formatting
  const guDate = formatExactDueDate(baseTimestamp, 'gu');
  const hiDate = formatExactDueDate(baseTimestamp, 'hi');
  assert.ok(guDate.length > 0);
  assert.ok(hiDate.length > 0);

  // Test sorting active reminders by next scheduled date and time, earliest first
  const rem1: FinanceReminder = {
    id: 'r-late',
    title: 'Late Meeting',
    dueDate: baseTimestamp + 7200000, // 12:00 PM
    reminderTime: baseTimestamp + 7200000,
    type: 'custom',
    repeatFrequency: 'none',
    status: 'upcoming',
    isCompleted: false,
    currencyCode: 'INR',
    isNotificationEnabled: true,
    createdAt: baseTimestamp,
    updatedAt: baseTimestamp,
  };

  const rem2: FinanceReminder = {
    id: 'r-early',
    title: 'Early Meeting',
    dueDate: baseTimestamp + 1800000, // 10:30 AM
    reminderTime: baseTimestamp + 1800000,
    type: 'custom',
    repeatFrequency: 'none',
    status: 'upcoming',
    isCompleted: false,
    currencyCode: 'INR',
    isNotificationEnabled: true,
    createdAt: baseTimestamp,
    updatedAt: baseTimestamp,
  };

  const rem3: FinanceReminder = {
    id: 'r-snoozed',
    title: 'Snoozed Item',
    dueDate: baseTimestamp - 3600000, // original was 9:00 AM
    reminderTime: baseTimestamp - 3600000,
    snoozedUntil: baseTimestamp + 900000, // snoozed until 10:15 AM
    type: 'custom',
    repeatFrequency: 'none',
    status: 'snoozed',
    isCompleted: false,
    currencyCode: 'INR',
    isNotificationEnabled: true,
    createdAt: baseTimestamp,
    updatedAt: baseTimestamp,
  };

  const remCompleted: FinanceReminder = {
    id: 'r-completed',
    title: 'Done Item',
    dueDate: baseTimestamp - 3600000,
    reminderTime: baseTimestamp - 3600000,
    type: 'custom',
    repeatFrequency: 'none',
    status: 'completed',
    isCompleted: true,
    completedAt: baseTimestamp,
    currencyCode: 'INR',
    isNotificationEnabled: false,
    createdAt: baseTimestamp,
    updatedAt: baseTimestamp,
  };

  // Sort list [rem1 (12:00 PM), remCompleted, rem2 (10:30 AM), rem3 (10:15 AM)]
  const sorted = sortReminders([rem1, remCompleted, rem2, rem3], 'all');

  // Expected active order: rem3 (10:15 AM), rem2 (10:30 AM), rem1 (12:00 PM), followed by remCompleted
  assert.equal(sorted[0].id, 'r-snoozed');
  assert.equal(sorted[1].id, 'r-early');
  assert.equal(sorted[2].id, 'r-late');
  assert.equal(sorted[3].id, 'r-completed');
});
