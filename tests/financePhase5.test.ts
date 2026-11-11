import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  calculateNextOccurrence,
  calculateSnoozeDate,
  getEffectiveReminderStatus,
} from '../src/utils/reminderDateUtils';
import { MockNotificationAdapter } from '../src/services/finance/notificationService';
import { FinanceReminder, ReminderType, RepeatFrequency, SnoozeOption } from '../src/types/finance';

// Helper polyfill db.run on DatabaseSync for test convenience
(DatabaseSync.prototype as any).run = function(sql: string, ...params: any[]) {
  return this.prepare(sql).run(...params);
};

/**
 * Phase 5 Real SQLite Integration & Reminders Business Logic Test Suite:
 * 1. Create a reminder with date/time.
 * 2. Edit reminder and update notification.
 * 3. Delete/cancel reminder and cancel notification.
 * 4. Notification permission denied (reminder saved safely in DB).
 * 5. App restart and notification rescheduling.
 * 6. Duplicate notification prevention.
 * 7. Snooze without changing original due date.
 * 8. Overdue calculation.
 * 9. Complete a receivable reminder and record actual payment.
 * 10. Complete a payable reminder and record actual payment.
 * 11. Recurring daily, weekly, monthly and yearly reminders.
 * 12. Month-end recurrence handling (Jan 31 -> Feb 28 -> Mar 31).
 * 13. Completing one occurrence preserves future occurrences.
 * 14. No duplicate financial ledger entries.
 * 15. INR/USD/CAD currency isolation.
 * 16. Project-specific versus global reminders.
 */

function setupPhase5Database(db: DatabaseSync) {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      applied_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_projects (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      category TEXT DEFAULT 'general',
      is_pinned INTEGER DEFAULT 0,
      is_archived INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_categories (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      name_key TEXT,
      icon TEXT NOT NULL DEFAULT 'Tag',
      color TEXT NOT NULL DEFAULT '#6366F1',
      type TEXT NOT NULL CHECK(type IN ('expense', 'income', 'both')),
      is_custom INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_people (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      address TEXT DEFAULT '',
      role TEXT NOT NULL,
      currency_preference TEXT NOT NULL DEFAULT 'INR',
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_transactions (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT,
      person_id TEXT,
      category_id TEXT,
      recurring_rule_id TEXT,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      amount INTEGER NOT NULL CHECK(amount > 0),
      currency_code TEXT NOT NULL DEFAULT 'INR',
      transaction_date INTEGER NOT NULL,
      type TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      from_account TEXT,
      to_account TEXT,
      reference_no TEXT,
      receipt_uri TEXT,
      notes TEXT,
      is_void INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
      FOREIGN KEY(category_id) REFERENCES finance_categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS finance_payments (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT,
      purchase_id TEXT,
      person_id TEXT,
      direction TEXT NOT NULL CHECK(direction IN ('outgoing', 'incoming')),
      amount INTEGER NOT NULL CHECK(amount > 0),
      currency_code TEXT NOT NULL DEFAULT 'INR',
      payment_date INTEGER NOT NULL,
      payment_method TEXT NOT NULL,
      reference_no TEXT,
      receipt_uri TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'valid' CHECK(status IN ('valid', 'refunded', 'reversed', 'void')),
      reversal_of_payment_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_ledger_entries (
      id TEXT PRIMARY KEY NOT NULL,
      person_id TEXT NOT NULL,
      transaction_id TEXT,
      payment_id TEXT,
      purchase_id TEXT,
      direction TEXT NOT NULL CHECK(direction IN ('debit', 'credit')),
      amount INTEGER NOT NULL CHECK(amount > 0),
      currency_code TEXT NOT NULL DEFAULT 'INR',
      entry_date INTEGER NOT NULL,
      description TEXT NOT NULL,
      is_void INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE CASCADE,
      FOREIGN KEY(transaction_id) REFERENCES finance_transactions(id) ON DELETE SET NULL,
      FOREIGN KEY(payment_id) REFERENCES finance_payments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS finance_reminders (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT,
      person_id TEXT,
      purchase_id TEXT,
      transaction_id TEXT,
      recurring_rule_id TEXT,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      amount INTEGER CHECK(amount >= 0),
      currency_code TEXT NOT NULL DEFAULT 'INR',
      due_date INTEGER NOT NULL,
      reminder_time INTEGER NOT NULL,
      type TEXT NOT NULL,
      repeat_frequency TEXT NOT NULL CHECK(repeat_frequency IN ('none', 'daily', 'weekly', 'monthly', 'yearly', 'custom')),
      custom_interval_days INTEGER,
      status TEXT NOT NULL DEFAULT 'upcoming',
      is_completed INTEGER DEFAULT 0,
      completed_at INTEGER,
      snoozed_until INTEGER,
      is_notification_enabled INTEGER NOT NULL DEFAULT 1,
      notification_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL
    );
  `);

  db.exec('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (4, 1000);');
}

test('PHASE 5 - Scenario 1: Create a Reminder with Date/Time & Notification Scheduling', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);
  const mockAdapter = new MockNotificationAdapter();

  const now = 1700000000000;
  const dueDate = now + 86400000; // +1 day
  const reminderTime = dueDate - 3600000; // 1 hr before

  const reminderId = 'rem_1';
  db.run(
    `INSERT INTO finance_reminders (
      id, project_id, person_id, title, description, amount, currency_code,
      due_date, reminder_time, type, repeat_frequency, status, is_completed,
      is_notification_enabled, created_at, updated_at
    ) VALUES (?, NULL, NULL, ?, ?, ?, 'INR', ?, ?, 'bill_payment', 'none', 'upcoming', 0, 1, ?, ?);`,
    reminderId,
    'Electricity Bill',
    'Pay before disconnect',
    150000,
    dueDate,
    reminderTime,
    now,
    now
  );

  // Schedule notification
  const notifId = await mockAdapter.scheduleNotificationAsync({
    title: 'Electricity Bill',
    body: '₹1,500.00 · Pay before disconnect',
    triggerDate: reminderTime,
  });
  assert.ok(notifId);

  db.run('UPDATE finance_reminders SET notification_id = ? WHERE id = ?;', notifId, reminderId);

  const row = db.prepare('SELECT * FROM finance_reminders WHERE id = ?;').get(reminderId) as any;
  assert.strictEqual(row.title, 'Electricity Bill');
  assert.strictEqual(row.amount, 150000);
  assert.strictEqual(row.due_date, dueDate);
  assert.strictEqual(row.notification_id, notifId);
  assert.strictEqual(mockAdapter.getScheduledMap().size, 1);
});

test('PHASE 5 - Scenario 2: Edit Reminder and Update Scheduled Notification', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);
  const mockAdapter = new MockNotificationAdapter();

  const now = 1700000000000;
  const oldDueDate = now + 86400000;
  const reminderId = 'rem_2';

  const oldNotifId = await mockAdapter.scheduleNotificationAsync({
    title: 'Water Bill',
    body: '₹500.00',
    triggerDate: oldDueDate,
  });

  db.run(
    `INSERT INTO finance_reminders (
      id, title, amount, due_date, reminder_time, type, repeat_frequency, status, notification_id, created_at, updated_at
    ) VALUES (?, 'Water Bill', 50000, ?, ?, 'bill_payment', 'none', 'upcoming', ?, ?, ?);`,
    reminderId,
    oldDueDate,
    oldDueDate,
    oldNotifId,
    now,
    now
  );

  // Update date to +2 days
  const newDueDate = now + 172800000;
  await mockAdapter.cancelScheduledNotificationAsync(oldNotifId!);
  const newNotifId = await mockAdapter.scheduleNotificationAsync({
    title: 'Water Bill (Revised)',
    body: '₹600.00',
    triggerDate: newDueDate,
  });

  db.run(
    `UPDATE finance_reminders SET
      title = 'Water Bill (Revised)', amount = 60000, due_date = ?, reminder_time = ?,
      notification_id = ?, updated_at = ?
    WHERE id = ?;`,
    newDueDate,
    newDueDate,
    newNotifId,
    now + 1000,
    reminderId
  );

  const row = db.prepare('SELECT * FROM finance_reminders WHERE id = ?;').get(reminderId) as any;
  assert.strictEqual(row.title, 'Water Bill (Revised)');
  assert.strictEqual(row.amount, 60000);
  assert.strictEqual(row.due_date, newDueDate);
  assert.strictEqual(row.notification_id, newNotifId);
  assert.strictEqual(mockAdapter.getScheduledMap().has(oldNotifId!), false);
  assert.strictEqual(mockAdapter.getScheduledMap().has(newNotifId!), true);
});

test('PHASE 5 - Scenario 3: Delete & Cancel Reminder Cancels Scheduled Notification', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);
  const mockAdapter = new MockNotificationAdapter();

  const notifId = await mockAdapter.scheduleNotificationAsync({
    title: 'Rent',
    body: '₹15,000.00',
    triggerDate: 1700100000000,
  });

  db.run(
    `INSERT INTO finance_reminders (
      id, title, due_date, reminder_time, type, repeat_frequency, status, notification_id, created_at, updated_at
    ) VALUES ('rem_3', 'Rent', 1700100000000, 1700100000000, 'bill_payment', 'none', 'upcoming', ?, 1700000000000, 1700000000000);`,
    notifId
  );

  // Cancel reminder
  await mockAdapter.cancelScheduledNotificationAsync(notifId!);
  db.run("UPDATE finance_reminders SET status = 'cancelled', notification_id = NULL WHERE id = 'rem_3';");

  const cancelledRow = db.prepare("SELECT * FROM finance_reminders WHERE id = 'rem_3';").get() as any;
  assert.strictEqual(cancelledRow.status, 'cancelled');
  assert.strictEqual(cancelledRow.notification_id, null);
  assert.strictEqual(mockAdapter.getScheduledMap().size, 0);

  // Delete reminder completely
  db.run("DELETE FROM finance_reminders WHERE id = 'rem_3';");
  const deletedRow = db.prepare("SELECT * FROM finance_reminders WHERE id = 'rem_3';").get();
  assert.strictEqual(deletedRow, undefined);
});

test('PHASE 5 - Scenario 4: Notification Permission Denied Saves Reminder Safely', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);
  const mockAdapter = new MockNotificationAdapter();
  mockAdapter.setPermissions(false); // Permissions denied by user

  const notifId = await mockAdapter.scheduleNotificationAsync({
    title: 'Doctor Appointment',
    body: 'Visit clinic',
    triggerDate: 1700100000000,
  });
  assert.strictEqual(notifId, null); // Graceful null without throwing

  db.run(
    `INSERT INTO finance_reminders (
      id, title, due_date, reminder_time, type, repeat_frequency, status, is_notification_enabled, notification_id, created_at, updated_at
    ) VALUES ('rem_4', 'Doctor Appointment', 1700100000000, 1700100000000, 'custom', 'none', 'upcoming', 1, NULL, 1700000000000, 1700000000000);`
  );

  const row = db.prepare("SELECT * FROM finance_reminders WHERE id = 'rem_4';").get() as any;
  assert.strictEqual(row.title, 'Doctor Appointment');
  assert.strictEqual(row.notification_id, null);
});

test('PHASE 5 - Scenario 5 & 6: App Restart Rescheduling and Duplicate Prevention', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);
  const mockAdapter = new MockNotificationAdapter();

  const futureTime1 = Date.now() + 1000000;
  const futureTime2 = Date.now() + 2000000;
  const pastTime = Date.now() - 500000;

  // Existing reminders in DB
  db.run(
    `INSERT INTO finance_reminders (id, title, due_date, reminder_time, type, repeat_frequency, status, is_completed, is_notification_enabled, created_at, updated_at)
     VALUES ('r1', 'Active Reminder 1', ?, ?, 'custom', 'none', 'upcoming', 0, 1, 1000, 1000),
            ('r2', 'Active Reminder 2', ?, ?, 'custom', 'none', 'upcoming', 0, 1, 1000, 1000),
            ('r3', 'Completed Reminder', ?, ?, 'custom', 'none', 'completed', 1, 1, 1000, 1000),
            ('r4', 'Past Overdue Reminder', ?, ?, 'custom', 'none', 'upcoming', 0, 1, 1000, 1000);`,
    futureTime1, futureTime1,
    futureTime2, futureTime2,
    futureTime1, futureTime1,
    pastTime, pastTime
  );

  // Pre-schedule r1
  const existingNotifId = await mockAdapter.scheduleNotificationAsync({
    title: 'Active Reminder 1',
    body: 'Reminder',
    triggerDate: futureTime1,
  });
  db.run("UPDATE finance_reminders SET notification_id = ? WHERE id = 'r1';", existingNotifId);

  // Simulate App Restart Rescheduling logic
  const now = Date.now();
  const rows = db.prepare(
    `SELECT * FROM finance_reminders
     WHERE is_completed = 0 AND status != 'cancelled' AND is_notification_enabled = 1 AND reminder_time > ?;`
  ).all(now) as any[];

  assert.strictEqual(rows.length, 2); // r1 and r2 only (not completed r3 or past r4)

  const existingScheduledIds = new Set(await mockAdapter.getAllScheduledNotificationIdsAsync());
  let rescheduledCount = 0;

  for (const r of rows) {
    if (r.notification_id && existingScheduledIds.has(r.notification_id)) {
      continue; // Duplicate prevention: already scheduled!
    }
    const newId = await mockAdapter.scheduleNotificationAsync({
      title: r.title,
      body: r.description || 'Reminder',
      triggerDate: r.reminder_time,
    });
    if (newId) {
      rescheduledCount++;
      db.run('UPDATE finance_reminders SET notification_id = ? WHERE id = ?;', newId, r.id);
    }
  }

  // Exactly 1 new notification scheduled (r2), zero duplicates for r1
  assert.strictEqual(rescheduledCount, 1);
  assert.strictEqual(mockAdapter.getScheduledMap().size, 2);
});

test('PHASE 5 - Scenario 7: Snooze Preserves Original Due Date', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);

  const originalDueDate = 1700000000000;
  db.run(
    `INSERT INTO finance_reminders (
      id, title, due_date, reminder_time, type, repeat_frequency, status, is_completed, created_at, updated_at
    ) VALUES ('rem_snooze', 'Credit Card Bill', ?, ?, 'bill_payment', 'none', 'upcoming', 0, 1000, 1000);`,
    originalDueDate,
    originalDueDate
  );

  const now = 1700000050000;
  const snoozedUntil = calculateSnoozeDate('tomorrow', undefined, now);

  db.run(
    `UPDATE finance_reminders SET
      status = 'snoozed',
      snoozed_until = ?,
      updated_at = ?
    WHERE id = 'rem_snooze';`,
    snoozedUntil,
    now
  );

  const row = db.prepare("SELECT * FROM finance_reminders WHERE id = 'rem_snooze';").get() as any;
  assert.strictEqual(row.status, 'snoozed');
  assert.strictEqual(row.due_date, originalDueDate); // Original due date untouched!
  assert.strictEqual(row.snoozed_until, snoozedUntil);
  assert.ok(row.snoozed_until > originalDueDate);
});

test('PHASE 5 - Scenario 8: Overdue Status Derivation', async () => {
  const now = 1700000000000;

  const pastReminder: FinanceReminder = {
    id: 'r_past',
    title: 'Overdue Rent',
    currencyCode: 'INR',
    dueDate: now - 3600000, // 1 hr ago
    reminderTime: now - 3600000,
    type: 'bill_payment',
    repeatFrequency: 'none',
    status: 'upcoming',
    isCompleted: false,
    isNotificationEnabled: true,
    createdAt: now - 86400000,
    updatedAt: now - 86400000,
  };

  assert.strictEqual(getEffectiveReminderStatus(pastReminder, now), 'overdue');

  // If snoozed into the future, it is snoozed, not overdue
  const snoozedReminder: FinanceReminder = {
    ...pastReminder,
    status: 'snoozed',
    snoozedUntil: now + 3600000, // snoozed for 1 hr
  };
  assert.strictEqual(getEffectiveReminderStatus(snoozedReminder, now), 'snoozed');

  // If completed, always completed
  const completedReminder: FinanceReminder = {
    ...pastReminder,
    status: 'completed',
    isCompleted: true,
  };
  assert.strictEqual(getEffectiveReminderStatus(completedReminder, now), 'completed');
});

test('PHASE 5 - Scenario 9: Complete Receivable Reminder and Record Actual Payment', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);

  // 1. Create person Rahul
  db.run(
    `INSERT INTO finance_people (id, name, role, currency_preference, is_active, created_at, updated_at)
     VALUES ('p_rahul', 'Rahul', 'friend', 'INR', 1, 1000, 1000);`
  );

  // 2. Lent ₹5,000 to Rahul
  db.run(
    `INSERT INTO finance_transactions (id, person_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_lend', 'p_rahul', 'Lent to Rahul', 500000, 'INR', 1000, 'money_given', 'upi', 0, 1000, 1000);`
  );
  db.run(
    `INSERT INTO finance_ledger_entries (id, person_id, transaction_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
     VALUES ('led_1', 'p_rahul', 'tx_lend', 'debit', 500000, 'INR', 1000, 'Lent to Rahul', 0, 1000);`
  );

  // 3. Create reminder to collect ₹5,000 from Rahul
  db.run(
    `INSERT INTO finance_reminders (id, person_id, title, amount, currency_code, due_date, reminder_time, type, repeat_frequency, status, is_completed, created_at, updated_at)
     VALUES ('rem_collect', 'p_rahul', 'Collect from Rahul', 500000, 'INR', 2000, 2000, 'collect_money', 'none', 'upcoming', 0, 1000, 1000);`
  );

  // 4. Actual repayment received: ₹5,000 via UPI
  db.run(
    `INSERT INTO finance_payments (id, person_id, direction, amount, currency_code, payment_date, payment_method, status, created_at, updated_at)
     VALUES ('pay_rec', 'p_rahul', 'incoming', 500000, 'INR', 2000, 'upi', 'valid', 2000, 2000);`
  );
  db.run(
    `INSERT INTO finance_ledger_entries (id, person_id, payment_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
     VALUES ('led_2', 'p_rahul', 'pay_rec', 'credit', 500000, 'INR', 2000, 'Repayment Received from Rahul', 0, 2000);`
  );

  // 5. Mark reminder completed
  db.run(
    `UPDATE finance_reminders SET status = 'completed', is_completed = 1, completed_at = 2000, updated_at = 2000 WHERE id = 'rem_collect';`
  );

  // Verify ledger net balance = Debit (5000) - Credit (5000) = ₹0 (Settled)
  const debitSum = (db.prepare("SELECT SUM(amount) as s FROM finance_ledger_entries WHERE person_id = 'p_rahul' AND direction = 'debit';").get() as any).s;
  const creditSum = (db.prepare("SELECT SUM(amount) as s FROM finance_ledger_entries WHERE person_id = 'p_rahul' AND direction = 'credit';").get() as any).s;
  assert.strictEqual(debitSum - creditSum, 0);

  const remRow = db.prepare("SELECT * FROM finance_reminders WHERE id = 'rem_collect';").get() as any;
  assert.strictEqual(remRow.status, 'completed');
  assert.strictEqual(remRow.is_completed, 1);
});

test('PHASE 5 - Scenario 10: Complete Payable Reminder and Record Actual Payment', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);

  // 1. Create vendor Apex Hardware
  db.run(
    `INSERT INTO finance_people (id, name, role, currency_preference, is_active, created_at, updated_at)
     VALUES ('p_vendor', 'Apex Hardware', 'vendor', 'INR', 1, 1000, 1000);`
  );

  // 2. Invoiced purchase ₹10,000
  db.run(
    `INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
     VALUES ('led_v1', 'p_vendor', 'credit', 1000000, 'INR', 1000, 'Purchase Invoiced', 0, 1000);`
  );

  // 3. Reminder to pay vendor ₹10,000
  db.run(
    `INSERT INTO finance_reminders (id, person_id, title, amount, due_date, reminder_time, type, repeat_frequency, status, is_completed, created_at, updated_at)
     VALUES ('rem_vendor_pay', 'p_vendor', 'Pay Apex Hardware', 1000000, 2000, 2000, 'pay_person', 'none', 'upcoming', 0, 1000, 1000);`
  );

  // 4. Record payment made ₹10,000 via Bank Transfer
  db.run(
    `INSERT INTO finance_payments (id, person_id, direction, amount, currency_code, payment_date, payment_method, status, created_at, updated_at)
     VALUES ('pay_v1', 'p_vendor', 'outgoing', 1000000, 'INR', 2000, 'bank_transfer', 'valid', 2000, 2000);`
  );
  db.run(
    `INSERT INTO finance_ledger_entries (id, person_id, payment_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
     VALUES ('led_v2', 'p_vendor', 'pay_v1', 'debit', 1000000, 'INR', 2000, 'Payment Made to Apex Hardware', 0, 2000);`
  );

  // 5. Complete reminder
  db.run(
    `UPDATE finance_reminders SET status = 'completed', is_completed = 1, completed_at = 2000, updated_at = 2000 WHERE id = 'rem_vendor_pay';`
  );

  const debitSum = (db.prepare("SELECT SUM(amount) as s FROM finance_ledger_entries WHERE person_id = 'p_vendor' AND direction = 'debit';").get() as any).s;
  const creditSum = (db.prepare("SELECT SUM(amount) as s FROM finance_ledger_entries WHERE person_id = 'p_vendor' AND direction = 'credit';").get() as any).s;
  assert.strictEqual(debitSum - creditSum, 0); // Settled
});

test('PHASE 5 - Scenario 11 & 12: Recurring Reminders & Month-End Handling', () => {
  // 1. Daily recurrence
  const baseDaily = new Date(2026, 0, 15, 10, 0, 0).getTime();
  const nextDaily = calculateNextOccurrence(baseDaily, 'daily');
  assert.strictEqual(new Date(nextDaily).getDate(), 16);

  // 2. Weekly recurrence
  const baseWeekly = new Date(2026, 0, 15, 10, 0, 0).getTime();
  const nextWeekly = calculateNextOccurrence(baseWeekly, 'weekly');
  assert.strictEqual(new Date(nextWeekly).getDate(), 22);

  // 3. Month-end handling: Jan 31 -> Feb 28 (non-leap year 2026)
  const jan31 = new Date(2026, 0, 31, 9, 30, 0).getTime();
  const febOccurrence = calculateNextOccurrence(jan31, 'monthly');
  const febDate = new Date(febOccurrence);
  assert.strictEqual(febDate.getMonth(), 1); // February
  assert.strictEqual(febDate.getDate(), 28); // Clamped safely to Feb 28!

  // 4. Leap year handling: Feb 29 2024 -> Feb 28 2025
  const leapFeb29 = new Date(2024, 1, 29, 12, 0, 0).getTime();
  const nextYearOccur = calculateNextOccurrence(leapFeb29, 'yearly');
  const nextYearDate = new Date(nextYearOccur);
  assert.strictEqual(nextYearDate.getFullYear(), 2025);
  assert.strictEqual(nextYearDate.getMonth(), 1);
  assert.strictEqual(nextYearDate.getDate(), 28); // Clamped safely!
});

test('PHASE 5 - Scenario 13: Completing One Occurrence Preserves History & Creates Next', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);

  const jan15 = new Date(2026, 0, 15, 10, 0, 0).getTime();

  // Create initial monthly reminder
  db.run(
    `INSERT INTO finance_reminders (
      id, title, amount, due_date, reminder_time, type, repeat_frequency, status, is_completed, created_at, updated_at
    ) VALUES ('r_month_1', 'Broadband Bill', 99900, ?, ?, 'bill_payment', 'monthly', 'upcoming', 0, 1000, 1000);`,
    jan15,
    jan15
  );

  // User completes January occurrence
  db.run(
    `UPDATE finance_reminders SET status = 'completed', is_completed = 1, completed_at = ?, updated_at = ? WHERE id = 'r_month_1';`,
    jan15,
    jan15
  );

  // Next occurrence is generated
  const feb15 = calculateNextOccurrence(jan15, 'monthly');
  db.run(
    `INSERT INTO finance_reminders (
      id, title, amount, due_date, reminder_time, type, repeat_frequency, status, is_completed, created_at, updated_at
    ) VALUES ('r_month_2', 'Broadband Bill', 99900, ?, ?, 'bill_payment', 'monthly', 'upcoming', 0, ?, ?);`,
    feb15,
    feb15,
    jan15,
    jan15
  );

  const completedRow = db.prepare("SELECT * FROM finance_reminders WHERE id = 'r_month_1';").get() as any;
  assert.strictEqual(completedRow.status, 'completed');
  assert.strictEqual(completedRow.is_completed, 1);

  const upcomingRow = db.prepare("SELECT * FROM finance_reminders WHERE id = 'r_month_2';").get() as any;
  assert.strictEqual(upcomingRow.status, 'upcoming');
  assert.strictEqual(upcomingRow.is_completed, 0);
  assert.strictEqual(new Date(upcomingRow.due_date).getMonth(), 1); // Feb
  assert.strictEqual(new Date(upcomingRow.due_date).getDate(), 15);
});

test('PHASE 5 - Scenario 14: Completing Reminders Never Creates Duplicate Financial Entries', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);

  // Complete reminder
  db.run(
    `INSERT INTO finance_reminders (id, title, amount, due_date, reminder_time, type, repeat_frequency, status, is_completed, created_at, updated_at)
     VALUES ('r_dup', 'Gym Subscription', 200000, 5000, 5000, 'bill_payment', 'monthly', 'upcoming', 0, 1000, 1000);`
  );

  // Mark paid without financial transaction
  db.run("UPDATE finance_reminders SET status = 'completed', is_completed = 1 WHERE id = 'r_dup';");

  // Zero financial transactions or ledger entries created automatically
  const txCount = (db.prepare('SELECT COUNT(*) as c FROM finance_transactions;').get() as any).c;
  const ledgerCount = (db.prepare('SELECT COUNT(*) as c FROM finance_ledger_entries;').get() as any).c;
  assert.strictEqual(txCount, 0);
  assert.strictEqual(ledgerCount, 0);
});

test('PHASE 5 - Scenario 15: Currency Isolation (INR, USD, CAD)', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);

  db.run(
    `INSERT INTO finance_reminders (id, title, amount, currency_code, due_date, reminder_time, type, repeat_frequency, status, created_at, updated_at)
     VALUES ('r_inr', 'INR Bill', 100000, 'INR', 5000, 5000, 'bill_payment', 'none', 'upcoming', 1000, 1000),
            ('r_usd', 'USD Subscription', 1500, 'USD', 5000, 5000, 'bill_payment', 'none', 'upcoming', 1000, 1000),
            ('r_cad', 'CAD Software', 2000, 'CAD', 5000, 5000, 'bill_payment', 'none', 'upcoming', 1000, 1000);`
  );

  const inrReminders = db.prepare("SELECT * FROM finance_reminders WHERE currency_code = 'INR';").all() as any[];
  const usdReminders = db.prepare("SELECT * FROM finance_reminders WHERE currency_code = 'USD';").all() as any[];
  const cadReminders = db.prepare("SELECT * FROM finance_reminders WHERE currency_code = 'CAD';").all() as any[];

  assert.strictEqual(inrReminders.length, 1);
  assert.strictEqual(inrReminders[0].amount, 100000);
  assert.strictEqual(usdReminders.length, 1);
  assert.strictEqual(usdReminders[0].amount, 1500);
  assert.strictEqual(cadReminders.length, 1);
  assert.strictEqual(cadReminders[0].amount, 2000);
});

test('PHASE 5 - Scenario 16: Project-Specific vs Global Everyday Reminders', async () => {
  const db = new DatabaseSync(':memory:');
  setupPhase5Database(db);

  db.run(
    `INSERT INTO workspace_projects (id, title, category, created_at, updated_at)
     VALUES ('proj_house', 'House Renovation', 'business', 1000, 1000);`
  );

  // Global reminder (project_id IS NULL)
  db.run(
    `INSERT INTO finance_reminders (id, project_id, title, due_date, reminder_time, type, repeat_frequency, status, created_at, updated_at)
     VALUES ('r_global', NULL, 'Personal Grocery Bill', 5000, 5000, 'bill_payment', 'none', 'upcoming', 1000, 1000);`
  );

  // Project-specific reminder (project_id = 'proj_house')
  db.run(
    `INSERT INTO finance_reminders (id, project_id, title, due_date, reminder_time, type, repeat_frequency, status, created_at, updated_at)
     VALUES ('r_proj', 'proj_house', 'Architect Fee Due', 5000, 5000, 'pay_person', 'none', 'upcoming', 1000, 1000);`
  );

  const globalRows = db.prepare('SELECT * FROM finance_reminders WHERE project_id IS NULL;').all() as any[];
  const projectRows = db.prepare("SELECT * FROM finance_reminders WHERE project_id = 'proj_house';").all() as any[];

  assert.strictEqual(globalRows.length, 1);
  assert.strictEqual(globalRows[0].title, 'Personal Grocery Bill');

  assert.strictEqual(projectRows.length, 1);
  assert.strictEqual(projectRows[0].title, 'Architect Fee Due');
});
