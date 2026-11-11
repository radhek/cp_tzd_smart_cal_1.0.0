import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  FinanceReportResult,
  FinancialDashboardData,
  FinancialAnalyticsData,
  FinancePerson,
  FinancePurchase,
  FinancePayment,
  FinanceLedgerEntry,
} from '../src/types/finance';
import { getDateRangeTimestamps } from '../src/utils/dateFilterUtils';
import { formatCurrency, formatCurrencyAmountOnly } from '../src/utils/currencyUtils';
import { FinanceExportService } from '../src/services/finance/financeExportService';

// Polyfill db.run on DatabaseSync for node:sqlite test convenience
(DatabaseSync.prototype as any).run = function (sql: string, ...params: any[]) {
  return this.prepare(sql).run(...params);
};

/**
 * Sets up full Real SQLite database schema matching migrations 1 to 4.
 */
function setupPhase6Database(db: DatabaseSync) {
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
      icon TEXT DEFAULT 'tag',
      color TEXT DEFAULT '#3B82F6',
      type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'both')),
      is_default INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_people (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'other',
      phone TEXT,
      email TEXT,
      address TEXT,
      notes TEXT DEFAULT '',
      currency_preference TEXT NOT NULL DEFAULT 'INR',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_purchases (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT,
      vendor_id TEXT,
      category_id TEXT,
      title TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      discount_amount INTEGER NOT NULL DEFAULT 0,
      tax_amount INTEGER NOT NULL DEFAULT 0,
      final_payable_amount INTEGER NOT NULL,
      refund_amount INTEGER NOT NULL DEFAULT 0,
      purchase_date INTEGER NOT NULL,
      due_date INTEGER,
      currency_code TEXT NOT NULL DEFAULT 'INR',
      payment_method TEXT,
      status TEXT NOT NULL DEFAULT 'unpaid',
      notes TEXT DEFAULT '',
      receipt_uri TEXT,
      is_void INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(vendor_id) REFERENCES finance_people(id) ON DELETE SET NULL,
      FOREIGN KEY(category_id) REFERENCES finance_categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS finance_payments (
      id TEXT PRIMARY KEY NOT NULL,
      purchase_id TEXT,
      person_id TEXT,
      direction TEXT NOT NULL CHECK(direction IN ('outgoing', 'incoming')),
      amount INTEGER NOT NULL,
      currency_code TEXT NOT NULL DEFAULT 'INR',
      payment_date INTEGER NOT NULL,
      payment_method TEXT NOT NULL,
      reference_no TEXT,
      receipt_uri TEXT,
      status TEXT NOT NULL DEFAULT 'valid',
      notes TEXT DEFAULT '',
      reversal_reason TEXT,
      refund_reason TEXT,
      is_void INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS finance_transactions (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT,
      person_id TEXT,
      category_id TEXT,
      purchase_id TEXT,
      payment_id TEXT,
      title TEXT NOT NULL,
      amount INTEGER NOT NULL,
      currency_code TEXT NOT NULL DEFAULT 'INR',
      transaction_date INTEGER NOT NULL,
      type TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      reference_no TEXT,
      receipt_uri TEXT,
      notes TEXT DEFAULT '',
      is_void INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
      FOREIGN KEY(category_id) REFERENCES finance_categories(id) ON DELETE SET NULL,
      FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL,
      FOREIGN KEY(payment_id) REFERENCES finance_payments(id) ON DELETE SET NULL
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

    CREATE TABLE IF NOT EXISTS finance_reminders (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT,
      person_id TEXT,
      purchase_id TEXT,
      transaction_id TEXT,
      recurring_rule_id TEXT,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      amount INTEGER,
      currency_code TEXT NOT NULL DEFAULT 'INR',
      due_date INTEGER NOT NULL,
      reminder_time INTEGER NOT NULL,
      type TEXT NOT NULL,
      repeat_frequency TEXT NOT NULL DEFAULT 'none',
      custom_interval_days INTEGER,
      status TEXT NOT NULL DEFAULT 'upcoming',
      is_completed INTEGER NOT NULL DEFAULT 0,
      completed_at INTEGER,
      snoozed_until INTEGER,
      is_notification_enabled INTEGER NOT NULL DEFAULT 1,
      notification_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
      FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
      FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL
    );
  `);

  db.exec('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (4, 1000);');
}

/**
 * Pure SQLite query helper calculating Financial Dashboard Data synchronously for test assertion.
 */
function deriveSyncDashboard(
  db: DatabaseSync,
  projectId: string | null | undefined,
  currencyCode = 'INR',
  startDate = 0,
  endDate = Infinity,
  referenceTime = Date.now()
): FinancialDashboardData {
  const projectClause =
    projectId === null || projectId === undefined ? 'project_id IS NULL' : 'project_id = ?';
  const projectParams = projectId === null || projectId === undefined ? [] : [projectId];

  // 1. Income
  const inRow = db
    .prepare(
      `SELECT SUM(amount) as t FROM finance_transactions
       WHERE ${projectClause} AND currency_code = ? AND type = 'income' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?;`
    )
    .get(...projectParams, currencyCode, startDate, endDate) as any;
  const totalIncome = inRow?.t ?? 0;

  // 2. Direct Expense
  const expRow = db
    .prepare(
      `SELECT SUM(amount) as t FROM finance_transactions
       WHERE ${projectClause} AND currency_code = ? AND type = 'expense' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?;`
    )
    .get(...projectParams, currencyCode, startDate, endDate) as any;
  const totalDirectExpenses = expRow?.t ?? 0;

  // 3. Purchase Value
  const purRow = db
    .prepare(
      `SELECT SUM(final_payable_amount) as t FROM finance_purchases
       WHERE ${projectClause} AND currency_code = ? AND is_void = 0
         AND purchase_date >= ? AND purchase_date <= ?;`
    )
    .get(...projectParams, currencyCode, startDate, endDate) as any;
  const totalPurchaseValue = purRow?.t ?? 0;

  // 4. Purchase Payments
  const purPayRow = db
    .prepare(
      `SELECT SUM(p.amount) as t FROM finance_payments p
       INNER JOIN finance_purchases pur ON p.purchase_id = pur.id
       WHERE ${projectClause.replace('project_id', 'pur.project_id')}
         AND p.currency_code = ? AND p.direction = 'outgoing' AND p.status = 'valid' AND p.is_void = 0
         AND p.payment_date >= ? AND p.payment_date <= ?;`
    )
    .get(...projectParams, currencyCode, startDate, endDate) as any;
  const totalPurchasePayments = purPayRow?.t ?? 0;

  // 5. Money Given
  const giveRow = db
    .prepare(
      `SELECT SUM(amount) as t FROM finance_transactions
       WHERE ${projectClause} AND currency_code = ? AND type = 'money_given' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?;`
    )
    .get(...projectParams, currencyCode, startDate, endDate) as any;
  const totalMoneyGiven = giveRow?.t ?? 0;

  // 6. Money Received
  const recRow = db
    .prepare(
      `SELECT SUM(amount) as t FROM finance_transactions
       WHERE ${projectClause} AND currency_code = ? AND type = 'money_received' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?;`
    )
    .get(...projectParams, currencyCode, startDate, endDate) as any;
  const totalMoneyReceived = recRow?.t ?? 0;

  // 7. Vendor refunds received (Cash inflow)
  const vendRefRow = db
    .prepare(
      `SELECT SUM(p.amount) as t FROM finance_payments p
       INNER JOIN finance_purchases pur ON p.purchase_id = pur.id
       WHERE ${projectClause.replace('project_id', 'pur.project_id')}
         AND p.currency_code = ? AND p.direction = 'incoming' AND p.status = 'valid' AND p.is_void = 0
         AND p.payment_date >= ? AND p.payment_date <= ?;`
    )
    .get(...projectParams, currencyCode, startDate, endDate) as any;
  const totalVendorRefunds = vendRefRow?.t ?? 0;

  // 8. Loan repayments made (Cash outflow)
  const loanRepayRow = db
    .prepare(
      `SELECT SUM(p.amount) as t FROM finance_payments p
       WHERE p.purchase_id IS NULL AND p.direction = 'outgoing' AND p.status = 'valid' AND p.is_void = 0
         AND p.currency_code = ? AND p.payment_date >= ? AND p.payment_date <= ?;`
    )
    .get(currencyCode, startDate, endDate) as any;
  const totalLoanRepayments = loanRepayRow?.t ?? 0;

  // 9. People Ledger Receivables & Payables
  const ledgerRows = db
    .prepare(
      `SELECT person_id, direction, SUM(amount) as t
       FROM finance_ledger_entries
       WHERE currency_code = ? AND is_void = 0
       GROUP BY person_id, direction;`
    )
    .all(currencyCode) as any[];

  const personBalances: Record<string, number> = {};
  for (const r of ledgerRows) {
    if (!personBalances[r.person_id]) personBalances[r.person_id] = 0;
    if (r.direction === 'debit') personBalances[r.person_id] += r.t;
    else personBalances[r.person_id] -= r.t;
  }

  let totalReceivables = 0;
  let peoplePayables = 0;
  for (const bal of Object.values(personBalances)) {
    if (bal > 0) totalReceivables += bal;
    else if (bal < 0) peoplePayables += Math.abs(bal);
  }

  // 10. Outstanding purchases
  const allPurchases = db
    .prepare(
      `SELECT id, final_payable_amount, refund_amount FROM finance_purchases
       WHERE ${projectClause} AND currency_code = ? AND is_void = 0;`
    )
    .all(...projectParams, currencyCode) as any[];

  let outstandingPurchases = 0;
  for (const pur of allPurchases) {
    const payRow = db
      .prepare(
        `SELECT SUM(amount) as paid FROM finance_payments
         WHERE purchase_id = ? AND direction = 'outgoing' AND status = 'valid' AND is_void = 0;`
      )
      .get(pur.id) as any;
    const paid = payRow?.paid ?? 0;
    outstandingPurchases += Math.max(0, pur.final_payable_amount - paid - (pur.refund_amount || 0));
  }

  const totalPayables = peoplePayables + outstandingPurchases;
  const netCashFlow =
    totalIncome + totalMoneyReceived + totalVendorRefunds -
    (totalDirectExpenses + totalPurchasePayments + totalMoneyGiven + totalLoanRepayments);

  // Reminders
  const reminders = db
    .prepare(
      `SELECT type, amount, due_date, snoozed_until FROM finance_reminders
       WHERE ${projectClause} AND currency_code = ? AND is_completed = 0 AND status != 'cancelled';`
    )
    .all(...projectParams, currencyCode) as any[];

  let upcomingPayments = 0;
  let overduePayments = 0;
  let upcomingReceivables = 0;
  let overdueReceivables = 0;

  for (const rem of reminders) {
    const effectiveDue = rem.snoozed_until && rem.snoozed_until > referenceTime ? rem.snoozed_until : rem.due_date;
    const isPast = effectiveDue < referenceTime;
    const amt = rem.amount || 0;

    const isPayable =
      rem.type === 'pay_person' ||
      rem.type === 'purchase_payment' ||
      rem.type === 'loan_repayment' ||
      rem.type === 'bill_payment' ||
      rem.type === 'expense_reminder';
    const isReceivable = rem.type === 'collect_money' || rem.type === 'income_reminder';

    if (isPayable) {
      if (isPast) overduePayments += amt;
      else upcomingPayments += amt;
    } else if (isReceivable) {
      if (isPast) overdueReceivables += amt;
      else upcomingReceivables += amt;
    }
  }

  return {
    currencyCode,
    totalIncome,
    totalDirectExpenses,
    totalPurchaseValue,
    totalPurchasePayments,
    totalMoneyGiven,
    totalMoneyReceived,
    totalReceivables,
    totalPayables,
    outstandingPurchases,
    netCashFlow,
    upcomingPayments,
    overduePayments,
    upcomingReceivables,
    overdueReceivables,
  };
}

// =========================================================================
// TEST SUITES: PHASE 6 FINANCIAL DASHBOARD, REPORTS & EXPORT
// =========================================================================

test('PHASE 6 - Scenario 1: Income and Expense Aggregation (Zero Drift)', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Insert Income ₹50,000 (5,000,000 paise) and ₹25,000 (2,500,000 paise)
  db.run(
    `INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_in1', 'Salary', 5000000, 'INR', 1000, 'income', 'bank_transfer', 0, 1000, 1000),
            ('tx_in2', 'Consulting', 2500000, 'INR', 1001, 'income', 'upi', 0, 1001, 1001),
            ('tx_in_void', 'Voided Income', 1000000, 'INR', 1002, 'income', 'cash', 1, 1002, 1002);`
  );

  // Insert Direct Expense ₹15,000 (1,500,000 paise)
  db.run(
    `INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_exp1', 'Groceries', 1500000, 'INR', 1003, 'expense', 'upi', 0, 1003, 1003),
            ('tx_exp_void', 'Voided Expense', 500000, 'INR', 1004, 'expense', 'cash', 1, 1004, 1004);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  assert.strictEqual(data.totalIncome, 7500000); // Exactly ₹75,000.00
  assert.strictEqual(data.totalDirectExpenses, 1500000); // Exactly ₹15,000.00
  assert.strictEqual(data.netCashFlow, 6000000); // ₹75,000 - ₹15,000 = ₹60,000.00
});

test('PHASE 6 - Scenario 2: Purchase Value vs Purchase Payment Separation', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Invoiced purchase ₹30,000 (3,000,000 paise)
  db.run(
    `INSERT INTO finance_purchases (id, title, subtotal, final_payable_amount, purchase_date, currency_code, status, is_void, created_at, updated_at)
     VALUES ('pur_1', 'Office Laptop', 3000000, 3000000, 1000, 'INR', 'partially_paid', 0, 1000, 1000);`
  );

  // Paid ₹10,000 cash towards purchase
  db.run(
    `INSERT INTO finance_payments (id, purchase_id, direction, amount, currency_code, payment_date, payment_method, status, is_void, created_at, updated_at)
     VALUES ('pay_1', 'pur_1', 'outgoing', 1000000, 'INR', 1005, 'bank_transfer', 'valid', 0, 1005, 1005);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  assert.strictEqual(data.totalPurchaseValue, 3000000); // Invoiced value ₹30,000
  assert.strictEqual(data.totalPurchasePayments, 1000000); // Cash paid ₹10,000
  assert.strictEqual(data.outstandingPurchases, 2000000); // Pending payable ₹20,000
  // Purchase value is NOT counted as cash outflow, only valid payment ₹10,000 is outflow!
  assert.strictEqual(data.netCashFlow, -1000000);
});

test('PHASE 6 - Scenario 3: Partial and Full Payment Aggregation', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Purchase ₹50,000
  db.run(
    `INSERT INTO finance_purchases (id, title, subtotal, final_payable_amount, purchase_date, currency_code, status, is_void, created_at, updated_at)
     VALUES ('pur_full', 'Raw Materials', 5000000, 5000000, 1000, 'INR', 'paid', 0, 1000, 1000);`
  );

  // Tranche 1: ₹20,000, Tranche 2: ₹30,000
  db.run(
    `INSERT INTO finance_payments (id, purchase_id, direction, amount, currency_code, payment_date, payment_method, status, is_void, created_at, updated_at)
     VALUES ('pay_t1', 'pur_full', 'outgoing', 2000000, 'INR', 1001, 'upi', 'valid', 0, 1001, 1001),
            ('pay_t2', 'pur_full', 'outgoing', 3000000, 'INR', 1002, 'bank_transfer', 'valid', 0, 1002, 1002);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  assert.strictEqual(data.totalPurchasePayments, 5000000);
  assert.strictEqual(data.outstandingPurchases, 0); // Fully settled
  assert.strictEqual(data.totalPayables, 0);
});

test('PHASE 6 - Scenario 4: Receivable and Payable Calculation from People Ledger', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Person A owes us ₹12,000 (Receivable)
  db.run(
    `INSERT INTO finance_people (id, name, role, currency_preference, is_active, created_at, updated_at)
     VALUES ('p_a', 'Alice', 'friend', 'INR', 1, 1000, 1000),
            ('p_b', 'Bob', 'vendor', 'INR', 1, 1000, 1000);`
  );

  // Alice: Debit ₹15,000, Credit ₹3,000 -> Net +₹12,000
  db.run(
    `INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
     VALUES ('l_a1', 'p_a', 'debit', 1500000, 'INR', 1000, 'Lent to Alice', 0, 1000),
            ('l_a2', 'p_a', 'credit', 300000, 'INR', 1001, 'Alice partial repayment', 0, 1001);`
  );

  // Bob: Debit ₹2,000, Credit ₹10,000 -> Net -₹8,000 (We owe Bob ₹8,000)
  db.run(
    `INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
     VALUES ('l_b1', 'p_b', 'credit', 1000000, 'INR', 1000, 'Supplies from Bob', 0, 1000),
            ('l_b2', 'p_b', 'debit', 200000, 'INR', 1001, 'Partial payment to Bob', 0, 1001);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  assert.strictEqual(data.totalReceivables, 1200000); // ₹12,000 receivable
  assert.strictEqual(data.totalPayables, 800000); // ₹8,000 payable
});

test('PHASE 6 - Scenario 5: Vendor Refund Accounting (Cash Inflow & Net Cost Adjustment)', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Purchase ₹25,000, paid ₹25,000, vendor refund received ₹5,000
  db.run(
    `INSERT INTO finance_purchases (id, title, subtotal, final_payable_amount, refund_amount, purchase_date, currency_code, status, is_void, created_at, updated_at)
     VALUES ('pur_ref', 'AC Unit', 2500000, 2500000, 500000, 1000, 'INR', 'paid', 0, 1000, 1000);`
  );

  db.run(
    `INSERT INTO finance_payments (id, purchase_id, direction, amount, currency_code, payment_date, payment_method, status, is_void, created_at, updated_at)
     VALUES ('pay_out', 'pur_ref', 'outgoing', 2500000, 'INR', 1001, 'bank_transfer', 'valid', 0, 1001, 1001),
            ('pay_ref_in', 'pur_ref', 'incoming', 500000, 'INR', 1002, 'bank_transfer', 'valid', 0, 1002, 1002);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  assert.strictEqual(data.totalPurchasePayments, 2500000); // Outflow = ₹25,000
  assert.strictEqual(data.outstandingPurchases, 0); // Settled
  // Net cash flow = Inflow (₹5,000 refund) - Outflow (₹25,000 payment) = -₹20,000
  assert.strictEqual(data.netCashFlow, -2000000);
});

test('PHASE 6 - Scenario 6: Purchase Credit Adjustment Accounting', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Invoiced ₹40,000, with ₹10,000 credit refund adjustment recorded
  db.run(
    `INSERT INTO finance_purchases (id, title, subtotal, final_payable_amount, refund_amount, purchase_date, currency_code, status, is_void, created_at, updated_at)
     VALUES ('pur_cred', 'Bulk Furniture', 4000000, 4000000, 1000000, 1000, 'INR', 'partially_paid', 0, 1000, 1000);`
  );

  // Payment of ₹20,000
  db.run(
    `INSERT INTO finance_payments (id, purchase_id, direction, amount, currency_code, payment_date, payment_method, status, is_void, created_at, updated_at)
     VALUES ('pay_cred_1', 'pur_cred', 'outgoing', 2000000, 'INR', 1001, 'bank_transfer', 'valid', 0, 1001, 1001);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  // Outstanding = 40,000 - 20,000 paid - 10,000 credit = ₹10,000
  assert.strictEqual(data.outstandingPurchases, 1000000);
});

test('PHASE 6 - Scenario 7: Money Given and Subsequent Repayment Without Double-Counting', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Give ₹10,000 to Rahul; receive ₹4,000 repayment
  db.run(
    `INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_g1', 'Loan to Rahul', 1000000, 'INR', 1000, 'money_given', 'upi', 0, 1000, 1000),
            ('tx_r1', 'Rahul repayment', 400000, 'INR', 1001, 'money_received', 'cash', 0, 1001, 1001);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  assert.strictEqual(data.totalMoneyGiven, 1000000);
  assert.strictEqual(data.totalMoneyReceived, 400000);
  // Money given and received are NOT direct operating income or operating expenses
  assert.strictEqual(data.totalIncome, 0);
  assert.strictEqual(data.totalDirectExpenses, 0);
  // Net cash flow: Inflow (4000) - Outflow (10000) = -₹6,000
  assert.strictEqual(data.netCashFlow, -600000);
});

test('PHASE 6 - Scenario 8: Borrowing and Loan Repayment Without Double-Counting', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Borrow ₹20,000 (money_received) and repay ₹8,000 (outgoing payment)
  db.run(
    `INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_b1', 'Borrowed from Uncle', 2000000, 'INR', 1000, 'money_received', 'bank_transfer', 0, 1000, 1000);`
  );

  db.run(
    `INSERT INTO finance_payments (id, purchase_id, direction, amount, currency_code, payment_date, payment_method, status, is_void, created_at, updated_at)
     VALUES ('pay_repay1', NULL, 'outgoing', 800000, 'INR', 1001, 'bank_transfer', 'valid', 0, 1001, 1001);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  // Borrowing and repayments do not distort operational revenues or direct operational expenses
  assert.strictEqual(data.totalIncome, 0);
  assert.strictEqual(data.totalDirectExpenses, 0);
  // Net cash flow = Inflow (20000) - Outflow (8000) = +₹12,000
  assert.strictEqual(data.netCashFlow, 1200000);
});

test('PHASE 6 - Scenario 9: Transfers Excluded from Operational Income and Expenses', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // Internal bank transfer ₹100,000
  db.run(
    `INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_tr1', 'Transfer to Savings', 10000000, 'INR', 1000, 'transfer', 'bank_transfer', 0, 1000, 1000);`
  );

  const data = deriveSyncDashboard(db, null, 'INR');
  assert.strictEqual(data.totalIncome, 0);
  assert.strictEqual(data.totalDirectExpenses, 0);
  assert.strictEqual(data.netCashFlow, 0); // Transfer creates 0 net cash flow change
});

test('PHASE 6 - Scenario 10: Multi-Currency Isolation (INR, USD, CAD Never Combined)', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  // INR Income ₹50,000, USD Income $1,000, CAD Income $800
  db.run(
    `INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_inr', 'INR Salary', 5000000, 'INR', 1000, 'income', 'bank_transfer', 0, 1000, 1000),
            ('tx_usd', 'USD Client', 100000, 'USD', 1000, 'income', 'bank_transfer', 0, 1000, 1000),
            ('tx_cad', 'CAD Client', 80000, 'CAD', 1000, 'income', 'bank_transfer', 0, 1000, 1000);`
  );

  const inrData = deriveSyncDashboard(db, null, 'INR');
  const usdData = deriveSyncDashboard(db, null, 'USD');
  const cadData = deriveSyncDashboard(db, null, 'CAD');

  assert.strictEqual(inrData.totalIncome, 5000000);
  assert.strictEqual(usdData.totalIncome, 100000);
  assert.strictEqual(cadData.totalIncome, 80000);

  // Zero contamination between currency metrics
  assert.strictEqual(inrData.currencyCode, 'INR');
  assert.strictEqual(usdData.currencyCode, 'USD');
  assert.strictEqual(cadData.currencyCode, 'CAD');
});

test('PHASE 6 - Scenario 11: Project-Specific Report Isolation', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  db.run(
    `INSERT INTO workspace_projects (id, title, created_at, updated_at)
     VALUES ('proj_alpha', 'Project Alpha', 1000, 1000),
            ('proj_beta', 'Project Beta', 1000, 1000);`
  );

  db.run(
    `INSERT INTO finance_transactions (id, project_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('t_a', 'proj_alpha', 'Alpha Income', 1000000, 'INR', 1000, 'income', 'upi', 0, 1000, 1000),
            ('t_b', 'proj_beta', 'Beta Income', 2000000, 'INR', 1000, 'income', 'upi', 0, 1000, 1000);`
  );

  const alphaData = deriveSyncDashboard(db, 'proj_alpha', 'INR');
  const betaData = deriveSyncDashboard(db, 'proj_beta', 'INR');

  assert.strictEqual(alphaData.totalIncome, 1000000);
  assert.strictEqual(betaData.totalIncome, 2000000);
});

test('PHASE 6 - Scenario 12: Global Personal Finance Report Isolation (projectId IS NULL)', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  db.run(
    `INSERT INTO workspace_projects (id, title, created_at, updated_at)
     VALUES ('proj_123', 'Project 123', 1000, 1000);`
  );

  // Global personal expense (project_id IS NULL)
  db.run(
    `INSERT INTO finance_transactions (id, project_id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('t_global', NULL, 'Personal Grocery', 450000, 'INR', 1000, 'expense', 'upi', 0, 1000, 1000),
            ('t_proj', 'proj_123', 'Office Chair', 800000, 'INR', 1000, 'expense', 'upi', 0, 1000, 1000);`
  );

  const globalData = deriveSyncDashboard(db, null, 'INR');
  assert.strictEqual(globalData.totalDirectExpenses, 450000); // Only global personal expense
});

test('PHASE 6 - Scenario 13: Date-Range Filter Accuracy', () => {
  const db = new DatabaseSync(':memory:');
  setupPhase6Database(db);

  const t1 = 1700000000000;
  const t2 = 1700500000000;
  const t3 = 1701000000000;

  db.run(
    `INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_d1', 'Nov 1 Income', 1000000, 'INR', ?, 'income', 'upi', 0, 1000, 1000),
            ('tx_d2', 'Nov 6 Income', 2000000, 'INR', ?, 'income', 'upi', 0, 1000, 1000),
            ('tx_d3', 'Nov 12 Income', 3000000, 'INR', ?, 'income', 'upi', 0, 1000, 1000);`,
    t1,
    t2,
    t3
  );

  // Filter only [t1, t2]
  const windowData = deriveSyncDashboard(db, null, 'INR', t1, t2);
  assert.strictEqual(windowData.totalIncome, 3000000); // t1 + t2 only (t3 excluded)
});

test('PHASE 6 - Scenario 14: CSV Exported Totals Match Dashboard Figures', () => {
  const dashboard: FinancialDashboardData = {
    currencyCode: 'INR',
    totalIncome: 5000000,
    totalDirectExpenses: 1500000,
    totalPurchaseValue: 3000000,
    totalPurchasePayments: 2000000,
    totalMoneyGiven: 1000000,
    totalMoneyReceived: 500000,
    totalReceivables: 500000,
    totalPayables: 1000000,
    outstandingPurchases: 1000000,
    netCashFlow: 2000000,
    upcomingPayments: 500000,
    overduePayments: 250000,
    upcomingReceivables: 300000,
    overdueReceivables: 100000,
  };

  const csv = FinanceExportService.generateDashboardSummaryCsv(dashboard, 'This Month');
  assert.ok(csv.includes(formatCurrencyAmountOnly(5000000)));
  assert.ok(csv.includes(formatCurrencyAmountOnly(1500000)));
  assert.ok(csv.includes(formatCurrencyAmountOnly(3000000)));
  assert.ok(csv.includes(formatCurrencyAmountOnly(2000000)));
  assert.ok(csv.includes('"CURRENCY","INR"'));
});

test('PHASE 6 - Scenario 15: HTML Report Generates Valid Markup & Exact Figures', () => {
  const report: FinanceReportResult = {
    reportType: 'income',
    title: 'Income Report',
    currencyCode: 'INR',
    startDate: 1000,
    endDate: 2000,
    generatedAt: 2500,
    rows: [
      {
        transaction_date: 1500,
        title: 'Freelance Project',
        category_name: 'Consulting',
        payment_method: 'upi',
        amount: 2500000,
        is_void: 0,
      },
    ],
    summary: { totalIncome: 2500000, count: 1 },
  };

  const html = FinanceExportService.generateReportHtml(report, 'Client X Project');
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(html.includes('Income Report'));
  assert.ok(html.includes('Client X Project'));
  assert.ok(html.includes('Freelance Project'));
  assert.ok(html.includes('₹25,000.00'));
  assert.ok(html.includes('TOTAL INCOME'));
});

test('PHASE 6 - Scenario 16: Empty Report Generates Safe Output Without Crashing', () => {
  const emptyReport: FinanceReportResult = {
    reportType: 'expense',
    title: 'Direct Expenses Report',
    currencyCode: 'INR',
    generatedAt: 1000,
    rows: [],
    summary: { totalExpense: 0, count: 0 },
  };

  const csv = FinanceExportService.generateReportCsv(emptyReport);
  assert.ok(csv.includes('No records found'));

  const html = FinanceExportService.generateReportHtml(emptyReport, 'General');
  assert.ok(html.includes('No records found'));
});

test('PHASE 6 - Scenario 17: Database Restart Simulation Preserves All Records & Derivations', () => {
  const tmpDbPath = path.join(os.tmpdir(), `phase6_restart_test_${Date.now()}.db`);
  if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);

  // 1. Initial run on persistent SQLite file
  let db = new DatabaseSync(tmpDbPath);
  setupPhase6Database(db);

  db.run(
    `INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
     VALUES ('tx_pers', 'Persistent Income', 4000000, 'INR', 1000, 'income', 'bank_transfer', 0, 1000, 1000);`
  );
  db.close();

  // 2. Simulate app restart
  db = new DatabaseSync(tmpDbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  const data = deriveSyncDashboard(db, null, 'INR');

  assert.strictEqual(data.totalIncome, 4000000);
  db.close();

  if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
});
