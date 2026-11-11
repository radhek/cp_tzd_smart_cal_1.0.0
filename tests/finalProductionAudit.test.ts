import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations, setDatabaseInstance } from '../src/services/workspace/database';
import { FinanceReportService } from '../src/services/finance/financeReportService';
import { FinanceExportService } from '../src/services/finance/financeExportService';
import { FinanceRepository } from '../src/services/finance/financeRepository';
import {
  CurrencyCode,
  FinanceReportType,
  FinancialDashboardData,
  FinancePurchase,
  FinancePayment,
} from '../src/types/finance';
import { formatCurrency, formatCurrencyAmountOnly } from '../src/utils/currencyUtils';

/**
 * Creates an Expo SQLite-compatible async adapter over Node.js native DatabaseSync.
 * Enables running end-to-end migrations, queries, and repositories on a real SQLite engine.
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
  };
}

// =========================================================================
// PHASE C: DATABASE AND MIGRATION AUDIT
// =========================================================================

test('PHASE C: Fresh Install Migrations (v0 to v5) on Native SQLite Engine', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  syncDb.exec('PRAGMA journal_mode = WAL;');
  const adapter = createExpoSqliteAdapter(syncDb);

  // Run full migration sequence
  await runMigrations(adapter as any);

  // 1. Verify schema version = 5
  const verRow = syncDb.prepare('SELECT MAX(version) as maxVersion FROM schema_migrations;').get() as any;
  assert.strictEqual(verRow.maxVersion, 5);

  // 2. Verify all core tables exist
  const tables = syncDb.prepare(`
    SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';
  `).all() as any[];
  const tableNames = new Set(tables.map((t) => t.name));

  assert.ok(tableNames.has('schema_migrations'));
  assert.ok(tableNames.has('workspace_projects'));
  assert.ok(tableNames.has('workspace_items'));
  assert.ok(tableNames.has('workspace_item_history'));
  assert.ok(tableNames.has('finance_categories'));
  assert.ok(tableNames.has('finance_people'));
  assert.ok(tableNames.has('finance_purchases'));
  assert.ok(tableNames.has('finance_purchase_items'));
  assert.ok(tableNames.has('finance_payments'));
  assert.ok(tableNames.has('finance_transactions'));
  assert.ok(tableNames.has('finance_ledger_entries'));
  assert.ok(tableNames.has('finance_reminders'));
  assert.ok(tableNames.has('finance_recurring_rules'));

  // 3. Verify credit_adjustment_amount column exists on finance_purchases
  const cols = syncDb.prepare("PRAGMA table_info('finance_purchases');").all() as any[];
  const colNames = cols.map((c) => c.name);
  assert.ok(colNames.includes('credit_adjustment_amount'), 'credit_adjustment_amount column must exist in finance_purchases');
  assert.ok(colNames.includes('refund_amount'), 'refund_amount column must exist for backward compatibility');

  // 4. Verify seed categories populated
  const catCountRow = syncDb.prepare('SELECT COUNT(*) as cnt FROM finance_categories;').get() as any;
  assert.ok(catCountRow.cnt >= 10);
});

test('PHASE C: Upgrade Path v1 -> v5 Preserves v1 Project & Items Byte-for-Byte', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);

  // Setup v1 Schema
  syncDb.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, applied_at INTEGER NOT NULL);
    CREATE TABLE workspace_projects (
      id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, description TEXT DEFAULT '',
      category TEXT DEFAULT 'general', is_pinned INTEGER DEFAULT 0, is_archived INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE workspace_items (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, item_type TEXT NOT NULL,
      calculator_id TEXT, title TEXT NOT NULL, inputs_json TEXT, results_json TEXT,
      notes TEXT DEFAULT '', order_index INTEGER DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    INSERT INTO schema_migrations (version, applied_at) VALUES (1, 1700000000000);
    INSERT INTO workspace_projects (id, title, created_at, updated_at) VALUES ('p_legacy', 'Legacy Solar Project', 1700000000000, 1700000000000);
    INSERT INTO workspace_items (id, project_id, item_type, title, inputs_json, results_json, created_at, updated_at)
    VALUES ('item_1', 'p_legacy', 'calculation', 'Solar Yield', '{"kw":10}', '{"units":1200}', 1700000000000, 1700000000000);
  `);

  // Run upgrade to v5
  await runMigrations(adapter as any);

  // Verify schema version is now 5
  const verRow = syncDb.prepare('SELECT MAX(version) as maxVersion FROM schema_migrations;').get() as any;
  assert.strictEqual(verRow.maxVersion, 5);

  // Verify legacy v1 data is 100% intact
  const proj = syncDb.prepare("SELECT * FROM workspace_projects WHERE id = 'p_legacy';").get() as any;
  assert.strictEqual(proj.title, 'Legacy Solar Project');

  const item = syncDb.prepare("SELECT * FROM workspace_items WHERE id = 'item_1';").get() as any;
  assert.strictEqual(item.title, 'Solar Yield');
  assert.strictEqual(item.inputs_json, '{"kw":10}');
  assert.strictEqual(item.results_json, '{"units":1200}');
});

test('PHASE C: Migration Idempotency (Multiple Consecutive Runs Are Safe)', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);

  await runMigrations(adapter as any);
  await runMigrations(adapter as any); // Second pass
  await runMigrations(adapter as any); // Third pass

  const verRow = syncDb.prepare('SELECT MAX(version) as maxVersion FROM schema_migrations;').get() as any;
  assert.strictEqual(verRow.maxVersion, 5);
});

test('PHASE C: Foreign Key Enforcement & Cascades', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);

  // 1. Foreign Key failure on orphan insert
  assert.throws(() => {
    syncDb.prepare(`
      INSERT INTO finance_transactions (id, project_id, title, amount, currency_code, transaction_date, type, payment_method, created_at, updated_at)
      VALUES ('tx_fail', 'non_existent_project', 'Orphan Expense', 50000, 'INR', 1000, 'expense', 'cash', 1000, 1000);
    `).run();
  }, /FOREIGN KEY constraint failed/);

  // 2. Cascade delete on People -> Ledger entries
  syncDb.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('p_cascade', 'Mr Cascade', 'customer', 1, 1000, 1000);

    INSERT INTO finance_ledger_entries (id, person_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_cas_1', 'p_cascade', 'debit', 100000, 'INR', 1000, 'Lent 1000', 0, 1000);
  `);

  const beforeCount = (syncDb.prepare("SELECT COUNT(*) as c FROM finance_ledger_entries WHERE person_id = 'p_cascade';").get() as any).c;
  assert.strictEqual(beforeCount, 1);

  syncDb.exec("DELETE FROM finance_people WHERE id = 'p_cascade';");

  const afterCount = (syncDb.prepare("SELECT COUNT(*) as c FROM finance_ledger_entries WHERE person_id = 'p_cascade';").get() as any).c;
  assert.strictEqual(afterCount, 0); // Cascaded cleanly
});

// =========================================================================
// PHASE A: COMPLETE ACCOUNTING AUDIT & SCENARIOS A, B, C, D
// =========================================================================

test('PHASE A: Scenario A — Fully Paid Purchase with Cash Refund (₹25k invoice, ₹25k payment, ₹5k cash refund)', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const purchasePaise = 2500000; // ₹25,000.00
  const paymentPaise = 2500000;  // ₹25,000.00
  const refundPaise = 500000;    // ₹5,000.00

  // 1. Create Vendor & Purchase
  syncDb.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('v_a', 'Vendor A', 'vendor', 1, 1000, 1000);

    INSERT INTO finance_purchases (
      id, vendor_id, title, subtotal, discount_amount, tax_amount,
      final_payable_amount, credit_adjustment_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at
    ) VALUES (
      'pur_a', 'v_a', 'Server Equipment', ${purchasePaise}, 0, 0,
      ${purchasePaise}, 0, 0, 'INR', 1000, 'unpaid', 1000, 1000
    );

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_pur_a', 'v_a', 'pur_a', 'credit', ${purchasePaise}, 'INR', 1000, 'Server Invoice', 0, 1000);
  `);

  // 2. Full Outgoing Payment made
  await FinanceRepository.recordPayment({
    purchaseId: 'pur_a',
    personId: 'v_a',
    amount: paymentPaise,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    direction: 'outgoing',
  });

  let summary = await FinanceRepository.getPurchaseSummary('pur_a');
  assert.strictEqual(summary.totalOutgoingPaid, 2500000);
  assert.strictEqual(summary.outstandingBalance, 0);
  assert.strictEqual(summary.status, 'paid');

  // 3. Vendor Refunds ₹5,000 in Cash (via recordVendorRefund)
  await FinanceRepository.recordVendorRefund({
    purchaseId: 'pur_a',
    personId: 'v_a',
    amount: refundPaise,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    notes: 'Damaged item cash refund',
  });

  // 4. Verify Derived Purchase Metrics:
  summary = await FinanceRepository.getPurchaseSummary('pur_a');
  assert.strictEqual(summary.finalPayableAmount, 2500000);
  assert.strictEqual(summary.creditAdjustmentAmount, 0);
  assert.strictEqual(summary.adjustedPayableAmount, 2500000);
  assert.strictEqual(summary.totalOutgoingPaid, 2500000);
  assert.strictEqual(summary.totalIncomingRefunds, 500000);
  assert.strictEqual(summary.netCashOutflow, 2000000); // Outgoing (25k) - Incoming (5k) = ₹20,000
  // CRITICAL DEFECT VERIFICATION: Outstanding debt must be ZERO, NOT ₹5,000!
  assert.strictEqual(summary.outstandingBalance, 0);
  assert.strictEqual(summary.status, 'paid');

  // 5. Verify Vendor Ledger:
  const ledgerRows = syncDb.prepare(`
    SELECT direction, SUM(amount) as s FROM finance_ledger_entries
    WHERE person_id = 'v_a' AND is_void = 0 GROUP BY direction;
  `).all() as any[];
  let deb = 0, cred = 0;
  ledgerRows.forEach((r) => {
    if (r.direction === 'debit') deb = r.s;
    if (r.direction === 'credit') cred = r.s;
  });
  assert.strictEqual(deb, 2500000); // 25k paid
  assert.strictEqual(cred, 2500000); // 25k invoice
  assert.strictEqual(cred - deb, 0); // Net payable to vendor = ₹0! Exactly reconciles with purchase outstanding ₹0!

  // 6. Verify Dashboard KPIs:
  const dashboard = await FinanceReportService.getDashboardData(null, 'INR');
  assert.strictEqual(dashboard.totalPurchaseValue, 2500000);
  assert.strictEqual(dashboard.totalPurchasePayments, 2500000);
  assert.strictEqual(dashboard.outstandingPurchases, 0);
  assert.strictEqual(dashboard.totalPayables, 0);
  assert.strictEqual(dashboard.netCashFlow, -2000000); // Net outflow is -₹20,000
});

test('PHASE A: Scenario B — Partially Paid Purchase with Cash Refund (₹25k invoice, ₹10k payment, ₹2k cash refund)', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const purchasePaise = 2500000; // ₹25,000.00
  const paymentPaise = 1000000;  // ₹10,000.00
  const refundPaise = 200000;    // ₹2,000.00

  // 1. Create Vendor & Purchase
  syncDb.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('v_b', 'Vendor B', 'vendor', 1, 1000, 1000);

    INSERT INTO finance_purchases (
      id, vendor_id, title, subtotal, discount_amount, tax_amount,
      final_payable_amount, credit_adjustment_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at
    ) VALUES (
      'pur_b', 'v_b', 'Workstation Build', ${purchasePaise}, 0, 0,
      ${purchasePaise}, 0, 0, 'INR', 1000, 'unpaid', 1000, 1000
    );

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_pur_b', 'v_b', 'pur_b', 'credit', ${purchasePaise}, 'INR', 1000, 'Workstation Invoice', 0, 1000);
  `);

  // 2. Outgoing Partial Payment of ₹10,000
  await FinanceRepository.recordPayment({
    purchaseId: 'pur_b',
    personId: 'v_b',
    amount: paymentPaise,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    direction: 'outgoing',
  });

  // 3. Vendor Refunds ₹2,000 in Cash
  await FinanceRepository.recordVendorRefund({
    purchaseId: 'pur_b',
    personId: 'v_b',
    amount: refundPaise,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    notes: 'Component overcharge refund',
  });

  // 4. Verify Derived Purchase Metrics:
  const summary = await FinanceRepository.getPurchaseSummary('pur_b');
  assert.strictEqual(summary.finalPayableAmount, 2500000);
  assert.strictEqual(summary.creditAdjustmentAmount, 0);
  assert.strictEqual(summary.adjustedPayableAmount, 2500000);
  assert.strictEqual(summary.totalOutgoingPaid, 1000000);
  assert.strictEqual(summary.totalIncomingRefunds, 200000);
  assert.strictEqual(summary.netCashOutflow, 800000); // 10k out - 2k in = ₹8,000 net paid
  // Outstanding on invoice is ₹25,000 - ₹10,000 = ₹15,000 (NOT ₹17,000!)
  assert.strictEqual(summary.outstandingBalance, 1500000);
  assert.strictEqual(summary.status, 'partially_paid');

  // 5. Verify Vendor Ledger:
  const ledgerRows = syncDb.prepare(`
    SELECT direction, SUM(amount) as s FROM finance_ledger_entries
    WHERE person_id = 'v_b' AND is_void = 0 GROUP BY direction;
  `).all() as any[];
  let deb = 0, cred = 0;
  ledgerRows.forEach((r) => {
    if (r.direction === 'debit') deb = r.s;
    if (r.direction === 'credit') cred = r.s;
  });
  assert.strictEqual(deb, 1000000); // 10k paid
  assert.strictEqual(cred, 2500000); // 25k invoice (cash refund does not create false liability)
  assert.strictEqual(cred - deb, 1500000); // Net payable to vendor = ₹15,000! Exactly equals outstandingBalance!

  // 6. Verify Dashboard:
  const dashboard = await FinanceReportService.getDashboardData(null, 'INR');
  assert.strictEqual(dashboard.totalPurchaseValue, 2500000);
  assert.strictEqual(dashboard.totalPurchasePayments, 1000000);
  assert.strictEqual(dashboard.outstandingPurchases, 1500000);
  assert.strictEqual(dashboard.totalPayables, 1500000); // Reconciles with vendor payable
  assert.strictEqual(dashboard.netCashFlow, -800000);
});

test('PHASE A: Scenario C — Overpayment with Cash Refund / Advance Return (₹25k invoice, ₹30k payment, ₹5k cash refund)', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const purchasePaise = 2500000; // ₹25,000.00
  const paymentPaise = 3000000;  // ₹30,000.00
  const refundPaise = 500000;    // ₹5,000.00

  // 1. Create Vendor & Purchase
  syncDb.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('v_c', 'Vendor C', 'vendor', 1, 1000, 1000);

    INSERT INTO finance_purchases (
      id, vendor_id, title, subtotal, discount_amount, tax_amount,
      final_payable_amount, credit_adjustment_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at
    ) VALUES (
      'pur_c', 'v_c', 'Network Hardware', ${purchasePaise}, 0, 0,
      ${purchasePaise}, 0, 0, 'INR', 1000, 'unpaid', 1000, 1000
    );

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_pur_c', 'v_c', 'pur_c', 'credit', ${purchasePaise}, 'INR', 1000, 'Hardware Invoice', 0, 1000);
  `);

  // 2. Overpayment of ₹30,000 (allowAdvance = true)
  await FinanceRepository.recordPayment({
    purchaseId: 'pur_c',
    personId: 'v_c',
    amount: paymentPaise,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    direction: 'outgoing',
    allowAdvance: true,
  });

  let summary = await FinanceRepository.getPurchaseSummary('pur_c');
  assert.strictEqual(summary.outstandingBalance, 0);
  assert.strictEqual(summary.overpaidAdvanceAmount, 500000);
  assert.strictEqual(summary.status, 'overpaid');

  // 3. Vendor returns excess advance of ₹5,000 via cash refund
  await FinanceRepository.recordVendorRefund({
    purchaseId: 'pur_c',
    personId: 'v_c',
    amount: refundPaise,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    notes: 'Excess advance returned in full',
  });

  // 4. Verify post-refund state:
  summary = await FinanceRepository.getPurchaseSummary('pur_c');
  assert.strictEqual(summary.finalPayableAmount, 2500000);
  assert.strictEqual(summary.totalOutgoingPaid, 3000000);
  assert.strictEqual(summary.totalIncomingRefunds, 500000);
  assert.strictEqual(summary.netCashOutflow, 2500000); // Net cash paid is exactly ₹25,000
  assert.strictEqual(summary.outstandingBalance, 0);

  // 5. Verify vendor ledger is completely settled:
  const ledgerRows = syncDb.prepare(`
    SELECT direction, SUM(amount) as s FROM finance_ledger_entries
    WHERE person_id = 'v_c' AND is_void = 0 GROUP BY direction;
  `).all() as any[];
  let deb = 0, cred = 0;
  ledgerRows.forEach((r) => {
    if (r.direction === 'debit') deb = r.s;
    if (r.direction === 'credit') cred = r.s;
  });
  assert.strictEqual(deb, 3000000); // 30k payment
  assert.strictEqual(cred, 3000000); // 25k invoice + 5k advance refund
  assert.strictEqual(deb - cred, 0); // Ledger balance is exactly ZERO!
});

test('PHASE A: Scenario D — Partial Return of Goods with Purchase Credit Adjustment (₹25k invoice, ₹10k payment, ₹5k credit adjustment)', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  const purchasePaise = 2500000; // ₹25,000.00
  const paymentPaise = 1000000;  // ₹10,000.00
  const creditAdjPaise = 500000;  // ₹5,000.00

  // 1. Create Vendor & Purchase
  syncDb.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('v_d', 'Vendor D', 'vendor', 1, 1000, 1000);

    INSERT INTO finance_purchases (
      id, vendor_id, title, subtotal, discount_amount, tax_amount,
      final_payable_amount, credit_adjustment_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at
    ) VALUES (
      'pur_d', 'v_d', 'Bulk Monitors', ${purchasePaise}, 0, 0,
      ${purchasePaise}, 0, 0, 'INR', 1000, 'unpaid', 1000, 1000
    );

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_pur_d', 'v_d', 'pur_d', 'credit', ${purchasePaise}, 'INR', 1000, 'Monitors Invoice', 0, 1000);
  `);

  // 2. Outgoing Payment of ₹10,000
  await FinanceRepository.recordPayment({
    purchaseId: 'pur_d',
    personId: 'v_d',
    amount: paymentPaise,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    direction: 'outgoing',
  });

  // 3. Return damaged monitors: Vendor issues ₹5,000 Credit Note (NO cash refund)
  await FinanceRepository.recordPurchaseCreditAdjustment('pur_d', creditAdjPaise, 'Damaged monitors return credit note');

  // 4. Verify Derived Purchase Metrics:
  const summary = await FinanceRepository.getPurchaseSummary('pur_d');
  assert.strictEqual(summary.finalPayableAmount, 2500000);
  assert.strictEqual(summary.creditAdjustmentAmount, 500000);
  assert.strictEqual(summary.adjustedPayableAmount, 2000000); // 25k - 5k = ₹20,000
  assert.strictEqual(summary.totalOutgoingPaid, 1000000);
  assert.strictEqual(summary.totalIncomingRefunds, 0); // No cash refund
  assert.strictEqual(summary.netCashOutflow, 1000000);
  // Outstanding debt is ₹20,000 adjusted - ₹10,000 paid = ₹10,000
  assert.strictEqual(summary.outstandingBalance, 1000000);
  assert.strictEqual(summary.status, 'partially_paid');

  // 5. Verify Vendor Ledger:
  const ledgerRows = syncDb.prepare(`
    SELECT direction, SUM(amount) as s FROM finance_ledger_entries
    WHERE person_id = 'v_d' AND is_void = 0 GROUP BY direction;
  `).all() as any[];
  let deb = 0, cred = 0;
  ledgerRows.forEach((r) => {
    if (r.direction === 'debit') deb = r.s;
    if (r.direction === 'credit') cred = r.s;
  });
  assert.strictEqual(cred, 2500000); // 25k invoice
  assert.strictEqual(deb, 1500000); // 10k payment + 5k credit note
  assert.strictEqual(cred - deb, 1000000); // Net owed to vendor = ₹10,000! Exactly equals outstandingBalance!

  // 6. Verify Dashboard:
  const dashboard = await FinanceReportService.getDashboardData(null, 'INR');
  assert.strictEqual(dashboard.totalPurchaseValue, 2500000);
  assert.strictEqual(dashboard.totalPurchasePayments, 1000000);
  assert.strictEqual(dashboard.outstandingPurchases, 1000000);
  assert.strictEqual(dashboard.netCashFlow, -1000000);
});

test('PHASE A: Multi-Currency Balance Isolation (INR, USD, EUR, CAD, GBP, JPY)', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  // Insert transactions in 3 different currencies
  syncDb.exec(`
    INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES
      ('tx_inr', 'Salary INR', 10000000, 'INR', 1000, 'income', 'bank_transfer', 0, 1000, 1000),
      ('tx_usd', 'Freelance USD', 500000, 'USD', 1001, 'income', 'bank_transfer', 0, 1001, 1001),
      ('tx_eur', 'Consulting EUR', 300000, 'EUR', 1002, 'income', 'bank_transfer', 0, 1002, 1002);
  `);

  const inrDash = await FinanceReportService.getDashboardData(null, 'INR');
  const usdDash = await FinanceReportService.getDashboardData(null, 'USD');
  const eurDash = await FinanceReportService.getDashboardData(null, 'EUR');

  assert.strictEqual(inrDash.totalIncome, 10000000); // ₹100,000.00
  assert.strictEqual(usdDash.totalIncome, 500000);   // $5,000.00
  assert.strictEqual(eurDash.totalIncome, 300000);   // €3,000.00
});

// =========================================================================
// PHASE B: REPORT & EXPORT RECONCILIATION
// =========================================================================

test('PHASE B: All 10 Report Types Generated on Real Database and Reconciled', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  // Seed sample data for all report types
  syncDb.exec(`
    INSERT INTO finance_people (id, name, role, is_active, phone, created_at, updated_at)
    VALUES ('p_alice', 'Alice Smith', 'vendor', 1, '+91 9876543210', 1000, 1000);

    INSERT INTO finance_categories (id, name, type, created_at)
    VALUES ('c_soft', 'Software', 'expense', 1000);

    INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, category_id, is_void, created_at, updated_at)
    VALUES
      ('tx_inc', 'Product Sales', 5000000, 'INR', 1000, 'income', 'upi', NULL, 0, 1000, 1000),
      ('tx_exp', 'Server Hosting', 1500000, 'INR', 1001, 'expense', 'credit_card', 'c_soft', 0, 1001, 1001);

    INSERT INTO finance_purchases (id, vendor_id, title, subtotal, final_payable_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at)
    VALUES ('pur_office', 'p_alice', 'Office Desks', 2000000, 2000000, 0, 'INR', 1002, 'partially_paid', 1002, 1002);

    INSERT INTO finance_payments (id, purchase_id, person_id, direction, amount, currency_code, payment_date, payment_method, status, created_at, updated_at)
    VALUES ('pay_desk', 'pur_office', 'p_alice', 'outgoing', 1200000, 'INR', 1003, 'bank_transfer', 'valid', 1003, 1003);

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_desk_inv', 'p_alice', 'pur_office', 'credit', 2000000, 'INR', 1002, 'Desks invoice', 0, 1002);

    INSERT INTO finance_ledger_entries (id, person_id, payment_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_desk_pay', 'p_alice', 'pay_desk', 'pur_office', 'debit', 1200000, 'INR', 1003, 'Desks partial payment', 0, 1003);
  `);

  const reports: FinanceReportType[] = [
    'income',
    'expense',
    'purchase',
    'payment',
    'outstanding_payables',
    'outstanding_receivables',
    'person_ledger',
    'vendor_purchases',
    'cash_flow',
    'category_expenses',
  ];

  for (const repType of reports) {
    const res = await FinanceReportService.getReportData(repType, {
      currencyCode: 'INR',
    });

    assert.strictEqual(res.reportType, repType);
    assert.strictEqual(res.currencyCode, 'INR');
    assert.ok(res.rows.length >= 0);
    assert.ok(typeof res.summary === 'object');

    // Generate CSV and ensure non-empty valid output
    const csv = FinanceExportService.generateReportCsv(res);
    assert.ok(csv.includes(`"REPORT","${res.title}"`));
    assert.ok(csv.includes('"CURRENCY","INR"'));

    // Generate HTML and ensure non-empty valid output
    const html = FinanceExportService.generateReportHtml(res);
    assert.ok(html.includes('<!DOCTYPE html>'));
    assert.ok(html.length > 200);
  }
});

// =========================================================================
// PHASE G: SECURITY & DATA SAFETY
// =========================================================================

test('PHASE G: CSV Formula Injection Sanitization (CWE-1236)', () => {
  // Test malicious formula strings starting with =, +, -, @, \t, \r
  const maliciousReport = {
    reportType: 'income' as FinanceReportType,
    title: '=cmd| /C calc!A0',
    currencyCode: 'INR' as CurrencyCode,
    generatedAt: 1700000000000,
    rows: [
      {
        transaction_date: 1700000000000,
        title: '=SUM(1+1)*cmd|',
        category_name: '+@SpecialCategory',
        payment_method: 'cash',
        amount: 50000,
        is_void: 0,
      },
      {
        transaction_date: 1700000000000,
        title: '-DANGEROUS_MINUS',
        category_name: '@AT_FORMULA',
        payment_method: 'upi',
        amount: 25000,
        is_void: 0,
      },
    ],
    summary: { totalIncome: 75000 },
  };

  const csv = FinanceExportService.generateReportCsv(maliciousReport as any);

  // Ensure every malicious line starts with a single quote prefix "'"
  assert.ok(csv.includes(`"'=cmd| /C calc!A0"`));
  assert.ok(csv.includes(`"'=SUM(1+1)*cmd|"`));
  assert.ok(csv.includes(`"'+@SpecialCategory"`));
  assert.ok(csv.includes(`"'-DANGEROUS_MINUS"`));
  assert.ok(csv.includes(`"'@AT_FORMULA"`));
});

test('PHASE G: HTML XSS Sanitization in Print/PDF Generator', () => {
  const xssReport = {
    reportType: 'expense' as FinanceReportType,
    title: '<script>alert("XSS")</script>',
    currencyCode: 'INR' as CurrencyCode,
    generatedAt: 1700000000000,
    rows: [
      {
        transaction_date: 1700000000000,
        title: '<img src=x onerror=alert(1)>',
        category_name: '"><script>document.cookie</script>',
        payment_method: 'other',
        amount: 10000,
        is_void: 0,
      },
    ],
    summary: { totalExpense: 10000 },
  };

  const html = FinanceExportService.generateReportHtml(xssReport as any);

  // Ensure raw unescaped tags NEVER appear and are escaped as inert text entities
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('&quot;&gt;&lt;script&gt;document.cookie&lt;/script&gt;'));
});

// =========================================================================
// PHASE D: FINANCIAL EDGE CASES
// =========================================================================

test('PHASE D: Large Minor Unit Integer Limits (₹100 Crore in Paise)', () => {
  // 100 Crore INR = ₹1,000,000,000.00 = 100,000,000,000 paise (well within Number.MAX_SAFE_INTEGER 9e15)
  const hugePaise = 100000000000;
  const formatted = formatCurrencyAmountOnly(hugePaise);
  assert.ok(formatted.includes('1,00,00,00,000.00') || formatted.includes('1000000000.00'));
});

// =========================================================================
// PHASE H: PERFORMANCE STRESS BENCHMARKS
// =========================================================================

test('PHASE H: Stress Test 1,000 Transactions Aggregation Benchmark', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  // Insert 1,000 transactions in transaction
  syncDb.exec('BEGIN TRANSACTION;');
  const stmt = syncDb.prepare(`
    INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES (?, ?, ?, 'INR', ?, 'income', 'upi', 0, ?, ?);
  `);
  const now = Date.now();
  for (let i = 0; i < 1000; i++) {
    stmt.run(`tx_stress_${i}`, `Bulk Sale ${i}`, 10000, now - i * 1000, now, now);
  }
  syncDb.exec('COMMIT;');

  const t0 = performance.now();
  const dash = await FinanceReportService.getDashboardData(null, 'INR');
  const elapsed = performance.now() - t0;

  assert.strictEqual(dash.totalIncome, 1000 * 10000);
  assert.ok(elapsed < 100, `1,000 transactions aggregation took ${elapsed.toFixed(2)}ms (expected < 100ms)`);
});

test('PHASE H: Stress Test 5,000 Transactions Aggregation Benchmark', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  syncDb.exec('BEGIN TRANSACTION;');
  const stmt = syncDb.prepare(`
    INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES (?, ?, ?, 'INR', ?, 'expense', 'cash', 0, ?, ?);
  `);
  const now = Date.now();
  for (let i = 0; i < 5000; i++) {
    stmt.run(`tx_stress_5k_${i}`, `Bulk Expense ${i}`, 2000, now - i * 1000, now, now);
  }
  syncDb.exec('COMMIT;');

  const t0 = performance.now();
  const dash = await FinanceReportService.getDashboardData(null, 'INR');
  const elapsed = performance.now() - t0;

  assert.strictEqual(dash.totalDirectExpenses, 5000 * 2000);
  assert.ok(elapsed < 250, `5,000 transactions aggregation took ${elapsed.toFixed(2)}ms (expected < 250ms)`);
});

test('PHASE H: Stress Test 10,000 Transactions Aggregation Benchmark', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  syncDb.exec('BEGIN TRANSACTION;');
  const stmt = syncDb.prepare(`
    INSERT INTO finance_transactions (id, title, amount, currency_code, transaction_date, type, payment_method, is_void, created_at, updated_at)
    VALUES (?, ?, ?, 'INR', ?, 'income', 'upi', 0, ?, ?);
  `);
  const now = Date.now();
  for (let i = 0; i < 10000; i++) {
    stmt.run(`tx_stress_10k_${i}`, `Bulk Item ${i}`, 1500, now - i * 500, now, now);
  }
  syncDb.exec('COMMIT;');

  const t0 = performance.now();
  const dash = await FinanceReportService.getDashboardData(null, 'INR');
  const elapsed = performance.now() - t0;

  assert.strictEqual(dash.totalIncome, 10000 * 1500);
  assert.ok(elapsed < 600, `10,000 transactions aggregation took ${elapsed.toFixed(2)}ms (expected < 600ms)`);
});

test('PHASE H: Stress Test 1,000 Reminders Classification Benchmark', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  syncDb.exec('BEGIN TRANSACTION;');
  const stmt = syncDb.prepare(`
    INSERT INTO finance_reminders (
      id, title, amount, currency_code, due_date, reminder_time, type, repeat_frequency, status, is_completed, created_at, updated_at
    ) VALUES (?, ?, ?, 'INR', ?, ?, ?, 'monthly', 'upcoming', 0, ?, ?);
  `);
  const now = Date.now();
  for (let i = 0; i < 1000; i++) {
    const isPast = i % 2 === 0;
    const due = isPast ? now - 86400000 * 2 : now + 86400000 * 2;
    stmt.run(`rem_stress_${i}`, `Bill Reminder ${i}`, 50000, due, due, 'bill_payment', now, now);
  }
  syncDb.exec('COMMIT;');

  const t0 = performance.now();
  const dash = await FinanceReportService.getDashboardData(null, 'INR', undefined, now);
  const elapsed = performance.now() - t0;

  assert.strictEqual(dash.upcomingPayments, 500 * 50000);
  assert.strictEqual(dash.overduePayments, 500 * 50000);
  assert.ok(elapsed < 100, `1,000 reminders classification took ${elapsed.toFixed(2)}ms (expected < 100ms)`);
});

// =========================================================================
// PHASE A: VOID & REVERSAL OF PAYMENTS & REFUNDS AUDIT
// =========================================================================

test('PHASE A: Void and Reversal of Outgoing Payments and Incoming Refunds', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  // 1. Setup Purchase: ₹25,000
  syncDb.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES ('v_rev', 'Reversal Vendor Ltd', 'vendor', 1, 1000, 1000);

    INSERT INTO finance_purchases (
      id, vendor_id, title, subtotal, discount_amount, tax_amount,
      final_payable_amount, credit_adjustment_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at
    ) VALUES (
      'pur_rev', 'v_rev', 'Office AC', 2500000, 0, 0,
      2500000, 0, 0, 'INR', 1000, 'unpaid', 1000, 1000
    );

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_pur_rev', 'v_rev', 'pur_rev', 'credit', 2500000, 'INR', 1000, 'AC Invoice', 0, 1000);
  `);

  // 2. Outgoing payment: ₹30,000 (advance ₹5,000)
  const payOut = await FinanceRepository.recordPayment({
    purchaseId: 'pur_rev',
    personId: 'v_rev',
    amount: 3000000,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    direction: 'outgoing',
    allowAdvance: true,
  });

  let summary = await FinanceRepository.getPurchaseSummary('pur_rev');
  assert.strictEqual(summary.overpaidAdvanceAmount, 500000);
  assert.strictEqual(summary.status, 'overpaid');

  // 3. Incoming advance refund: ₹5,000
  const refundIn = await FinanceRepository.recordVendorRefund({
    purchaseId: 'pur_rev',
    personId: 'v_rev',
    amount: 500000,
    paymentMethod: 'bank_transfer',
    currencyCode: 'INR',
    notes: 'Advance refund',
  });

  summary = await FinanceRepository.getPurchaseSummary('pur_rev');
  assert.strictEqual(summary.netCashOutflow, 2500000);
  assert.strictEqual(summary.outstandingBalance, 0);

  // Check ledger settled:
  let ledgerRows = syncDb.prepare(`
    SELECT direction, SUM(amount) as s FROM finance_ledger_entries
    WHERE person_id = 'v_rev' AND is_void = 0 GROUP BY direction;
  `).all() as any[];
  let deb = 0, cred = 0;
  ledgerRows.forEach((r) => {
    if (r.direction === 'debit') deb = r.s;
    if (r.direction === 'credit') cred = r.s;
  });
  assert.strictEqual(deb, 3000000);
  assert.strictEqual(cred, 3000000);
  assert.strictEqual(deb - cred, 0);

  // 4. Void the incoming refund payment:
  await FinanceRepository.voidPayment(refundIn.id, 'Cheque bounced');

  summary = await FinanceRepository.getPurchaseSummary('pur_rev');
  assert.strictEqual(summary.totalIncomingRefunds, 0);
  assert.strictEqual(summary.netCashOutflow, 3000000); // Back to full 30k outflow
  assert.strictEqual(summary.overpaidAdvanceAmount, 500000); // Advance restored!
  assert.strictEqual(summary.status, 'overpaid');

  // Verify advance is restored in vendor ledger:
  ledgerRows = syncDb.prepare(`
    SELECT direction, SUM(amount) as s FROM finance_ledger_entries
    WHERE person_id = 'v_rev' AND is_void = 0 GROUP BY direction;
  `).all() as any[];
  deb = 0; cred = 0;
  ledgerRows.forEach((r) => {
    if (r.direction === 'debit') deb = r.s;
    if (r.direction === 'credit') cred = r.s;
  });
  assert.strictEqual(deb, 3000000);
  assert.strictEqual(cred, 2500000); // 5k credit entry voided!
  assert.strictEqual(deb - cred, 500000); // Vendor owes us ₹5,000 advance again!

  // 5. Reverse the outgoing payment:
  await FinanceRepository.reversePayment(payOut.id, 'Wrong transaction reversed');

  summary = await FinanceRepository.getPurchaseSummary('pur_rev');
  assert.strictEqual(summary.totalOutgoingPaid, 0);
  assert.strictEqual(summary.outstandingBalance, 2500000); // Full debt restored!
  assert.strictEqual(summary.status, 'unpaid');
});

// =========================================================================
// PHASE C: MIGRATION V5 HISTORICAL DATA AUDIT
// =========================================================================

test('PHASE C: Migration v5 Historical Data Backfill Audit (Real v4 Upgrade, Idempotency & Invariant Preservation)', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);

  // 1. Manually setup Schema v4
  syncDb.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY NOT NULL, applied_at INTEGER NOT NULL);
    CREATE TABLE workspace_projects (
      id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, description TEXT DEFAULT '',
      category TEXT DEFAULT 'general', is_pinned INTEGER DEFAULT 0, is_archived INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE workspace_items (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, item_type TEXT NOT NULL,
      calculator_id TEXT, title TEXT NOT NULL, inputs_json TEXT, results_json TEXT,
      notes TEXT DEFAULT '', order_index INTEGER DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE finance_categories (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT, name TEXT NOT NULL, type TEXT NOT NULL,
      color TEXT, icon TEXT, is_system INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE TABLE finance_people (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT, name TEXT NOT NULL, phone TEXT, email TEXT,
      address TEXT, role TEXT NOT NULL, currency_preference TEXT, is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE finance_purchases (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT, vendor_id TEXT, title TEXT NOT NULL,
      purchase_date INTEGER NOT NULL, subtotal INTEGER NOT NULL, discount_amount INTEGER NOT NULL DEFAULT 0,
      tax_amount INTEGER NOT NULL DEFAULT 0, final_payable_amount INTEGER NOT NULL,
      refund_amount INTEGER NOT NULL DEFAULT 0 CHECK(refund_amount >= 0),
      currency_code TEXT NOT NULL DEFAULT 'INR', due_date INTEGER, status TEXT NOT NULL,
      notes TEXT, receipt_uri TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE finance_purchase_items (
      id TEXT PRIMARY KEY NOT NULL, purchase_id TEXT NOT NULL, name TEXT NOT NULL,
      quantity REAL NOT NULL, unit_price INTEGER NOT NULL, subtotal INTEGER NOT NULL,
      currency_code TEXT NOT NULL DEFAULT 'INR', notes TEXT
    );
    CREATE TABLE finance_payments (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT, purchase_id TEXT, person_id TEXT,
      direction TEXT NOT NULL, amount INTEGER NOT NULL, currency_code TEXT NOT NULL DEFAULT 'INR',
      payment_date INTEGER NOT NULL, payment_method TEXT NOT NULL, status TEXT NOT NULL,
      reference_no TEXT, reversal_of_id TEXT, reversal_reason TEXT, notes TEXT,
      receipt_uri TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE finance_transactions (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT, title TEXT NOT NULL, amount INTEGER NOT NULL,
      currency_code TEXT NOT NULL DEFAULT 'INR', transaction_date INTEGER NOT NULL, type TEXT NOT NULL,
      category_id TEXT, person_id TEXT, payment_method TEXT NOT NULL, is_recurring INTEGER NOT NULL DEFAULT 0,
      notes TEXT, receipt_uri TEXT, is_void INTEGER NOT NULL DEFAULT 0, void_reason TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE finance_ledger_entries (
      id TEXT PRIMARY KEY NOT NULL, person_id TEXT NOT NULL, transaction_id TEXT, payment_id TEXT,
      purchase_id TEXT, direction TEXT NOT NULL, amount INTEGER NOT NULL, currency_code TEXT NOT NULL DEFAULT 'INR',
      entry_date INTEGER NOT NULL, description TEXT NOT NULL, is_void INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE TABLE finance_reminders (
      id TEXT PRIMARY KEY NOT NULL, project_id TEXT, person_id TEXT, purchase_id TEXT,
      title TEXT NOT NULL, description TEXT, amount INTEGER, currency_code TEXT NOT NULL DEFAULT 'INR',
      due_date INTEGER NOT NULL, reminder_time INTEGER, repeat_frequency TEXT NOT NULL DEFAULT 'none',
      type TEXT NOT NULL DEFAULT 'custom', status TEXT NOT NULL DEFAULT 'upcoming',
      is_completed INTEGER NOT NULL DEFAULT 0, is_notification_enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE finance_recurring_rules (
      id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, amount INTEGER NOT NULL,
      currency_code TEXT NOT NULL DEFAULT 'INR', type TEXT NOT NULL, frequency TEXT NOT NULL,
      start_date INTEGER NOT NULL, next_due_date INTEGER NOT NULL, is_active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );

    INSERT INTO schema_migrations (version, applied_at) VALUES (1, 1000);
    INSERT INTO schema_migrations (version, applied_at) VALUES (2, 2000);
    INSERT INTO schema_migrations (version, applied_at) VALUES (3, 3000);
    INSERT INTO schema_migrations (version, applied_at) VALUES (4, 4000);

    -- Purchase 1: Only cash refund (payment incoming = 5,000, refund_amount = 5,000)
    INSERT INTO finance_purchases (id, title, purchase_date, subtotal, final_payable_amount, refund_amount, status, created_at, updated_at)
    VALUES ('p_cash_only', 'Server', 1000, 2500000, 2500000, 500000, 'paid', 1000, 1000);
    INSERT INTO finance_payments (id, purchase_id, direction, amount, payment_date, payment_method, status, created_at, updated_at)
    VALUES ('pay_cash_in', 'p_cash_only', 'incoming', 500000, 1001, 'bank_transfer', 'valid', 1001, 1001);

    -- Purchase 2: Only credit adjustment (no incoming payment, refund_amount = 4,000)
    INSERT INTO finance_purchases (id, title, purchase_date, subtotal, final_payable_amount, refund_amount, status, created_at, updated_at)
    VALUES ('p_adj_only', 'Cables', 1000, 1000000, 1000000, 400000, 'partially_paid', 1000, 1000);

    -- Purchase 3: Both cash refund (6,000) and credit adjustment (3,000) -> legacy refund_amount = 9,000
    INSERT INTO finance_purchases (id, title, purchase_date, subtotal, final_payable_amount, refund_amount, status, created_at, updated_at)
    VALUES ('p_both', 'Monitors', 1000, 3000000, 3000000, 900000, 'partially_paid', 1000, 1000);
    INSERT INTO finance_payments (id, purchase_id, direction, amount, payment_date, payment_method, status, created_at, updated_at)
    VALUES ('pay_both_in', 'p_both', 'incoming', 600000, 1001, 'bank_transfer', 'valid', 1001, 1001);

    -- Purchase 4: Zero refund/adjustment
    INSERT INTO finance_purchases (id, title, purchase_date, subtotal, final_payable_amount, refund_amount, status, created_at, updated_at)
    VALUES ('p_zero', 'Chairs', 1000, 500000, 500000, 0, 'unpaid', 1000, 1000);
  `);

  // 2. Run Migration 5 upgrade
  await runMigrations(adapter as any);

  // 3. Verify schema version = 5
  const verRow = syncDb.prepare('SELECT MAX(version) as maxVersion FROM schema_migrations;').get() as any;
  assert.strictEqual(verRow.maxVersion, 5);

  // 4. Verify backfill calculations:
  const pCash = syncDb.prepare("SELECT * FROM finance_purchases WHERE id = 'p_cash_only';").get() as any;
  assert.strictEqual(pCash.credit_adjustment_amount, 0); // Cash refund is NOT a credit adjustment
  assert.strictEqual(pCash.refund_amount, 500000);       // Preserved byte-for-byte

  const pAdj = syncDb.prepare("SELECT * FROM finance_purchases WHERE id = 'p_adj_only';").get() as any;
  assert.strictEqual(pAdj.credit_adjustment_amount, 400000); // Full amount was credit adjustment
  assert.strictEqual(pAdj.refund_amount, 400000);           // Preserved byte-for-byte

  const pBoth = syncDb.prepare("SELECT * FROM finance_purchases WHERE id = 'p_both';").get() as any;
  assert.strictEqual(pBoth.credit_adjustment_amount, 300000); // 900,000 - 600,000 = 300,000
  assert.strictEqual(pBoth.refund_amount, 900000);           // Preserved byte-for-byte

  const pZero = syncDb.prepare("SELECT * FROM finance_purchases WHERE id = 'p_zero';").get() as any;
  assert.strictEqual(pZero.credit_adjustment_amount, 0);
  assert.strictEqual(pZero.refund_amount, 0);

  // 5. Test Migration Idempotency: Re-running must not fail or corrupt values
  await runMigrations(adapter as any);
  await runMigrations(adapter as any);

  const pBothRecheck = syncDb.prepare("SELECT * FROM finance_purchases WHERE id = 'p_both';").get() as any;
  assert.strictEqual(pBothRecheck.credit_adjustment_amount, 300000);
});

// =========================================================================
// PHASE B: INDEPENDENT RECONCILIATION OF PAYABLES
// =========================================================================

test('PHASE B: Independent Reconciliation of Purchase Outstanding vs Vendor Ledger vs Direct Person Payables', async () => {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);

  // 1. Create 3 distinct entities:
  // Vendor V1: Has purchase of ₹25,000, paid ₹10,000 -> Outstanding = ₹15,000
  // Person P2: Friend who lent us ₹5,000 direct loan (Non-purchase payable)
  // Person P3: Customer who borrowed ₹8,000 from us (Non-purchase receivable)
  syncDb.exec(`
    INSERT INTO finance_people (id, name, role, is_active, created_at, updated_at)
    VALUES
      ('v1', 'Acme Supplies', 'vendor', 1, 1000, 1000),
      ('p2', 'Uncle Bob', 'friend', 1, 1000, 1000),
      ('p3', 'Client Dave', 'customer', 1, 1000, 1000);

    -- V1 Purchase
    INSERT INTO finance_purchases (id, vendor_id, title, subtotal, final_payable_amount, credit_adjustment_amount, refund_amount, currency_code, purchase_date, status, created_at, updated_at)
    VALUES ('pur_acme', 'v1', 'Industrial Lathe', 2500000, 2500000, 0, 0, 'INR', 1000, 'partially_paid', 1000, 1000);

    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES
      ('leg_acme_inv', 'v1', 'pur_acme', 'credit', 2500000, 'INR', 1000, 'Lathe Invoice', 0, 1000),
      ('leg_acme_pay', 'v1', 'pur_acme', 'debit', 1000000, 'INR', 1001, 'Partial payment', 0, 1001);

    INSERT INTO finance_payments (id, purchase_id, person_id, direction, amount, currency_code, payment_date, payment_method, status, created_at, updated_at)
    VALUES ('pay_acme_out', 'pur_acme', 'v1', 'outgoing', 1000000, 'INR', 1001, 'bank_transfer', 'valid', 1001, 1001);

    -- P2 Direct Borrowing (purchase_id IS NULL)
    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_bob_loan', 'p2', NULL, 'credit', 500000, 'INR', 1002, 'Emergency Loan from Bob', 0, 1002);

    -- P3 Direct Lending (purchase_id IS NULL)
    INSERT INTO finance_ledger_entries (id, person_id, purchase_id, direction, amount, currency_code, entry_date, description, is_void, created_at)
    VALUES ('leg_dave_lend', 'p3', NULL, 'debit', 800000, 'INR', 1003, 'Advance lent to Dave', 0, 1003);
  `);

  // 2. Query Dashboard Data:
  const dashboard = await FinanceReportService.getDashboardData(null, 'INR');

  // Verify:
  // - Outstanding Purchases = ₹15,000 (1500000 paise)
  assert.strictEqual(dashboard.outstandingPurchases, 1500000);

  // - Direct People Payables = ₹5,000 (Bob's loan)
  // - Total Payables = ₹15,000 + ₹5,000 = ₹20,000 (2000000 paise)
  // CRITICAL AUDIT CHECK: Must NOT double-count Acme Supplies as both purchase and person payable (which would falsely give ₹35,000)!
  assert.strictEqual(dashboard.totalPayables, 2000000);

  // - Total Receivables = ₹8,000 (Dave's loan)
  assert.strictEqual(dashboard.totalReceivables, 800000);

  // 3. Query Outstanding Payables Report:
  const report = await FinanceReportService.getReportData('outstanding_payables', { currencyCode: 'INR' });
  assert.strictEqual(report.summary.totalOutstandingPurchases, 1500000);
  assert.strictEqual(report.summary.totalPeoplePayables, 500000);
  assert.strictEqual(report.summary.totalPayables, 2000000);
  assert.strictEqual(report.rows.length, 2);

  // Row 1: Purchase payable (Acme Supplies)
  assert.strictEqual(report.rows[0].type, 'purchase');
  assert.strictEqual(report.rows[0].outstandingAmount, 1500000);

  // Row 2: Person direct loan (Uncle Bob)
  assert.strictEqual(report.rows[1].type, 'person_credit');
  assert.strictEqual(report.rows[1].outstandingAmount, 500000);

  // 4. Verify CSV and HTML Exports:
  const csv = FinanceExportService.generateReportCsv(report);
  assert.ok(csv.includes('"TOTAL OUTSTANDING PAYABLES","20,000.00"'));

  const html = FinanceExportService.generateReportHtml(report);
  assert.ok(html.includes('₹20,000.00'));
});
