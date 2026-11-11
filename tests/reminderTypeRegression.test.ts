import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { runMigrations, setDatabaseInstance, closeDatabase } from '../src/services/workspace/database';
import { FinanceRepository } from '../src/services/finance/financeRepository';
import { REMINDER_TYPES } from '../src/types/finance';
import {
  normalizeReminderType,
  isValidReminderType,
  VALID_DB_REMINDER_TYPES,
} from '../src/services/finance/financeMappers';
import enTranslations from '../src/i18n/locales/en/translation.json';
import hiTranslations from '../src/i18n/locales/hi/translation.json';
import guTranslations from '../src/i18n/locales/gu/translation.json';

/**
 * Creates an Expo SQLite-compatible async adapter over Node.js native DatabaseSync.
 * Enables end-to-end repository operations on real SQLite engine.
 */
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
    closeSync: () => {
      syncDb.close();
    },
  };
}

async function setupFreshTestDatabase(): Promise<{ syncDb: DatabaseSync; adapter: any }> {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  syncDb.exec('PRAGMA journal_mode = WAL;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);
  return { syncDb, adapter };
}

// =========================================================================
// REGRESSION TESTS 1-5: Create All 5 Canonical Database Reminder Types
// =========================================================================

test('REGRESSION TEST 1: Create payment_due reminder on real SQLite', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  const reminder = await FinanceRepository.createReminder({
    title: 'Supplier Invoice Payment',
    description: 'Due payment for raw materials',
    amount: 500000,
    currencyCode: 'INR',
    dueDate: now + 86400000,
    reminderTime: now + 86400000,
    type: 'payment_due',
    repeatFrequency: 'none',
  });

  assert.ok(reminder.id);
  assert.equal(reminder.type, 'payment_due');

  // Verify direct SQLite row has canonical enum
  const row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(reminder.id) as any;
  assert.ok(row);
  assert.equal(row.type, 'payment_due');
  assert.equal(row.amount, 500000);

  await closeDatabase();
});

test('REGRESSION TEST 2: Create money_collection reminder on real SQLite', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  const reminder = await FinanceRepository.createReminder({
    title: 'Collect Rent from Tenant',
    description: 'Shop rental collection',
    amount: 2500000,
    currencyCode: 'INR',
    dueDate: now + 86400000 * 2,
    reminderTime: now + 86400000 * 2,
    type: 'money_collection',
    repeatFrequency: 'none',
  });

  assert.ok(reminder.id);
  assert.equal(reminder.type, 'money_collection');

  const row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(reminder.id) as any;
  assert.ok(row);
  assert.equal(row.type, 'money_collection');

  await closeDatabase();
});

test('REGRESSION TEST 3: Create bill_payment reminder on real SQLite', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  const reminder = await FinanceRepository.createReminder({
    title: 'Electricity Bill Payment',
    description: 'Office power bill',
    amount: 145000,
    currencyCode: 'INR',
    dueDate: now + 86400000 * 3,
    reminderTime: now + 86400000 * 3,
    type: 'bill_payment',
    repeatFrequency: 'monthly',
  });

  assert.ok(reminder.id);
  assert.equal(reminder.type, 'bill_payment');

  const row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(reminder.id) as any;
  assert.ok(row);
  assert.equal(row.type, 'bill_payment');

  await closeDatabase();
});

test('REGRESSION TEST 4: Create purchase_followup reminder on real SQLite', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  const reminder = await FinanceRepository.createReminder({
    title: 'Hardware Order Delivery Followup',
    description: 'Check cement delivery status',
    amount: 800000,
    currencyCode: 'INR',
    dueDate: now + 86400000,
    reminderTime: now + 86400000,
    type: 'purchase_followup',
    repeatFrequency: 'none',
  });

  assert.ok(reminder.id);
  assert.equal(reminder.type, 'purchase_followup');

  const row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(reminder.id) as any;
  assert.ok(row);
  assert.equal(row.type, 'purchase_followup');

  await closeDatabase();
});

test('REGRESSION TEST 5: Create custom reminder on real SQLite', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  const reminder = await FinanceRepository.createReminder({
    title: 'Annual GST Return Filing',
    description: 'Verify GSTR-9 with CA',
    amount: null,
    currencyCode: 'INR',
    dueDate: now + 86400000 * 7,
    reminderTime: now + 86400000 * 7,
    type: 'custom',
    repeatFrequency: 'yearly',
  });

  assert.ok(reminder.id);
  assert.equal(reminder.type, 'custom');

  const row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(reminder.id) as any;
  assert.ok(row);
  assert.equal(row.type, 'custom');

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 6: Test Every Visible Reminder Type Option in the UI
// =========================================================================

test('REGRESSION TEST 6: Every visible UI reminder option maps to a valid SQLite DB enum without CHECK violation', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  // Verify all 8 options visible in AddEditReminderModal
  assert.equal(REMINDER_TYPES.length, 8);

  for (const option of REMINDER_TYPES) {
    const reminder = await FinanceRepository.createReminder({
      title: `Reminder for ${option.id}`,
      description: `Testing UI type ${option.id}`,
      amount: 100000,
      currencyCode: 'INR',
      dueDate: now + 86400000,
      reminderTime: now + 86400000,
      type: option.id,
      repeatFrequency: 'none',
    });

    assert.ok(reminder.id, `Failed to create reminder for option ${option.id}`);

    // Verify row persisted into SQLite with the exact mapped canonical enum
    const row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(reminder.id) as any;
    assert.ok(row, `Row not found in SQLite for option ${option.id}`);
    assert.equal(row.type, option.dbType, `Expected SQLite type ${option.dbType} for UI option ${option.id}`);
    assert.ok(
      VALID_DB_REMINDER_TYPES.includes(row.type),
      `Row type "${row.type}" must be one of the 5 valid database enums`
    );
  }

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 7: Gujarati, Hindi, and English Display Labels
// =========================================================================

test('REGRESSION TEST 7: Display labels in EN, HI, GU are kept in UI while database stores canonical enums', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  // 1. Verify translation keys exist across EN, HI, GU
  const enTypes = (enTranslations as any).finance.reminders.types;
  const hiTypes = (hiTranslations as any).finance.reminders.types;
  const guTypes = (guTranslations as any).finance.reminders.types;

  for (const type of VALID_DB_REMINDER_TYPES) {
    assert.ok(enTypes[type], `EN translation missing for ${type}`);
    assert.ok(hiTypes[type], `HI translation missing for ${type}`);
    assert.ok(guTypes[type], `GU translation missing for ${type}`);
  }

  // 2. Ensure passing translated display labels to repository produces a validation error
  const invalidLabels = [
    'બિલ ચુકવણી',
    'પૈસા લેવાના છે',
    'પૈસા ચૂકવવાના છે',
    'ખરીદી ચુકવણી',
    'કસ્ટમ રિમાઇન્ડર',
    'बिल भुगतान',
    'पैसे लेने हैं',
    'पैसे देने हैं',
    'खरीद भुगतान',
    'कस्टम रिमाइंडर',
    'Bill Payment',
    'Collect Money',
    'Pay Person',
    'Custom Reminder',
  ];

  for (const label of invalidLabels) {
    await assert.rejects(
      async () => {
        await FinanceRepository.createReminder({
          title: `Testing localized label "${label}"`,
          dueDate: now + 86400000,
          type: label as any,
        });
      },
      (err: any) => {
        assert.ok(err instanceof Error);
        assert.ok(
          err.message.includes('Invalid reminder type'),
          `Expected "Invalid reminder type" error for label "${label}", got: ${err.message}`
        );
        return true;
      }
    );
  }

  // 3. Ensure no corrupted rows were inserted into SQLite
  const countRow = syncDb.prepare('SELECT COUNT(*) as cnt FROM finance_reminders;').get() as any;
  assert.equal(countRow.cnt, 0);

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 8: Linked Person and Linked Purchase
// =========================================================================

test('REGRESSION TEST 8: Linked person and linked purchase associations on real SQLite', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  // Create person
  const person = await FinanceRepository.createPerson({
    name: 'Suresh Patel',
    role: 'customer',
    phone: '9876543210',
  });

  // Create purchase
  const purchase = await FinanceRepository.createPurchase({
    title: 'Timber & Hardware',
    items: [{ name: 'Teak Wood Plank', quantity: 10, unitPrice: 20000 }],
    vendorId: person.id,
    purchaseDate: now,
  });

  // Create reminder linked to both person and purchase
  const reminder = await FinanceRepository.createReminder({
    title: 'Collect Invoice from Suresh',
    personId: person.id,
    purchaseId: purchase.id,
    amount: 200000,
    dueDate: now + 86400000,
    type: 'collect_money', // UI type -> maps to money_collection
  });

  assert.equal(reminder.personId, person.id);
  assert.equal(reminder.purchaseId, purchase.id);
  assert.equal(reminder.type, 'money_collection');

  // Verify persistence in SQLite
  const row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(reminder.id) as any;
  assert.equal(row.person_id, person.id);
  assert.equal(row.purchase_id, purchase.id);
  assert.equal(row.type, 'money_collection');

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 9: Recurring Reminder Progression
// =========================================================================

test('REGRESSION TEST 9: Completing a recurring reminder generates next recurrence with canonical type', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  // Create monthly bill payment
  const reminder = await FinanceRepository.createReminder({
    title: 'Monthly Internet Broadband',
    amount: 119900,
    dueDate: now,
    reminderTime: now,
    type: 'bill_payment',
    repeatFrequency: 'monthly',
  });

  // Complete reminder
  const { reminder: completed, nextReminder } = await FinanceRepository.completeReminder(reminder.id);

  assert.equal(completed.status, 'completed');
  assert.equal(completed.isCompleted, true);
  assert.ok(nextReminder, 'Next occurrence must be created');
  assert.equal(nextReminder.type, 'bill_payment');
  assert.equal(nextReminder.status, 'upcoming');
  assert.ok(nextReminder.dueDate > now);

  // Verify in SQLite
  const nextRow = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(nextReminder.id) as any;
  assert.equal(nextRow.type, 'bill_payment');

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 10: Notification Enabled and Disabled Toggle
// =========================================================================

test('REGRESSION TEST 10: Reminder creation and update with notification toggle on and off', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  // 1. Notification disabled
  const remDisabled = await FinanceRepository.createReminder({
    title: 'Silent Reminder',
    dueDate: now + 86400000,
    type: 'custom',
    isNotificationEnabled: false,
  });
  assert.equal(remDisabled.isNotificationEnabled, false);
  let row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(remDisabled.id) as any;
  assert.equal(row.is_notification_enabled, 0);

  // 2. Notification enabled
  const remEnabled = await FinanceRepository.createReminder({
    title: 'Alert Active Reminder',
    dueDate: now + 86400000,
    type: 'bill_payment',
    isNotificationEnabled: true,
  });
  assert.equal(remEnabled.isNotificationEnabled, true);
  row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(remEnabled.id) as any;
  assert.equal(row.is_notification_enabled, 1);

  // 3. Toggle via update
  const updated = await FinanceRepository.updateReminder(remDisabled.id, {
    isNotificationEnabled: true,
  });
  assert.equal(updated?.isNotificationEnabled, true);
  row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(remDisabled.id) as any;
  assert.equal(row.is_notification_enabled, 1);

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 11: Edit an Existing Reminder
// =========================================================================

test('REGRESSION TEST 11: Edit an existing reminder updates type, title, amount, and persists', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  // Create initial reminder as custom
  const created = await FinanceRepository.createReminder({
    title: 'Initial Note',
    amount: 50000,
    dueDate: now + 86400000,
    type: 'custom',
  });

  // Edit reminder: change to pay_person UI alias (maps to payment_due)
  const updated = await FinanceRepository.updateReminder(created.id, {
    title: 'Pay Vendor Sharma',
    amount: 150000,
    type: 'pay_person',
  });

  assert.ok(updated);
  assert.equal(updated.title, 'Pay Vendor Sharma');
  assert.equal(updated.amount, 150000);
  assert.equal(updated.type, 'payment_due');

  // Verify in SQLite
  const row = syncDb.prepare('SELECT * FROM finance_reminders WHERE id = ?').get(created.id) as any;
  assert.equal(row.title, 'Pay Vendor Sharma');
  assert.equal(row.amount, 150000);
  assert.equal(row.type, 'payment_due');

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 12: Close and Reopen Database (Persistence Verification)
// =========================================================================

test('REGRESSION TEST 12: Reminders persist byte-for-byte across database close and reopen', async () => {
  const tempDbPath = path.join(os.tmpdir(), `test_reminder_persist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.db`);
  try {
    // 1. Open database connection, run migrations, and create reminders
    const syncDb1 = new DatabaseSync(tempDbPath);
    syncDb1.exec('PRAGMA foreign_keys = ON;');
    syncDb1.exec('PRAGMA journal_mode = WAL;');
    const adapter1 = createExpoSqliteAdapter(syncDb1);
    await runMigrations(adapter1 as any);
    setDatabaseInstance(adapter1 as any);

    const now = Date.now();
    const rem1 = await FinanceRepository.createReminder({
      title: 'Persistent Reminder 1',
      amount: 75000,
      dueDate: now + 100000,
      type: 'money_collection',
    });

    const rem2 = await FinanceRepository.createReminder({
      title: 'Persistent Reminder 2',
      amount: 125000,
      dueDate: now + 200000,
      type: 'purchase_followup',
    });

    // 2. Close database completely
    await closeDatabase();

    // 3. Re-open database from disk file
    const syncDb2 = new DatabaseSync(tempDbPath);
    syncDb2.exec('PRAGMA foreign_keys = ON;');
    const adapter2 = createExpoSqliteAdapter(syncDb2);
    setDatabaseInstance(adapter2 as any);

    const fetched1 = await FinanceRepository.getReminderById(rem1.id);
    const fetched2 = await FinanceRepository.getReminderById(rem2.id);

    assert.ok(fetched1);
    assert.equal(fetched1.title, 'Persistent Reminder 1');
    assert.equal(fetched1.amount, 75000);
    assert.equal(fetched1.type, 'money_collection');

    assert.ok(fetched2);
    assert.equal(fetched2.title, 'Persistent Reminder 2');
    assert.equal(fetched2.amount, 125000);
    assert.equal(fetched2.type, 'purchase_followup');

    await closeDatabase();
  } finally {
    if (fs.existsSync(tempDbPath)) {
      try {
        fs.unlinkSync(tempDbPath);
      } catch {
        // cleanup ignore
      }
    }
  }
});

// =========================================================================
// REGRESSION TEST 13: Existing v1-v5 Migration Data Remains Intact
// =========================================================================

test('REGRESSION TEST 13: Full migration sequence v0 -> v5 retains all historical schema invariants', async () => {
  const { syncDb } = await setupFreshTestDatabase();

  // Verify migrations table has 5 applied versions
  const versions = syncDb.prepare('SELECT version FROM schema_migrations ORDER BY version ASC;').all() as any[];
  assert.deepEqual(
    versions.map((v) => v.version),
    [1, 2, 3, 4, 5]
  );

  // Verify table schema for finance_reminders includes CHECK constraint
  const schemaRow = syncDb
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='finance_reminders';")
    .get() as any;
  assert.ok(schemaRow);
  assert.ok(
    schemaRow.sql.includes(
      "CHECK(type IN ('payment_due', 'money_collection', 'bill_payment', 'purchase_followup', 'custom'))"
    ),
    'Schema must contain the exact SQLite CHECK constraint'
  );

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 14: Validation Errors Before SQLite Execution
// =========================================================================

test('REGRESSION TEST 14: Invalid reminder types produce a clear validation error before SQLite insertion', async () => {
  const { syncDb } = await setupFreshTestDatabase();
  const now = Date.now();

  const invalidInputs = [
    '', // Empty string
    '   ', // Whitespace
    'groceries', // Category name
    'daily', // Recurrence frequency
    'cash', // Payment method
    'Cement Bags', // Purchase item name
    'unknown_type', // Random string
  ];

  for (const invalid of invalidInputs) {
    await assert.rejects(
      async () => {
        await FinanceRepository.createReminder({
          title: 'Should Fail Validation',
          dueDate: now + 86400000,
          type: invalid as any,
        });
      },
      (err: any) => {
        assert.ok(err instanceof Error);
        assert.ok(
          err.message.includes('Invalid reminder type'),
          `Expected "Invalid reminder type" error for "${invalid}", got: ${err.message}`
        );
        return true;
      }
    );
  }

  // Verify no corrupt rows exist in SQLite
  const rows = syncDb.prepare('SELECT COUNT(*) as cnt FROM finance_reminders;').get() as any;
  assert.equal(rows.cnt, 0);

  await closeDatabase();
});

// =========================================================================
// REGRESSION TEST 15: Exact Physical Device Reproduction Scenario
// =========================================================================

test('REGRESSION TEST 15: Exact physical-device reproduction scenario verification', async () => {
  // 1. Set up real SQLite database with the EXACT check constraint from the physical device crash
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  syncDb.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER);
    INSERT INTO schema_migrations VALUES (1, 1), (2, 2), (3, 3), (4, 4), (5, 5);

    CREATE TABLE finance_reminders (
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
      type TEXT NOT NULL CHECK(type IN (
        'payment_due',
        'money_collection',
        'bill_payment',
        'purchase_followup',
        'custom'
      )),
      repeat_frequency TEXT NOT NULL CHECK(repeat_frequency IN ('none', 'daily', 'weekly', 'monthly', 'yearly', 'custom')),
      custom_interval_days INTEGER,
      status TEXT NOT NULL DEFAULT 'upcoming',
      is_completed INTEGER DEFAULT 0,
      completed_at INTEGER,
      snoozed_until INTEGER,
      is_notification_enabled INTEGER NOT NULL DEFAULT 1,
      notification_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const adapter = createExpoSqliteAdapter(syncDb);
  setDatabaseInstance(adapter as any);
  const now = Date.now();

  // 2. Reproduce the exact physical device crash by issuing raw SQL with invalid UI type 'collect_money'
  assert.throws(
    () => {
      syncDb.exec(`
        INSERT INTO finance_reminders (
          id, title, due_date, reminder_time, type, repeat_frequency, is_notification_enabled, created_at, updated_at
        ) VALUES ('rem_crash', 'Test Crash', 1000, 1000, 'collect_money', 'none', 1, 1000, 1000);
      `);
    },
    /CHECK constraint failed/,
    'Direct insertion of unmapped "collect_money" must fail SQLite CHECK constraint'
  );

  // 3. Verify that creating a reminder through FinanceRepository with 'collect_money' succeeds without error
  const reminder = await FinanceRepository.createReminder({
    title: 'Customer Payment Collection',
    dueDate: now + 86400000,
    type: 'collect_money',
  });

  assert.ok(reminder.id);
  assert.equal(reminder.type, 'money_collection');

  // 4. Verify in SQLite that the stored value is the valid canonical enum
  const savedRow = syncDb.prepare('SELECT type FROM finance_reminders WHERE id = ?').get(reminder.id) as any;
  assert.equal(savedRow.type, 'money_collection');

  await closeDatabase();
});
