import {
  FinanceCategory,
  FinancePerson,
  FinancePurchase,
  FinancePurchaseItem,
  FinancePayment,
  FinanceTransaction,
  FinanceLedgerEntry,
  FinanceReminder,
  FinanceRecurringRule,
  ReminderStatus,
  ValidDbReminderType,
  VALID_DB_REMINDER_TYPES,
} from '../../types/finance';

export { ValidDbReminderType, VALID_DB_REMINDER_TYPES };

/**
 * Validates whether a given value is one of the 5 SQLite-enforced canonical reminder types.
 */
export function isValidReminderType(type: unknown): type is ValidDbReminderType {
  return typeof type === 'string' && VALID_DB_REMINDER_TYPES.includes(type as ValidDbReminderType);
}

/**
 * Normalizes any valid UI reminder type or alias to a canonical SQLite DB enum value.
 *
 * Valid database enums enforced by SQLite CHECK constraint:
 * - 'payment_due'
 * - 'money_collection'
 * - 'bill_payment'
 * - 'purchase_followup'
 * - 'custom'
 *
 * Rejects with a clear descriptive validation error:
 * - Localized strings (e.g. Gujarati "બિલ ચુકવણી", Hindi "बिल भुगतान")
 * - English display labels (e.g. "Bill Payment", "Collect Money")
 * - Unrelated fields (category names, recurrence frequencies, payment methods, purchase titles)
 * - Empty, undefined, or unrecognized strings
 */
export function normalizeReminderType(type: unknown): ValidDbReminderType {
  if (typeof type !== 'string' || !type.trim()) {
    throw new Error(
      `Invalid reminder type: expected non-empty string, received ${JSON.stringify(type)}. Supported types: ${VALID_DB_REMINDER_TYPES.join(', ')}`
    );
  }

  const normalized = type.trim().toLowerCase();

  switch (normalized) {
    // Canonical SQLite DB types
    case 'payment_due':
      return 'payment_due';
    case 'money_collection':
      return 'money_collection';
    case 'bill_payment':
      return 'bill_payment';
    case 'purchase_followup':
      return 'purchase_followup';
    case 'custom':
      return 'custom';

    // Supported UI aliases
    case 'pay_person':
    case 'loan_repayment':
      return 'payment_due';

    case 'collect_money':
    case 'income_reminder':
      return 'money_collection';

    case 'purchase_payment':
      return 'purchase_followup';

    case 'expense_reminder':
      return 'bill_payment';

    default:
      throw new Error(
        `Invalid reminder type: "${type}". Supported types: ${VALID_DB_REMINDER_TYPES.join(', ')}`
      );
  }
}

export function mapCategoryRow(row: any): FinanceCategory {
  return {
    id: String(row.id),
    name: String(row.name),
    nameKey: row.name_key ? String(row.name_key) : undefined,
    icon: row.icon ? String(row.icon) : 'Tag',
    color: row.color ? String(row.color) : '#6366F1',
    type: row.type === 'income' || row.type === 'expense' ? row.type : 'both',
    isCustom: Boolean(row.is_custom),
    createdAt: Number(row.created_at) || Date.now(),
  };
}

export function mapPersonRow(row: any): FinancePerson {
  return {
    id: String(row.id),
    name: String(row.name),
    phone: row.phone ? String(row.phone) : undefined,
    email: row.email ? String(row.email) : undefined,
    address: row.address ? String(row.address) : undefined,
    role: row.role || 'other',
    currencyPreference: row.currency_preference ? String(row.currency_preference) : 'INR',
    isActive: row.is_active !== undefined ? Boolean(row.is_active) : true,
    notes: row.notes ? String(row.notes) : '',
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

export function mapPurchaseRow(row: any): FinancePurchase {
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    vendorId: row.vendor_id ? String(row.vendor_id) : null,
    title: String(row.title),
    subtotal: Number(row.subtotal) || 0,
    discountAmount: Number(row.discount_amount) || 0,
    taxAmount: Number(row.tax_amount) || 0,
    finalPayableAmount: Number(row.final_payable_amount) || 0,
    creditAdjustmentAmount: Number(row.credit_adjustment_amount ?? row.refund_amount) || 0,
    refundAmount: Number(row.refund_amount ?? row.credit_adjustment_amount) || 0,
    currencyCode: row.currency_code ? String(row.currency_code) : 'INR',
    categoryId: row.category_id ? String(row.category_id) : null,
    purchaseDate: Number(row.purchase_date) || Date.now(),
    dueDate: row.due_date ? Number(row.due_date) : null,
    status: row.status || 'unpaid',
    notes: row.notes ? String(row.notes) : '',
    receiptUri: row.receipt_uri ? String(row.receipt_uri) : null,
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

export function mapPurchaseItemRow(row: any): FinancePurchaseItem {
  return {
    id: String(row.id),
    purchaseId: String(row.purchase_id),
    name: String(row.name),
    quantity: Number(row.quantity) || 1,
    unitPrice: Number(row.unit_price) || 0,
    subtotal: Number(row.subtotal) || 0,
    currencyCode: row.currency_code ? String(row.currency_code) : 'INR',
    notes: row.notes ? String(row.notes) : undefined,
  };
}

export function mapPaymentRow(row: any): FinancePayment {
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    purchaseId: row.purchase_id ? String(row.purchase_id) : null,
    personId: row.person_id ? String(row.person_id) : null,
    direction: row.direction === 'incoming' ? 'incoming' : 'outgoing',
    amount: Number(row.amount) || 0,
    currencyCode: row.currency_code ? String(row.currency_code) : 'INR',
    paymentDate: Number(row.payment_date) || Date.now(),
    paymentMethod: row.payment_method || 'other',
    status: row.status || 'valid',
    referenceNo: row.reference_no ? String(row.reference_no) : null,
    reversalOfId: row.reversal_of_id ? String(row.reversal_of_id) : null,
    reversalReason: row.reversal_reason ? String(row.reversal_reason) : null,
    notes: row.notes ? String(row.notes) : '',
    receiptUri: row.receipt_uri ? String(row.receipt_uri) : null,
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

export function mapTransactionRow(row: any): FinanceTransaction {
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    personId: row.person_id ? String(row.person_id) : null,
    categoryId: row.category_id ? String(row.category_id) : null,
    recurringRuleId: row.recurring_rule_id ? String(row.recurring_rule_id) : null,
    title: String(row.title),
    description: row.description ? String(row.description) : '',
    amount: Number(row.amount) || 0,
    currencyCode: row.currency_code ? String(row.currency_code) : 'INR',
    transactionDate: Number(row.transaction_date) || Date.now(),
    type: row.type || 'expense',
    paymentMethod: row.payment_method || 'other',
    fromAccount: row.from_account ? String(row.from_account) : null,
    toAccount: row.to_account ? String(row.to_account) : null,
    referenceNo: row.reference_no ? String(row.reference_no) : null,
    receiptUri: row.receipt_uri ? String(row.receipt_uri) : null,
    notes: row.notes ? String(row.notes) : '',
    isVoid: Boolean(row.is_void),
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

export function mapLedgerEntryRow(row: any): FinanceLedgerEntry {
  return {
    id: String(row.id),
    personId: String(row.person_id),
    transactionId: row.transaction_id ? String(row.transaction_id) : null,
    paymentId: row.payment_id ? String(row.payment_id) : null,
    purchaseId: row.purchase_id ? String(row.purchase_id) : null,
    direction: row.direction === 'credit' ? 'credit' : 'debit',
    amount: Number(row.amount) || 0,
    currencyCode: row.currency_code ? String(row.currency_code) : 'INR',
    entryDate: Number(row.entry_date) || Date.now(),
    description: String(row.description),
    isVoid: Boolean(row.is_void),
    createdAt: Number(row.created_at) || Date.now(),
  };
}

export function mapReminderRow(row: any): FinanceReminder {
  const isCompleted = Boolean(row.is_completed);
  let status: ReminderStatus = (row.status as ReminderStatus) || (isCompleted ? 'completed' : 'upcoming');
  const now = Date.now();
  const snoozedUntil = row.snoozed_until ? Number(row.snoozed_until) : null;
  const dueDate = Number(row.due_date) || now;

  // Derive dynamic status if not explicitly completed or cancelled
  if (status !== 'completed' && status !== 'cancelled' && !isCompleted) {
    if (snoozedUntil && snoozedUntil > now) {
      status = 'snoozed';
    } else if (dueDate < now) {
      status = 'overdue';
    } else {
      status = 'upcoming';
    }
  }

  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    personId: row.person_id ? String(row.person_id) : null,
    purchaseId: row.purchase_id ? String(row.purchase_id) : null,
    transactionId: row.transaction_id ? String(row.transaction_id) : null,
    recurringRuleId: row.recurring_rule_id ? String(row.recurring_rule_id) : null,
    title: String(row.title),
    description: row.description ? String(row.description) : '',
    amount: row.amount !== null && row.amount !== undefined ? Number(row.amount) : null,
    currencyCode: row.currency_code ? String(row.currency_code) : 'INR',
    dueDate,
    reminderTime: Number(row.reminder_time) || dueDate,
    type: (() => {
      try {
        return normalizeReminderType(row.type || 'custom');
      } catch {
        return 'custom' as ValidDbReminderType;
      }
    })(),
    repeatFrequency: row.repeat_frequency || 'none',
    customIntervalDays: row.custom_interval_days ? Number(row.custom_interval_days) : null,
    status,
    isCompleted,
    completedAt: row.completed_at ? Number(row.completed_at) : null,
    snoozedUntil,
    isNotificationEnabled: row.is_notification_enabled !== undefined ? Boolean(row.is_notification_enabled) : true,
    notificationId: row.notification_id ? String(row.notification_id) : null,
    createdAt: Number(row.created_at) || now,
    updatedAt: Number(row.updated_at) || now,
  };
}

export function mapRecurringRuleRow(row: any): FinanceRecurringRule {
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    title: String(row.title),
    amount: Number(row.amount) || 0,
    currencyCode: row.currency_code ? String(row.currency_code) : 'INR',
    type: row.type || 'expense',
    categoryId: row.category_id ? String(row.category_id) : null,
    personId: row.person_id ? String(row.person_id) : null,
    paymentMethod: row.payment_method || null,
    frequency: row.frequency || 'monthly',
    intervalCount: Number(row.interval_count) || 1,
    startDate: Number(row.start_date) || Date.now(),
    endDate: row.end_date ? Number(row.end_date) : null,
    lastGeneratedAt: row.last_generated_at ? Number(row.last_generated_at) : null,
    isActive: Boolean(row.is_active),
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}
