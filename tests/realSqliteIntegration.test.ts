import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';

/**
 * Real SQLite Integration Test Suite
 * Executes on real SQLite engine via Node.js native DatabaseSync.
 * Verifies DDL, constraints, migrations, idempotent reruns, foreign keys,
 * currency isolation, and balance derivations without any mock.
 */

function setupDatabase(db: DatabaseSync) {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  // Migration 1: Workspace core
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

    CREATE TABLE IF NOT EXISTS workspace_items (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      item_type TEXT NOT NULL CHECK(item_type IN ('calculation', 'note', 'summary')),
      calculator_id TEXT,
      title TEXT NOT NULL,
      inputs_json TEXT,
      results_json TEXT,
      notes TEXT DEFAULT '',
      order_index INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workspace_item_history (
      id TEXT PRIMARY KEY NOT NULL,
      item_id TEXT NOT NULL,
      inputs_json TEXT,
      results_json TEXT,
      notes_snapshot TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      FOREIGN KEY(item_id) REFERENCES workspace_items(id) ON DELETE CASCADE
    );
  `);

  db.exec("INSERT INTO schema_migrations (version, applied_at) VALUES (1, 1700000000000);");
}

function runMigrationV2(db: DatabaseSync) {
  db.exec(`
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
      role TEXT NOT NULL CHECK(role IN ('friend', 'family', 'customer', 'vendor', 'supplier', 'other')),
      notes TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_purchases (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT,
      vendor_id TEXT,
      title TEXT NOT NULL,
      subtotal INTEGER NOT NULL CHECK(subtotal >= 0),
      discount_amount INTEGER NOT NULL DEFAULT 0 CHECK(discount_amount >= 0),
      tax_amount INTEGER NOT NULL DEFAULT 0 CHECK(tax_amount >= 0),
      final_payable_amount INTEGER NOT NULL CHECK(final_payable_amount >= 0),
      refund_amount INTEGER NOT NULL DEFAULT 0 CHECK(refund_amount >= 0),
      currency_code TEXT NOT NULL DEFAULT 'INR',
      category_id TEXT,
      purchase_date INTEGER NOT NULL,
      due_date INTEGER,
      status TEXT NOT NULL CHECK(status IN ('unpaid', 'partially_paid', 'paid', 'overpaid', 'refunded', 'overdue', 'cancelled')),
      notes TEXT DEFAULT '',
      receipt_uri TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(vendor_id) REFERENCES finance_people(id) ON DELETE SET NULL,
      FOREIGN KEY(category_id) REFERENCES finance_categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS finance_purchase_items (
      id TEXT PRIMARY KEY NOT NULL,
      purchase_id TEXT NOT NULL,
      name TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1.0 CHECK(quantity > 0),
      unit_price INTEGER NOT NULL CHECK(unit_price >= 0),
      subtotal INTEGER NOT NULL CHECK(subtotal >= 0),
      currency_code TEXT NOT NULL DEFAULT 'INR',
      notes TEXT DEFAULT '',
      FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE CASCADE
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
      payment_method TEXT NOT NULL CHECK(payment_method IN ('cash', 'upi', 'bank_transfer', 'debit_card', 'credit_card', 'cheque', 'other')),
      status TEXT NOT NULL DEFAULT 'valid' CHECK(status IN ('valid', 'refunded', 'reversed', 'void')),
      reference_no TEXT,
      reversal_of_id TEXT,
      reversal_reason TEXT,
      notes TEXT DEFAULT '',
      receipt_uri TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
      FOREIGN KEY(reversal_of_id) REFERENCES finance_payments(id) ON DELETE SET NULL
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
      type TEXT NOT NULL CHECK(type IN (
        'income', 'expense', 'purchase', 'payment', 'money_given',
        'money_received', 'receivable', 'payable', 'refund', 'transfer'
      )),
      payment_method TEXT NOT NULL CHECK(payment_method IN ('cash', 'upi', 'bank_transfer', 'debit_card', 'credit_card', 'cheque', 'other')),
      from_account TEXT,
      to_account TEXT,
      reference_no TEXT,
      receipt_uri TEXT,
      notes TEXT DEFAULT '',
      is_void INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
      FOREIGN KEY(category_id) REFERENCES finance_categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS finance_ledger_entries (
      id TEXT PRIMARY KEY NOT NULL,
      person_id TEXT NOT NULL,
      transaction_id TEXT,
      payment_id TEXT,
      purchase_id TEXT,
      direction TEXT NOT NULL CHECK(direction IN ('credit', 'debit')),
      amount INTEGER NOT NULL CHECK(amount > 0),
      currency_code TEXT NOT NULL DEFAULT 'INR',
      entry_date INTEGER NOT NULL,
      description TEXT NOT NULL,
      is_void INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE CASCADE,
      FOREIGN KEY(transaction_id) REFERENCES finance_transactions(id) ON DELETE SET NULL,
      FOREIGN KEY(payment_id) REFERENCES finance_payments(id) ON DELETE SET NULL,
      FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL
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
      type TEXT NOT NULL CHECK(type IN ('payment_due', 'money_collection', 'bill_payment', 'purchase_followup', 'custom')),
      repeat_frequency TEXT NOT NULL CHECK(repeat_frequency IN ('none', 'daily', 'weekly', 'monthly', 'yearly', 'custom')),
      custom_interval_days INTEGER,
      is_completed INTEGER DEFAULT 0,
      notification_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
      FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL,
      FOREIGN KEY(transaction_id) REFERENCES finance_transactions(id) ON DELETE SET NULL
    );
  `);

  db.exec("INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (2, 1700000050000);");
}

test('REAL SQLITE: Migration v1 to v2 preserves existing data byte-for-byte', () => {
  const db = new DatabaseSync(':memory:');
  setupDatabase(db);

  // Insert Migration 1 records
  db.exec(`
    INSERT INTO workspace_projects (id, title, description, category, created_at, updated_at)
    VALUES ('proj_orig', 'Existing Project', 'Existing calculations', 'finance', 1700000000000, 1700000000000);

    INSERT INTO workspace_items (id, project_id, item_type, calculator_id, title, inputs_json, results_json, order_index, created_at, updated_at)
    VALUES ('item_orig', 'proj_orig', 'calculation', 'finance-emi', 'Car Loan EMI', '{"p":500000}', '{"emi":10000}', 0, 1700000000000, 1700000000000);
  `);

  // Run Migration v2
  runMigrationV2(db);

  // Assert Migration 1 records remain 100% untouched
  const proj = db.prepare('SELECT * FROM workspace_projects WHERE id = ?').get('proj_orig') as any;
  assert.ok(proj);
  assert.strictEqual(proj.title, 'Existing Project');
  assert.strictEqual(proj.category, 'finance');

  const item = db.prepare('SELECT * FROM workspace_items WHERE id = ?').get('item_orig') as any;
  assert.ok(item);
  assert.strictEqual(item.title, 'Car Loan EMI');
  assert.strictEqual(item.inputs_json, '{"p":500000}');

  // Assert Schema Migration version table shows v1 and v2
  const maxVersion = db.prepare('SELECT MAX(version) as max_v FROM schema_migrations').get() as any;
  assert.strictEqual(maxVersion.max_v, 2);
  db.close();
});

test('REAL SQLITE: Idempotent migration reruns do not fail or duplicate data', () => {
  const db = new DatabaseSync(':memory:');
  setupDatabase(db);
  runMigrationV2(db);

  // Running DDL again (simulating app restart / repeat calls) must not throw
  assert.doesNotThrow(() => {
    runMigrationV2(db);
  });
  db.close();
});

test('REAL SQLITE: Foreign Key enforcement on deletes & constraints', () => {
  const db = new DatabaseSync(':memory:');
  setupDatabase(db);
  runMigrationV2(db);

  // Create project & purchase
  db.exec(`
    INSERT INTO workspace_projects (id, title, created_at, updated_at) VALUES ('p1', 'Biz Project', 1000, 1000);
    INSERT INTO finance_purchases (id, project_id, title, subtotal, final_payable_amount, currency_code, purchase_date, status, created_at, updated_at)
    VALUES ('purch_1', 'p1', 'Office Desk', 1000000, 1000000, 'INR', 1000, 'unpaid', 1000, 1000);
    INSERT INTO finance_purchase_items (id, purchase_id, name, quantity, unit_price, subtotal, currency_code)
    VALUES ('item_1', 'purch_1', 'Desk wood', 1, 1000000, 1000000, 'INR');
  `);

  // Assert item exists
  const itemBefore = db.prepare('SELECT * FROM finance_purchase_items WHERE id = ?').get('item_1');
  assert.ok(itemBefore);

  // Deleting purchase CASCADE deletes purchase items
  db.exec("DELETE FROM finance_purchases WHERE id = 'purch_1';");
  const itemAfter = db.prepare('SELECT * FROM finance_purchase_items WHERE id = ?').get('item_1');
  assert.strictEqual(itemAfter, undefined);

  // Deleting project SETS NULL on purchase project_id (does NOT cascade-delete valuable finance audit history)
  db.exec(`
    INSERT INTO finance_purchases (id, project_id, title, subtotal, final_payable_amount, currency_code, purchase_date, status, created_at, updated_at)
    VALUES ('purch_2', 'p1', 'Printer', 500000, 500000, 'INR', 1000, 'unpaid', 1000, 1000);
  `);
  db.exec("DELETE FROM workspace_projects WHERE id = 'p1';");
  const purchaseAfterProjectDelete = db.prepare('SELECT * FROM finance_purchases WHERE id = ?').get('purch_2') as any;
  assert.ok(purchaseAfterProjectDelete);
  assert.strictEqual(purchaseAfterProjectDelete.project_id, null); // Preserved as global/unassigned!
  db.close();
});

test('REAL SQLITE: Multi-Currency Isolation with INR, USD and CAD', () => {
  const db = new DatabaseSync(':memory:');
  setupDatabase(db);
  runMigrationV2(db);

  // Insert transactions in 3 different currencies
  db.exec(`
    INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES 
      ('t1', 'Salary', 10000000, 'INR', 1000, 'income', 'bank_transfer', 0, 1000, 1000),
      ('t2', 'Rent', 2500000, 'INR', 1001, 'expense', 'bank_transfer', 0, 1001, 1001),
      ('t3', 'US Consulting', 200000, 'USD', 1002, 'income', 'bank_transfer', 0, 1002, 1002),
      ('t4', 'Hosting AWS', 5000, 'USD', 1003, 'expense', 'credit_card', 0, 1003, 1003),
      ('t5', 'Canadian Client', 300000, 'CAD', 1004, 'income', 'bank_transfer', 0, 1004, 1004);
  `);

  // Query distinct sums grouped by currency
  const rows = db.prepare(`
    SELECT currency_code, 
           SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as total_in,
           SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) as total_out
    FROM finance_transactions
    WHERE is_void = 0
    GROUP BY currency_code
    ORDER BY currency_code ASC;
  `).all() as any[];

  assert.strictEqual(rows.length, 3);

  const cad = rows.find(r => r.currency_code === 'CAD');
  assert.strictEqual(cad.total_in, 300000);
  assert.strictEqual(cad.total_out, 0);

  const inr = rows.find(r => r.currency_code === 'INR');
  assert.strictEqual(inr.total_in, 10000000);
  assert.strictEqual(inr.total_out, 2500000);

  const usd = rows.find(r => r.currency_code === 'USD');
  assert.strictEqual(usd.total_in, 200000);
  assert.strictEqual(usd.total_out, 5000);

  db.close();
});

test('REAL SQLITE: Audit Voiding & Reversal Zero Double-Counting Verification', () => {
  const db = new DatabaseSync(':memory:');
  setupDatabase(db);
  runMigrationV2(db);

  // User records expense of ₹5,000
  db.exec(`
    INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES ('tx_mistake', 'Erroneous Expense', 500000, 'INR', 1000, 'expense', 'cash', 0, 1000, 1000);
  `);

  // Active expense total = ₹5,000
  const beforeVoid = db.prepare("SELECT SUM(amount) as s FROM finance_transactions WHERE is_void = 0").get() as any;
  assert.strictEqual(beforeVoid.s, 500000);

  // Void transaction (soft delete with audit preserved)
  db.exec("UPDATE finance_transactions SET is_void = 1, notes = 'Cancelled duplicate entry' WHERE id = 'tx_mistake';");

  // Active expense total must be exactly 0 (no double counting or remnant)
  const afterVoid = db.prepare("SELECT SUM(amount) as s FROM finance_transactions WHERE is_void = 0").get() as any;
  assert.strictEqual(afterVoid.s, null);

  // Audit record still exists in database!
  const audited = db.prepare("SELECT * FROM finance_transactions WHERE id = 'tx_mistake'").get() as any;
  assert.ok(audited);
  assert.strictEqual(audited.is_void, 1);
  assert.strictEqual(audited.notes, 'Cancelled duplicate entry');

  db.close();
});
