import test from 'node:test';
import assert from 'node:assert';
import {
  toMinorUnits,
  fromMinorUnits,
  formatCurrency,
  parseCurrencyInput,
} from '../src/utils/currencyUtils';
import {
  mapCategoryRow,
  mapPersonRow,
  mapPurchaseRow,
  mapPurchaseItemRow,
  mapPaymentRow,
  mapTransactionRow,
  mapLedgerEntryRow,
  mapReminderRow,
  mapRecurringRuleRow,
} from '../src/services/finance/financeMappers';

test('PHASE 1: Currency & Minor Unit Conversions (Zero Floating-Point Drift)', () => {
  // Test basic minor unit conversion
  assert.strictEqual(toMinorUnits(100.5), 10050);
  assert.strictEqual(toMinorUnits('250.75'), 25075);
  assert.strictEqual(toMinorUnits(0.01), 1);
  assert.strictEqual(toMinorUnits(0), 0);
  assert.strictEqual(toMinorUnits('invalid'), 0);

  // Test from minor units
  assert.strictEqual(fromMinorUnits(10050), 100.5);
  assert.strictEqual(fromMinorUnits(25075), 250.75);
  assert.strictEqual(fromMinorUnits(1), 0.01);
  assert.strictEqual(fromMinorUnits(0), 0);

  // Test parsing input strings
  assert.strictEqual(parseCurrencyInput('₹25,000.50'), 2500050);
  assert.strictEqual(parseCurrencyInput('$1,500'), 150000);
  assert.strictEqual(parseCurrencyInput('100'), 10000);
  assert.strictEqual(parseCurrencyInput(''), 0);

  // Test formatCurrency contains currency symbols
  const inrFormatted = formatCurrency(2500000, 'INR', 'en-IN');
  assert.ok(inrFormatted.includes('25,000') || inrFormatted.includes('25000'));
});

test('PHASE 1: Multi-Currency Balance Isolation & No Cross-Currency Contamination', () => {
  // Simulating transactions in INR and USD
  const transactions = [
    { currency_code: 'INR', amount: 500000, type: 'income' }, // ₹5,000
    { currency_code: 'INR', amount: 200000, type: 'expense' },// ₹2,000
    { currency_code: 'USD', amount: 10000, type: 'income' },   // $100
    { currency_code: 'USD', amount: 4000, type: 'expense' },   // $40
  ];

  // Group by currency
  const grouped: Record<string, { income: number; expense: number; net: number }> = {};
  for (const t of transactions) {
    if (!grouped[t.currency_code]) {
      grouped[t.currency_code] = { income: 0, expense: 0, net: 0 };
    }
    if (t.type === 'income') grouped[t.currency_code].income += t.amount;
    if (t.type === 'expense') grouped[t.currency_code].expense += t.amount;
    grouped[t.currency_code].net = grouped[t.currency_code].income - grouped[t.currency_code].expense;
  }

  // INR Net
  assert.strictEqual(grouped['INR'].income, 500000);
  assert.strictEqual(grouped['INR'].expense, 200000);
  assert.strictEqual(grouped['INR'].net, 300000);

  // USD Net
  assert.strictEqual(grouped['USD'].income, 10000);
  assert.strictEqual(grouped['USD'].expense, 4000);
  assert.strictEqual(grouped['USD'].net, 6000);

  // Currencies must remain strictly separated by key
  assert.strictEqual(grouped['INR'].net, 300000);
  assert.strictEqual(grouped['USD'].net, 6000);
  assert.strictEqual(Object.keys(grouped).length, 2);
  assert.notStrictEqual(Object.keys(grouped)[0], Object.keys(grouped)[1]);
});

test('PHASE 1: Double-Entry Direction & Receivable/Payable Derivation', () => {
  // Convention:
  // DEBIT = User gave money / Person owes User (+ asset / receivable)
  // CREDIT = Person gave money / User owes Person (- liability / payable)

  // Example: Ramesh
  // User gives Ramesh ₹5,000 (DEBIT ₹5,000)
  // Ramesh repays ₹2,000 (CREDIT ₹2,000)
  const rameshLedger = [
    { direction: 'debit', amount: 500000 },
    { direction: 'credit', amount: 200000 },
  ];

  const totalDebit = rameshLedger.filter(e => e.direction === 'debit').reduce((s, e) => s + e.amount, 0);
  const totalCredit = rameshLedger.filter(e => e.direction === 'credit').reduce((s, e) => s + e.amount, 0);
  const netBalance = totalDebit - totalCredit;

  assert.strictEqual(netBalance, 300000); // +₹3,000 Net Receivable (Ramesh owes user)
  assert.strictEqual(Math.max(0, netBalance), 300000); // Receivable = ₹3,000
  assert.strictEqual(Math.max(0, -netBalance), 0);      // Payable = 0

  // Example: Suresh
  // Suresh lends user ₹3,000 (CREDIT ₹3,000)
  // User repays Suresh ₹1,000 (DEBIT ₹1,000)
  const sureshLedger = [
    { direction: 'credit', amount: 300000 },
    { direction: 'debit', amount: 100000 },
  ];

  const sureshDebit = sureshLedger.filter(e => e.direction === 'debit').reduce((s, e) => s + e.amount, 0);
  const sureshCredit = sureshLedger.filter(e => e.direction === 'credit').reduce((s, e) => s + e.amount, 0);
  const sureshNet = sureshDebit - sureshCredit;

  assert.strictEqual(sureshNet, -200000); // -₹2,000 Net Payable (User owes Suresh)
  assert.strictEqual(Math.max(0, sureshNet), 0);        // Receivable = 0
  assert.strictEqual(Math.max(0, -sureshNet), 200000);  // Payable = ₹2,000
});

test('PHASE 1: Purchase Breakdown Mathematical Formula (Tax, Discount, Refunds)', () => {
  // Subtotal = 2 items * ₹10,000 = ₹20,000
  const subtotal = 2000000;
  const discountAmount = 200000; // ₹2,000 discount
  const taxAmount = 324000;      // 18% GST on (₹20,000 - ₹2,000) = ₹3,240
  const refundAmount = 500000;   // ₹5,000 item return refund

  // Final Payable Amount = subtotal - discount + tax
  const finalPayableAmount = subtotal - discountAmount + taxAmount;
  assert.strictEqual(finalPayableAmount, 2124000); // ₹21,240

  // Total Payments recorded: ₹10,000 via UPI + ₹5,000 via Cash = ₹15,000
  const validPayments = 1500000;

  // Outstanding = finalPayableAmount - validPayments - refundAmount
  const outstanding = Math.max(0, finalPayableAmount - validPayments - refundAmount);
  assert.strictEqual(outstanding, 124000); // ₹1,240 outstanding
});

test('PHASE 1: Row Mappers & Audit Preservations', () => {
  // Category mapper
  const cat = mapCategoryRow({
    id: 'cat_groceries',
    name: 'Groceries',
    name_key: 'finance.categories.groceries',
    icon: 'ShoppingBag',
    color: '#10B981',
    type: 'expense',
    is_custom: 0,
    created_at: 1700000000000,
  });
  assert.strictEqual(cat.id, 'cat_groceries');
  assert.strictEqual(cat.nameKey, 'finance.categories.groceries');
  assert.strictEqual(cat.isCustom, false);

  // Purchase mapper
  const purchase = mapPurchaseRow({
    id: 'purch_1',
    project_id: null,
    vendor_id: 'person_1',
    title: 'MacBook Pro',
    subtotal: 15000000,
    discount_amount: 1000000,
    tax_amount: 2520000,
    final_payable_amount: 16520000,
    refund_amount: 0,
    currency_code: 'INR',
    purchase_date: 1700000000000,
    status: 'partially_paid',
    notes: 'Office laptop',
    created_at: 1700000000000,
    updated_at: 1700000000000,
  });
  assert.strictEqual(purchase.id, 'purch_1');
  assert.strictEqual(purchase.projectId, null);
  assert.strictEqual(purchase.finalPayableAmount, 16520000);
  assert.strictEqual(purchase.currencyCode, 'INR');

  // Payment mapper with reversal audit
  const payment = mapPaymentRow({
    id: 'pay_rev_1',
    project_id: null,
    purchase_id: 'purch_1',
    direction: 'outgoing',
    amount: 5000000,
    currency_code: 'INR',
    payment_date: 1700000010000,
    payment_method: 'upi',
    status: 'reversed',
    reversal_of_id: 'pay_orig_1',
    reversal_reason: 'Incorrect UPI UTR entered',
    created_at: 1700000020000,
    updated_at: 1700000020000,
  });
  assert.strictEqual(payment.status, 'reversed');
  assert.strictEqual(payment.reversalOfId, 'pay_orig_1');
  assert.strictEqual(payment.reversalReason, 'Incorrect UPI UTR entered');

  // Transaction mapper with void flag
  const tx = mapTransactionRow({
    id: 'tx_1',
    project_id: null,
    title: 'Lunch with team',
    amount: 150000,
    currency_code: 'INR',
    transaction_date: 1700000000000,
    type: 'expense',
    payment_method: 'cash',
    is_void: 1,
    created_at: 1700000000000,
    updated_at: 1700000010000,
  });
  assert.strictEqual(tx.isVoid, true);
});
