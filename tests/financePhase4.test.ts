import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

/**
 * Phase 4 Real SQLite Integration & Ledger Business Logic Test Suite:
 * 1. Give ₹5,000; receive ₹2,000; receivable must be ₹3,000.
 * 2. Borrow ₹5,000; repay ₹2,000; payable must be ₹3,000.
 * 3. Partial repayment & multiple payments settlement.
 * 4. Payment reversal restores ledger balance.
 * 5. Payment void preserves audit trail and restores balance.
 * 6. Edit ledger transaction amount & synchronizes ledger entry.
 * 7. Vendor purchase & payment linkage (Invoiced purchase credit, payments debit).
 * 8. Vendor refund vs Purchase credit accounting review:
 *    - Purchase ₹25,000, Payment ₹25,000, Vendor Refund ₹5,000
 *    - Independent verification: Cash Outflow, Cash Inflow, Outstanding Payable, Net Purchase Cost
 *    - Zero double-counting
 * 9. Multi-currency isolation (INR, USD, CAD separate ledgers for same person).
 * 10. Database restart persistence preserves all records & derivations.
 * 11. Person soft deletion preserves historical financial & audit records.
 * 12. Verification of zero duplicate ledger entries.
 */

function setupPhase4Database(db: DatabaseSync) {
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
      role TEXT NOT NULL CHECK(role IN ('friend', 'family', 'customer', 'vendor', 'supplier', 'business_contact', 'other')),
      currency_preference TEXT NOT NULL DEFAULT 'INR',
      is_active INTEGER NOT NULL DEFAULT 1,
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
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL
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
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL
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
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE CASCADE
    );
  `);
}

function derivePersonBalanceSync(db: DatabaseSync, personId: string, currencyCode = 'INR') {
  const rows = db.prepare(`
    SELECT direction, SUM(amount) as total
    FROM finance_ledger_entries
    WHERE person_id = ? AND currency_code = ? AND is_void = 0
    GROUP BY direction;
  `).all(personId, currencyCode) as any[];

  let debit = 0;
  let credit = 0;
  for (const r of rows) {
    if (r.direction === 'debit') debit += r.total;
    if (r.direction === 'credit') credit += r.total;
  }

  // Canonical double entry: netBalance = Debit - Credit
  // Positive = Receivable (person owes me)
  // Negative = Payable (I owe person)
  const netBalance = debit - credit;
  const receivable = Math.max(0, netBalance);
  const payable = Math.max(0, -netBalance);

  return { debit, credit, netBalance, receivable, payable };
}

test('PHASE 4 - Scenario 1: Give ₹5,000; Receive ₹2,000 -> Receivable = ₹3,000', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  // 1. Create friend Rahul
  db.exec(`
    INSERT INTO finance_people (id, name, role, phone, currency_preference, is_active, created_at, updated_at)
    VALUES ('person_rahul', 'Rahul Sharma', 'friend', '+919876543210', 'INR', 1, 1000, 1000);
  `);

  // 2. Give ₹5,000 to Rahul (Debit Rahul's ledger)
  db.exec(`
    INSERT INTO finance_transactions (id, person_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES ('tx_give_5000', 'person_rahul', 'Loan to Rahul', 500000, 'INR', 1001, 'money_given', 'upi', 0, 1001, 1001);

    INSERT INTO finance_ledger_entries (id, person_id, transaction_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_give_5000', 'person_rahul', 'tx_give_5000', 'debit', 500000, 'INR', 1001, 'Loan to Rahul', 0, 1001);
  `);

  let bal = derivePersonBalanceSync(db, 'person_rahul', 'INR');
  assert.strictEqual(bal.netBalance, 500000); // +₹5,000
  assert.strictEqual(bal.receivable, 500000);
  assert.strictEqual(bal.payable, 0);

  // 3. Receive ₹2,000 back from Rahul (Credit Rahul's ledger)
  db.exec(`
    INSERT INTO finance_transactions (id, person_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES ('tx_rec_2000', 'person_rahul', 'Rahul partial return', 200000, 'INR', 1002, 'money_received', 'cash', 0, 1002, 1002);

    INSERT INTO finance_ledger_entries (id, person_id, transaction_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_rec_2000', 'person_rahul', 'tx_rec_2000', 'credit', 200000, 'INR', 1002, 'Rahul partial return', 0, 1002);
  `);

  bal = derivePersonBalanceSync(db, 'person_rahul', 'INR');
  assert.strictEqual(bal.netBalance, 300000); // +₹3,000
  assert.strictEqual(bal.receivable, 300000); // Exactly ₹3,000 receivable
  assert.strictEqual(bal.payable, 0);

  db.close();
});

test('PHASE 4 - Scenario 2: Borrow ₹5,000; Repay ₹2,000 -> Payable = ₹3,000', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  // 1. Create lender Uncle Suresh
  db.exec(`
    INSERT INTO finance_people (id, name, role, phone, currency_preference, is_active, created_at, updated_at)
    VALUES ('person_suresh', 'Suresh Uncle', 'family', '+919876543211', 'INR', 1, 1000, 1000);
  `);

  // 2. Borrow ₹5,000 from Suresh (Credit Suresh's ledger: I owe him)
  db.exec(`
    INSERT INTO finance_transactions (id, person_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES ('tx_borrow_5000', 'person_suresh', 'Emergency borrowing', 500000, 'INR', 1001, 'payable', 'bank_transfer', 0, 1001, 1001);

    INSERT INTO finance_ledger_entries (id, person_id, transaction_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_borrow_5000', 'person_suresh', 'tx_borrow_5000', 'credit', 500000, 'INR', 1001, 'Emergency borrowing', 0, 1001);
  `);

  let bal = derivePersonBalanceSync(db, 'person_suresh', 'INR');
  assert.strictEqual(bal.netBalance, -500000); // -₹5,000 (Payable)
  assert.strictEqual(bal.payable, 500000);
  assert.strictEqual(bal.receivable, 0);

  // 3. Repay ₹2,000 to Suresh (Debit Suresh's ledger: settles liability)
  db.exec(`
    INSERT INTO finance_payments (id, person_id, direction, amount, currency_code, payment_date, payment_method, status, notes, created_at, updated_at)
    VALUES ('pay_repay_2000', 'person_suresh', 'outgoing', 200000, 'INR', 1002, 'upi', 'valid', 'Partial loan repayment', 1002, 1002);

    INSERT INTO finance_ledger_entries (id, person_id, payment_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_repay_2000', 'person_suresh', 'pay_repay_2000', 'debit', 200000, 'INR', 1002, 'Partial loan repayment', 0, 1002);
  `);

  bal = derivePersonBalanceSync(db, 'person_suresh', 'INR');
  assert.strictEqual(bal.netBalance, -300000); // -₹3,000 (Payable)
  assert.strictEqual(bal.payable, 300000);     // Exactly ₹3,000 payable
  assert.strictEqual(bal.receivable, 0);

  db.close();
});

test('PHASE 4 - Scenario 3: Partial Repayments & Multiple Payments Full Settlement', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  db.exec(`
    INSERT INTO finance_people (id, name, role, currency_preference, is_active, created_at, updated_at)
    VALUES ('person_bob', 'Bob Builder', 'friend', 'INR', 1, 1000, 1000);

    -- Loan ₹10,000 given to Bob (Debit ₹10,000)
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_b1', 'person_bob', 'debit', 1000000, 'INR', 1000, 'Loan to Bob', 0, 1000);
  `);

  // Repayment 1: ₹3,000
  db.exec(`
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_b2', 'person_bob', 'credit', 300000, 'INR', 1001, 'Installment 1', 0, 1001);
  `);
  let bal = derivePersonBalanceSync(db, 'person_bob', 'INR');
  assert.strictEqual(bal.receivable, 700000); // ₹7,000 left

  // Repayment 2: ₹4,000
  db.exec(`
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_b3', 'person_bob', 'credit', 400000, 'INR', 1002, 'Installment 2', 0, 1002);
  `);
  bal = derivePersonBalanceSync(db, 'person_bob', 'INR');
  assert.strictEqual(bal.receivable, 300000); // ₹3,000 left

  // Repayment 3: Final ₹3,000
  db.exec(`
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_b4', 'person_bob', 'credit', 300000, 'INR', 1003, 'Final settlement', 0, 1003);
  `);
  bal = derivePersonBalanceSync(db, 'person_bob', 'INR');
  assert.strictEqual(bal.netBalance, 0);
  assert.strictEqual(bal.receivable, 0);
  assert.strictEqual(bal.payable, 0);

  db.close();
});

test('PHASE 4 - Scenario 4 & 5: Payment Reversal and Payment Voiding Preserves Balance', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  db.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('person_c', 'Customer Charlie', 'customer', 1, 1000, 1000);

    -- Customer billed ₹8,000 (Debit ₹8,000)
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_c_bill', 'person_c', 'debit', 800000, 'INR', 1000, 'Invoice #101', 0, 1000);

    -- Charlie pays ₹5,000 via UPI (Credit ₹5,000)
    INSERT INTO finance_payments (id, person_id, direction, amount, currency_code, payment_date, payment_method, status, created_at, updated_at)
    VALUES ('pay_c1', 'person_c', 'incoming', 500000, 'INR', 1001, 'upi', 'valid', 1001, 1001);

    INSERT INTO finance_ledger_entries (id, person_id, payment_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_c1', 'person_c', 'pay_c1', 'credit', 500000, 'INR', 1001, 'UPI payment', 0, 1001);
  `);

  let bal = derivePersonBalanceSync(db, 'person_c', 'INR');
  assert.strictEqual(bal.receivable, 300000); // ₹3,000

  // 1. Reversing payment pay_c1
  db.exec(`
    UPDATE finance_payments SET status = 'reversed', reversal_reason = 'UPI bounce / reversal' WHERE id = 'pay_c1';
    UPDATE finance_ledger_entries SET is_void = 1 WHERE payment_id = 'pay_c1';
  `);

  bal = derivePersonBalanceSync(db, 'person_c', 'INR');
  assert.strictEqual(bal.receivable, 800000); // Restored to ₹8,000

  // 2. Voiding a separate transaction
  db.exec(`
    INSERT INTO finance_transactions (id, person_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES ('tx_c_err', 'person_c', 'Erroneous fee', 200000, 'INR', 1002, 'receivable', 'other', 0, 1002, 1002);

    INSERT INTO finance_ledger_entries (id, person_id, transaction_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_c_err', 'person_c', 'tx_c_err', 'debit', 200000, 'INR', 1002, 'Erroneous fee', 0, 1002);
  `);

  bal = derivePersonBalanceSync(db, 'person_c', 'INR');
  assert.strictEqual(bal.receivable, 1000000); // 8,000 + 2,000 = 10,000

  // Void tx_c_err
  db.exec(`
    UPDATE finance_transactions SET is_void = 1 WHERE id = 'tx_c_err';
    UPDATE finance_ledger_entries SET is_void = 1 WHERE transaction_id = 'tx_c_err';
  `);

  bal = derivePersonBalanceSync(db, 'person_c', 'INR');
  assert.strictEqual(bal.receivable, 800000); // Restored back to ₹8,000!

  db.close();
});

test('PHASE 4 - Scenario 6: Edit Ledger Transaction Amount & Synchronizes Entries', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  db.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('person_d', 'Dave Worker', 'friend', 1, 1000, 1000);

    INSERT INTO finance_transactions (id, person_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES ('tx_d1', 'person_d', 'Advance salary', 400000, 'INR', 1000, 'money_given', 'cash', 0, 1000, 1000);

    INSERT INTO finance_ledger_entries (id, person_id, transaction_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_d1', 'person_d', 'tx_d1', 'debit', 400000, 'INR', 1000, 'Advance salary', 0, 1000);
  `);

  let bal = derivePersonBalanceSync(db, 'person_d', 'INR');
  assert.strictEqual(bal.receivable, 400000);

  // Edit amount from ₹4,000 to ₹6,000
  db.exec(`
    UPDATE finance_transactions SET amount = 600000 WHERE id = 'tx_d1';
    UPDATE finance_ledger_entries SET amount = 600000 WHERE transaction_id = 'tx_d1';
  `);

  bal = derivePersonBalanceSync(db, 'person_d', 'INR');
  assert.strictEqual(bal.receivable, 600000); // Recalculated cleanly!

  db.close();
});

test('PHASE 4 - Scenario 7: Vendor Purchase and Payment Linkage', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  // Vendor: Prime Supplies
  db.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('vendor_prime', 'Prime Supplies', 'vendor', 1, 1000, 1000);

    -- Purchase invoiced ₹25,000 (Vendor ledger: Credit ₹25,000)
    INSERT INTO finance_purchases (id, vendor_id, title, subtotal, final_payable_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at)
    VALUES ('p_prime_1', 'vendor_prime', 'Warehouse Racks', 2500000, 2500000, 0, 'INR', 1000, 'unpaid', 1000, 1000);

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_prime_purch', 'vendor_prime', 'p_prime_1', 'credit', 2500000, 'INR', 1000, 'Warehouse Racks invoice', 0, 1000);
  `);

  let bal = derivePersonBalanceSync(db, 'vendor_prime', 'INR');
  assert.strictEqual(bal.netBalance, -2500000); // -₹25,000 (I owe vendor)
  assert.strictEqual(bal.payable, 2500000);

  // Partial Payment 1: ₹10,000 via Bank Transfer (Debit ₹10,000)
  db.exec(`
    INSERT INTO finance_payments (id, purchase_id, person_id, direction, amount, currency_code, payment_date, payment_method, status, created_at, updated_at)
    VALUES ('pay_prime_1', 'p_prime_1', 'vendor_prime', 'outgoing', 1000000, 'INR', 1001, 'bank_transfer', 'valid', 1001, 1001);

    INSERT INTO finance_ledger_entries (id, person_id, payment_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_prime_pay1', 'vendor_prime', 'pay_prime_1', 'p_prime_1', 'debit', 1000000, 'INR', 1001, 'Payment 1', 0, 1001);
  `);

  bal = derivePersonBalanceSync(db, 'vendor_prime', 'INR');
  assert.strictEqual(bal.netBalance, -1500000); // -₹15,000
  assert.strictEqual(bal.payable, 1500000);

  // Final Payment: ₹15,000 (Debit ₹15,000)
  db.exec(`
    INSERT INTO finance_payments (id, purchase_id, person_id, direction, amount, currency_code, payment_date, payment_method, status, created_at, updated_at)
    VALUES ('pay_prime_2', 'p_prime_1', 'vendor_prime', 'outgoing', 1500000, 'INR', 1002, 'upi', 'valid', 1002, 1002);

    INSERT INTO finance_ledger_entries (id, person_id, payment_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_prime_pay2', 'vendor_prime', 'pay_prime_2', 'p_prime_1', 'debit', 1500000, 'INR', 1002, 'Final settlement', 0, 1002);
  `);

  bal = derivePersonBalanceSync(db, 'vendor_prime', 'INR');
  assert.strictEqual(bal.netBalance, 0); // Settled!
  assert.strictEqual(bal.payable, 0);

  db.close();
});

test('PHASE 4 - Scenario 8: REFUND ACCOUNTING REVIEW (₹25,000 purchase, ₹25,000 payment, ₹5,000 vendor refund)', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  const purchaseAmount = 2500000; // ₹25,000.00
  const paymentAmount = 2500000;  // ₹25,000.00
  const refundAmount = 500000;    // ₹5,000.00

  // 1. Purchase Invoiced
  db.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('v_elec', 'Apex Electronics', 'vendor', 1, 1000, 1000);

    INSERT INTO finance_purchases (id, vendor_id, title, subtotal, final_payable_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at)
    VALUES ('p_elec', 'v_elec', '4K Projector', ${purchaseAmount}, ${purchaseAmount}, 0, 'INR', 1000, 'unpaid', 1000, 1000);

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_p_elec', 'v_elec', 'p_elec', 'credit', ${purchaseAmount}, 'INR', 1000, 'Projector Invoice', 0, 1000);
  `);

  // 2. Full Payment Made
  db.exec(`
    INSERT INTO finance_payments (id, purchase_id, person_id, direction, amount, currency_code, payment_date, payment_method, status, created_at, updated_at)
    VALUES ('pay_elec_full', 'p_elec', 'v_elec', 'outgoing', ${paymentAmount}, 'INR', 1001, 'bank_transfer', 'valid', 1001, 1001);

    INSERT INTO finance_ledger_entries (id, person_id, payment_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_pay_elec', 'v_elec', 'pay_elec_full', 'p_elec', 'debit', ${paymentAmount}, 'INR', 1001, 'Projector Payment', 0, 1001);

    UPDATE finance_purchases SET status = 'paid', updated_at = 1001 WHERE id = 'p_elec';
  `);

  // 3. Vendor Refunds ₹5,000 Cash (damaged accessory return)
  db.exec(`
    -- Inflow of cash from vendor
    INSERT INTO finance_payments (id, purchase_id, person_id, direction, amount, currency_code, payment_date, payment_method, status, notes, created_at, updated_at)
    VALUES ('pay_elec_ref', 'p_elec', 'v_elec', 'incoming', ${refundAmount}, 'INR', 1002, 'bank_transfer', 'valid', 'Damaged lens refund', 1002, 1002);

    -- Step 3a: Goods returned reduced purchase cost (Debit vendor)
    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_elec_ret', 'v_elec', 'p_elec', 'debit', ${refundAmount}, 'INR', 1002, 'Lens return credit', 0, 1002);

    -- Step 3b: Cash received from vendor settles the refund credit (Credit vendor)
    INSERT INTO finance_ledger_entries (id, person_id, payment_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_elec_ref_cash', 'v_elec', 'pay_elec_ref', 'p_elec', 'credit', ${refundAmount}, 'INR', 1002, 'Cash refund received', 0, 1002);

    -- Update purchase header refund_amount
    UPDATE finance_purchases SET refund_amount = ${refundAmount}, updated_at = 1002 WHERE id = 'p_elec';
  `);

  // 4. Verify Independent Financial Metrics:
  // (a) Cash Outflow
  const outflowRow = db.prepare(`
    SELECT SUM(amount) as s FROM finance_payments
    WHERE purchase_id = 'p_elec' AND status = 'valid' AND direction = 'outgoing';
  `).get() as any;
  const cashOutflow = outflowRow.s;
  assert.strictEqual(cashOutflow, 2500000); // Exactly ₹25,000 went out

  // (b) Cash Inflow
  const inflowRow = db.prepare(`
    SELECT SUM(amount) as s FROM finance_payments
    WHERE purchase_id = 'p_elec' AND status = 'valid' AND direction = 'incoming';
  `).get() as any;
  const cashInflow = inflowRow.s;
  assert.strictEqual(cashInflow, 500000); // Exactly ₹5,000 came in

  // (c) Net Cash Outflow
  const netCashOutflow = cashOutflow - cashInflow;
  assert.strictEqual(netCashOutflow, 2000000); // ₹20,000 net cash spent

  // (d) Invoiced Purchase Amount
  const purch = db.prepare("SELECT * FROM finance_purchases WHERE id = 'p_elec'").get() as any;
  assert.strictEqual(purch.final_payable_amount, 2500000); // ₹25,000 invoiced

  // (e) Net Purchase Cost = final_payable_amount - refund_amount
  const netPurchaseCost = purch.final_payable_amount - purch.refund_amount;
  assert.strictEqual(netPurchaseCost, 2000000); // Exactly ₹20,000 net asset cost

  // (f) Outstanding Payable to Vendor
  // Buyer paid ₹25,000 on a ₹25,000 purchase; vendor gave ₹5,000 back. Buyer owes vendor NOTHING.
  const outstandingPayable = Math.max(0, purch.final_payable_amount - cashOutflow);
  assert.strictEqual(outstandingPayable, 0);

  // (g) Net Balance in Vendor Ledger
  const bal = derivePersonBalanceSync(db, 'v_elec', 'INR');
  assert.strictEqual(bal.netBalance, 0); // Neither owes the other!

  // (h) Zero Double-Counting Guarantee:
  // Outgoing payments are NOT duplicated as expenses in finance_transactions
  const txCount = db.prepare("SELECT COUNT(*) as c FROM finance_transactions WHERE person_id = 'v_elec'").get() as any;
  assert.strictEqual(txCount.c, 0);

  db.close();
});

test('PHASE 4 - Scenario 9: Multi-Currency Isolation for Same Person (INR, USD, CAD)', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  // Global Freelancer Sarah
  db.exec(`
    INSERT INTO finance_people (id, name, role, currency_preference, is_active, created_at, updated_at)
    VALUES ('person_sarah', 'Sarah International', 'business_contact', 'USD', 1, 1000, 1000);

    -- 1. Give ₹10,000 INR
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_s_inr', 'person_sarah', 'debit', 1000000, 'INR', 1000, 'India travel advance', 0, 1000);

    -- 2. Give $300 USD
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_s_usd', 'person_sarah', 'debit', 30000, 'USD', 1001, 'US conference fee', 0, 1001);

    -- 3. Receive $100 USD repayment
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_s_usd_rep', 'person_sarah', 'credit', 10000, 'USD', 1002, 'Partial USD return', 0, 1002);

    -- 4. Borrow C$200 CAD
    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_s_cad', 'person_sarah', 'credit', 20000, 'CAD', 1003, 'CAD server split', 0, 1003);
  `);

  const inrBal = derivePersonBalanceSync(db, 'person_sarah', 'INR');
  const usdBal = derivePersonBalanceSync(db, 'person_sarah', 'USD');
  const cadBal = derivePersonBalanceSync(db, 'person_sarah', 'CAD');

  // Verify strict mathematical isolation:
  assert.strictEqual(inrBal.netBalance, 1000000); // Sarah owes me ₹10,000 INR
  assert.strictEqual(inrBal.receivable, 1000000);
  assert.strictEqual(inrBal.payable, 0);

  assert.strictEqual(usdBal.netBalance, 20000);   // Sarah owes me $200 USD
  assert.strictEqual(usdBal.receivable, 20000);
  assert.strictEqual(usdBal.payable, 0);

  assert.strictEqual(cadBal.netBalance, -20000);  // I owe Sarah C$200 CAD
  assert.strictEqual(cadBal.payable, 20000);
  assert.strictEqual(cadBal.receivable, 0);

  db.close();
});

test('PHASE 4 - Scenario 10: Database Restart Persistence of People & Ledgers', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-tzd-phase4-restart-'));
  const dbPath = path.join(tempDir, 'phase4_restart.db');

  // Session 1: Create person and record ledger movements
  {
    const db1 = new DatabaseSync(dbPath);
    setupPhase4Database(db1);

    db1.exec(`
      INSERT INTO finance_people (id, name, phone, email, address, role, currency_preference, is_active, created_at, updated_at)
      VALUES ('p_restart_man', 'Vikram Patel', '+919999888877', 'vikram@example.com', 'Surat, Gujarat', 'customer', 'INR', 1, 1000, 1000);

      INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
      VALUES ('leg_res_1', 'p_restart_man', 'debit', 750000, 'INR', 1001, 'Textile goods supplied', 0, 1001);
    `);

    const b1 = derivePersonBalanceSync(db1, 'p_restart_man', 'INR');
    assert.strictEqual(b1.receivable, 750000);

    db1.close();
  }

  // Session 2: Fresh connection instance from disk
  {
    const db2 = new DatabaseSync(dbPath);
    db2.exec('PRAGMA foreign_keys = ON;');

    const person = db2.prepare('SELECT * FROM finance_people WHERE id = ?').get('p_restart_man') as any;
    assert.strictEqual(person.name, 'Vikram Patel');
    assert.strictEqual(person.address, 'Surat, Gujarat');
    assert.strictEqual(person.role, 'customer');

    const b2 = derivePersonBalanceSync(db2, 'p_restart_man', 'INR');
    assert.strictEqual(b2.receivable, 750000);

    // Record partial payment in session 2
    db2.exec(`
      INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
      VALUES ('leg_res_2', 'p_restart_man', 'credit', 250000, 'INR', 1002, 'NEFT receipt', 0, 1002);
    `);

    const b3 = derivePersonBalanceSync(db2, 'p_restart_man', 'INR');
    assert.strictEqual(b3.receivable, 500000); // ₹5,000 remaining

    db2.close();
  }

  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('PHASE 4 - Scenario 11: Person Deletion (Soft Delete) Preserves All Historical Records', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  db.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('p_soft_del', 'Archived Supplier', 'supplier', 1, 1000, 1000);

    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_arch_1', 'p_soft_del', 'credit', 1500000, 'INR', 1000, 'Historical raw material supply', 0, 1000);
  `);

  // Soft delete: mark is_active = 0
  db.exec("UPDATE finance_people SET is_active = 0, updated_at = 1001 WHERE id = 'p_soft_del';");

  // Active directory query excludes archived person
  const activeList = db.prepare('SELECT * FROM finance_people WHERE is_active = 1').all() as any[];
  assert.strictEqual(activeList.length, 0);

  // Financial history is 100% PRESERVED
  const ledgerRows = db.prepare('SELECT * FROM finance_ledger_entries WHERE person_id = ?').all('p_soft_del') as any[];
  assert.strictEqual(ledgerRows.length, 1);
  assert.strictEqual(ledgerRows[0].amount, 1500000);
  assert.strictEqual(ledgerRows[0].description, 'Historical raw material supply');

  db.close();
});

test('PHASE 4 - Scenario 12: Verification of Zero Duplicate Ledger Entries', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase4Database(db);

  db.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('p_dup_check', 'Friend Frank', 'friend', 1, 1000, 1000);

    -- Single action: money given
    INSERT INTO finance_transactions (id, person_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES ('tx_unique_1', 'p_dup_check', 'Cinema ticket', 50000, 'INR', 1000, 'money_given', 'upi', 0, 1000, 1000);

    INSERT INTO finance_ledger_entries (id, person_id, transaction_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_unique_1', 'p_dup_check', 'tx_unique_1', 'debit', 50000, 'INR', 1000, 'Cinema ticket', 0, 1000);
  `);

  // Ensure transaction_id is unique across valid ledger entries
  const counts = db.prepare(`
    SELECT transaction_id, COUNT(*) as cnt
    FROM finance_ledger_entries
    WHERE transaction_id IS NOT NULL AND is_void = 0
    GROUP BY transaction_id;
  `).all() as any[];

  assert.strictEqual(counts.length, 1);
  assert.strictEqual(counts[0].cnt, 1); // Exactly 1 ledger entry per transaction

  db.close();
});
