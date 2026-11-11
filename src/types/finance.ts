export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | string;

export type PaymentMethod =
  | 'cash'
  | 'upi'
  | 'bank_transfer'
  | 'debit_card'
  | 'credit_card'
  | 'cheque'
  | 'other';

export type TransactionType =
  | 'income'
  | 'expense'
  | 'purchase'
  | 'payment'
  | 'money_given'
  | 'money_received'
  | 'receivable'
  | 'payable'
  | 'refund'
  | 'transfer';

export type PaymentStatus = 'valid' | 'refunded' | 'reversed' | 'void';

export type PurchaseStatus =
  | 'unpaid'
  | 'partially_paid'
  | 'paid'
  | 'overpaid'
  | 'refunded'
  | 'overdue'
  | 'cancelled';

export type PersonRole =
  | 'friend'
  | 'family'
  | 'customer'
  | 'vendor'
  | 'supplier'
  | 'business_contact'
  | 'other';

/**
 * Standard Double-Entry Ledger Orientation (from perspective of user/business):
 * - DEBIT: Increases asset / receivable (Person owes user; e.g. money given, goods sold on credit).
 *          Decreases liability / payable (User pays vendor/lender back).
 * - CREDIT: Increases liability / payable (User owes person; e.g. money borrowed, goods bought on credit).
 *           Decreases asset / receivable (Person repays loan to user).
 *
 * Net Balance = SUM(debit) - SUM(credit).
 * Positive (>0) = User is owed money (Net Receivable).
 * Negative (<0) = User owes money (Net Payable).
 * Zero (=0)     = Fully settled.
 */
export type LedgerDirection = 'debit' | 'credit';

/**
 * Valid SQLite DB enum values enforced by CHECK constraint:
 * CHECK(type IN ('payment_due', 'money_collection', 'bill_payment', 'purchase_followup', 'custom'))
 */
export const VALID_DB_REMINDER_TYPES = [
  'payment_due',
  'money_collection',
  'bill_payment',
  'purchase_followup',
  'custom',
] as const;

export type ValidDbReminderType = (typeof VALID_DB_REMINDER_TYPES)[number];

export type ReminderType =
  // Canonical SQLite DB types
  | ValidDbReminderType
  // Supported UI aliases
  | 'collect_money'      // Money to collect from a person -> maps to 'money_collection'
  | 'pay_person'         // Money to pay to a person -> maps to 'payment_due'
  | 'purchase_payment'   // Purchase / vendor bill due -> maps to 'purchase_followup'
  | 'loan_repayment'     // Loan repayment due -> maps to 'payment_due'
  | 'income_reminder'    // General expected income -> maps to 'money_collection'
  | 'expense_reminder';  // General planned expense -> maps to 'bill_payment'

export interface ReminderTypeOption {
  id: ReminderType;
  dbType: ValidDbReminderType;
  labelKey: string;
}

export const REMINDER_TYPES: ReminderTypeOption[] = [
  { id: 'bill_payment', dbType: 'bill_payment', labelKey: 'finance.reminders.types.bill_payment' },
  { id: 'collect_money', dbType: 'money_collection', labelKey: 'finance.reminders.types.collect_money' },
  { id: 'pay_person', dbType: 'payment_due', labelKey: 'finance.reminders.types.pay_person' },
  { id: 'purchase_payment', dbType: 'purchase_followup', labelKey: 'finance.reminders.types.purchase_payment' },
  { id: 'loan_repayment', dbType: 'payment_due', labelKey: 'finance.reminders.types.loan_repayment' },
  { id: 'income_reminder', dbType: 'money_collection', labelKey: 'finance.reminders.types.income_reminder' },
  { id: 'expense_reminder', dbType: 'bill_payment', labelKey: 'finance.reminders.types.expense_reminder' },
  { id: 'custom', dbType: 'custom', labelKey: 'finance.reminders.types.custom' },
];

export type ReminderStatus =
  | 'upcoming'
  | 'completed'
  | 'snoozed'
  | 'overdue'
  | 'cancelled';

export type SnoozeOption = '1_hour' | 'tomorrow' | '3_days' | '1_week' | 'custom';

export type RepeatFrequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export interface FinanceCategory {
  id: string;
  name: string;
  nameKey?: string;
  icon: string;
  color: string;
  type: 'expense' | 'income' | 'both';
  isCustom: boolean;
  createdAt: number;
}

export interface FinancePerson {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  role: PersonRole;
  currencyPreference?: CurrencyCode;
  isActive: boolean;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PersonLedgerSummary {
  personId: string;
  personName: string;
  role: PersonRole;
  currencyCode: CurrencyCode;
  totalMoneyGiven: number;    // In minor units
  totalMoneyReceived: number; // In minor units
  totalMoneyBorrowed: number; // In minor units
  totalMoneyRepaid: number;   // In minor units
  totalPurchases: number;     // In minor units
  totalPayments: number;      // In minor units
  totalReceivable: number;    // In minor units (> 0)
  totalPayable: number;       // In minor units (> 0)
  netBalance: number;         // In minor units: Positive = Receivable (person owes me), Negative = Payable (I owe person)
  entryCount: number;
}

export interface FinancePurchaseItem {
  id: string;
  purchaseId: string;
  name: string;
  quantity: number;
  unitPrice: number; // In minor units (paise)
  subtotal: number;  // In minor units (paise)
  currencyCode: CurrencyCode;
  notes?: string;
}

export interface FinancePurchase {
  id: string;
  projectId?: string | null; // null for personal everyday finance
  vendorId?: string | null;  // FK to FinancePerson
  title: string;
  subtotal: number;          // In minor units (paise)
  discountAmount: number;    // In minor units (paise)
  taxAmount: number;         // In minor units (paise)
  finalPayableAmount: number;// In minor units (paise): subtotal - discountAmount + taxAmount
  creditAdjustmentAmount?: number; // In minor units (paise): Credit notes, returns reducing invoice
  refundAmount: number;      // In minor units (paise): Legacy/backward-compat alias
  currencyCode: CurrencyCode;
  categoryId?: string | null;
  purchaseDate: number;
  dueDate?: number | null;
  status: PurchaseStatus;
  notes?: string;
  receiptUri?: string | null;
  createdAt: number;
  updatedAt: number;
  items?: FinancePurchaseItem[];
}

export interface FinancePayment {
  id: string;
  projectId?: string | null;
  purchaseId?: string | null;
  personId?: string | null;
  direction: 'outgoing' | 'incoming';
  amount: number; // In minor units, strictly positive
  currencyCode: CurrencyCode;
  paymentDate: number;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  referenceNo?: string | null;
  reversalOfId?: string | null; // If this payment is a reversal of an earlier payment
  reversalReason?: string | null;
  notes?: string;
  receiptUri?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface FinanceTransaction {
  id: string;
  projectId?: string | null;
  personId?: string | null;
  categoryId?: string | null;
  recurringRuleId?: string | null;
  title: string;
  description?: string;
  amount: number; // In minor units (paise)
  currencyCode: CurrencyCode;
  transactionDate: number;
  type: TransactionType;
  paymentMethod: PaymentMethod;
  fromAccount?: string | null;
  toAccount?: string | null;
  referenceNo?: string | null;
  receiptUri?: string | null;
  notes?: string;
  isVoid: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface FinanceLedgerEntry {
  id: string;
  personId: string;
  transactionId?: string | null;
  paymentId?: string | null;
  purchaseId?: string | null;
  direction: LedgerDirection;
  amount: number; // In minor units (paise)
  currencyCode: CurrencyCode;
  entryDate: number;
  description: string;
  isVoid: boolean;
  createdAt: number;
}

export interface FinanceReminder {
  id: string;
  projectId?: string | null;
  personId?: string | null;
  purchaseId?: string | null;
  transactionId?: string | null;
  recurringRuleId?: string | null;
  title: string;
  description?: string;
  amount?: number | null; // In minor units
  currencyCode: CurrencyCode;
  dueDate: number;
  reminderTime: number; // Exact timestamp for trigger
  type: ReminderType;
  repeatFrequency: RepeatFrequency;
  customIntervalDays?: number | null;
  status: ReminderStatus;
  isCompleted: boolean;
  completedAt?: number | null;
  snoozedUntil?: number | null;
  isNotificationEnabled: boolean;
  notificationId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface FinanceRecurringRule {
  id: string;
  projectId?: string | null;
  title: string;
  amount: number; // In minor units
  currencyCode: CurrencyCode;
  type: 'expense' | 'income' | 'payment' | 'reminder';
  categoryId?: string | null;
  personId?: string | null;
  paymentMethod?: PaymentMethod | null;
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
  intervalCount: number;
  startDate: number;
  endDate?: number | null;
  lastGeneratedAt?: number | null;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

// Derived Summaries
export interface DerivedPurchaseSummary {
  purchaseId: string;
  currencyCode: CurrencyCode;
  finalPayableAmount: number;        // Gross invoice amount
  creditAdjustmentAmount: number;    // Credit notes / returns reducing invoice liability
  adjustedPayableAmount: number;     // max(0, finalPayableAmount - creditAdjustmentAmount)
  totalOutgoingPaid: number;         // Valid outgoing payments made to vendor
  totalIncomingRefunds: number;      // Valid incoming cash refunds received from vendor
  netCashOutflow: number;            // totalOutgoingPaid - totalIncomingRefunds
  outstandingBalance: number;        // max(0, adjustedPayableAmount - totalOutgoingPaid)
  overpaidAdvanceAmount: number;     // max(0, totalOutgoingPaid - adjustedPayableAmount)
  status: PurchaseStatus;
  // Backward compatibility fields
  totalPaid: number;                 // Alias to totalOutgoingPaid
  totalRefunded: number;             // Alias to totalIncomingRefunds + creditAdjustmentAmount
  refundAmount?: number;             // Backward compatibility alias for creditAdjustmentAmount
}

export interface DerivedPersonLedgerSummary {
  personId: string;
  currencyCode: CurrencyCode;
  totalDebit: number;       // What they owe user (Receivable additions + Payable reductions)
  totalCredit: number;      // What user owes them (Payable additions + Receivable reductions)
  netBalance: number;       // totalDebit - totalCredit (>0: Net Receivable, <0: Net Payable)
  receivableBalance: number;// Math.max(0, netBalance)
  payableBalance: number;   // Math.max(0, -netBalance)
}

export interface DerivedCashFlowSummary {
  currencyCode: CurrencyCode;
  totalIncome: number;
  totalExpense: number;     // Direct expenses + purchase payments
  totalPurchases: number;   // Invoiced purchases
  totalMoneyGiven: number;  // Loans given (receivable assets)
  totalMoneyReceived: number; // Loan repayments received
  totalMoneyBorrowed: number;// Borrowed liabilities
  totalMoneyRepaid: number;  // Borrowing repayments
  totalOutstandingReceivables: number;
  totalOutstandingPayables: number;
  netCashFlow: number;      // Cash in - Cash out
}

// ==========================================
// PHASE 6: DASHBOARD, ANALYTICS & REPORTS
// ==========================================

export type FinanceReportType =
  | 'income'
  | 'expense'
  | 'purchase'
  | 'payment'
  | 'outstanding_payables'
  | 'outstanding_receivables'
  | 'person_ledger'
  | 'vendor_purchases'
  | 'cash_flow'
  | 'category_expenses';

export interface FinancialDashboardData {
  currencyCode: CurrencyCode;
  totalIncome: number;
  totalDirectExpenses: number;
  totalPurchaseValue: number;
  totalPurchasePayments: number;
  totalMoneyGiven: number;
  totalMoneyReceived: number;
  totalReceivables: number;
  totalPayables: number;
  outstandingPurchases: number;
  netCashFlow: number;
  upcomingPayments: number;
  overduePayments: number;
  upcomingReceivables: number;
  overdueReceivables: number;
}

export interface MonthlyCashFlowPoint {
  monthKey: string;     // e.g. '2026-01'
  monthLabel: string;   // e.g. 'Jan 26'
  year: number;
  month: number;        // 0-11
  inflow: number;
  outflow: number;
  net: number;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  amount: number;
  percentage: number;
  count: number;
  color?: string;
}

export interface PaymentMethodBreakdownItem {
  method: PaymentMethod;
  amount: number;
  count: number;
  percentage: number;
}

export interface TopEntityItem {
  id: string;
  name: string;
  amount: number;
  subtext?: string;
}

export interface FinancialAnalyticsData {
  incomeVsExpense: {
    income: number;
    expense: number;
    net: number;
  };
  monthlyTrend: MonthlyCashFlowPoint[];
  expenseCategories: CategoryBreakdownItem[];
  purchaseCategories: CategoryBreakdownItem[];
  paymentMethods: PaymentMethodBreakdownItem[];
  receivableVsPayable: {
    receivable: number;
    payable: number;
    net: number;
  };
  topExpenseCategories: CategoryBreakdownItem[];
  topVendors: TopEntityItem[];
  topDebtors: TopEntityItem[];
  topCreditors: TopEntityItem[];
}

export interface FinanceReportFilter {
  projectId?: string | null;
  currencyCode: CurrencyCode;
  startDate?: number;
  endDate?: number;
  categoryId?: string;
  personId?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface FinanceReportResult<TRow = any> {
  reportType: FinanceReportType;
  title: string;
  currencyCode: CurrencyCode;
  startDate?: number;
  endDate?: number;
  generatedAt: number;
  rows: TRow[];
  summary: Record<string, number | string>;
}
