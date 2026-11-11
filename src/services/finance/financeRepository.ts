import { getDatabase } from '../workspace/database';
import {
  CurrencyCode,
  FinanceCategory,
  FinanceTransaction,
  FinancePurchase,
  FinancePurchaseItem,
  FinancePayment,
  FinancePerson,
  FinanceLedgerEntry,
  FinanceReminder,
  ReminderType,
  ReminderStatus,
  RepeatFrequency,
  SnoozeOption,
  TransactionType,
  PaymentMethod,
  PaymentStatus,
  PurchaseStatus,
  PersonRole,
  DerivedCashFlowSummary,
  DerivedPurchaseSummary,
  PersonLedgerSummary,
} from '../../types/finance';
import { DEFAULT_CURRENCY } from '../../utils/currencyUtils';
import {
  mapCategoryRow,
  mapPersonRow,
  mapPurchaseRow,
  mapPurchaseItemRow,
  mapPaymentRow,
  mapTransactionRow,
  mapLedgerEntryRow,
  mapReminderRow,
  normalizeReminderType,
} from './financeMappers';
import { NotificationService } from './notificationService';
import { calculateNextOccurrence, calculateSnoozeDate } from '../../utils/reminderDateUtils';

const generateId = (): string => {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
};

// ================= Input & Filter Interfaces =================

export interface CreateTransactionInput {
  projectId?: string | null;
  personId?: string | null;
  categoryId?: string | null;
  recurringRuleId?: string | null;
  title: string;
  description?: string;
  amount: number; // in minor units (paise)
  currencyCode?: CurrencyCode;
  transactionDate?: number;
  type: TransactionType;
  paymentMethod: PaymentMethod;
  fromAccount?: string | null;
  toAccount?: string | null;
  referenceNo?: string | null;
  receiptUri?: string | null;
  notes?: string;
}

export interface UpdateTransactionInput {
  title?: string;
  description?: string;
  amount?: number;
  currencyCode?: CurrencyCode;
  transactionDate?: number;
  type?: TransactionType;
  paymentMethod?: PaymentMethod;
  fromAccount?: string | null;
  toAccount?: string | null;
  referenceNo?: string | null;
  receiptUri?: string | null;
  notes?: string;
  categoryId?: string | null;
  personId?: string | null;
}

export interface TransactionFilter {
  projectId?: string | null;
  includeAllProjects?: boolean;
  type?: TransactionType;
  currencyCode?: CurrencyCode;
  startDate?: number;
  endDate?: number;
  personId?: string;
  categoryId?: string;
  includeVoid?: boolean;
}

export interface CreatePurchaseItemInput {
  name: string;
  quantity: number;
  unitPrice: number; // in minor units
  notes?: string;
}

export interface CreatePurchaseInput {
  projectId?: string | null;
  vendorId?: string | null;
  title: string;
  items: CreatePurchaseItemInput[];
  discountAmount?: number; // in minor units
  taxAmount?: number;      // in minor units
  currencyCode?: CurrencyCode;
  categoryId?: string | null;
  purchaseDate?: number;
  dueDate?: number | null;
  notes?: string;
  receiptUri?: string | null;
  initialPayments?: {
    amount: number;
    paymentMethod: PaymentMethod;
    paymentDate?: number;
    referenceNo?: string;
    notes?: string;
  }[];
}

export interface UpdatePurchaseInput {
  title?: string;
  discountAmount?: number;
  taxAmount?: number;
  vendorId?: string | null;
  categoryId?: string | null;
  dueDate?: number | null;
  notes?: string;
  receiptUri?: string | null;
}

export interface PurchaseFilter {
  projectId?: string | null;
  includeAllProjects?: boolean;
  status?: PurchaseStatus;
  currencyCode?: CurrencyCode;
  vendorId?: string;
  categoryId?: string;
  startDate?: number;
  endDate?: number;
}

export interface RecordPaymentInput {
  projectId?: string | null;
  purchaseId?: string | null;
  personId?: string | null;
  direction?: 'outgoing' | 'incoming';
  amount: number; // in minor units, strictly > 0
  currencyCode?: CurrencyCode;
  paymentDate?: number;
  paymentMethod: PaymentMethod;
  referenceNo?: string | null;
  notes?: string;
  receiptUri?: string | null;
  allowAdvance?: boolean; // if true, allows payment exceeding outstanding balance
}

export interface EditPaymentInput {
  amount?: number; // in minor units, strictly > 0
  paymentMethod?: PaymentMethod;
  paymentDate?: number;
  referenceNo?: string | null;
  notes?: string;
  receiptUri?: string | null;
  allowAdvance?: boolean;
}

export interface PaymentFilter {
  projectId?: string | null;
  includeAllProjects?: boolean;
  purchaseId?: string;
  personId?: string;
  status?: PaymentStatus;
  currencyCode?: CurrencyCode;
  startDate?: number;
  endDate?: number;
}

export interface CreatePersonInput {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  role: PersonRole;
  currencyPreference?: CurrencyCode;
  isActive?: boolean;
  notes?: string;
}

export interface UpdatePersonInput {
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  role?: PersonRole;
  currencyPreference?: CurrencyCode;
  isActive?: boolean;
  notes?: string;
}

export interface PersonFilter {
  role?: PersonRole;
  includeInactive?: boolean;
  search?: string;
}

export interface LedgerFilter {
  personId?: string;
  currencyCode?: CurrencyCode;
  startDate?: number;
  endDate?: number;
  includeVoid?: boolean;
}

export interface CreateReminderInput {
  projectId?: string | null;
  personId?: string | null;
  purchaseId?: string | null;
  transactionId?: string | null;
  recurringRuleId?: string | null;
  title: string;
  description?: string;
  amount?: number | null; // in minor units
  currencyCode?: CurrencyCode;
  dueDate: number;
  reminderTime?: number;
  type: ReminderType;
  repeatFrequency?: RepeatFrequency;
  customIntervalDays?: number | null;
  isNotificationEnabled?: boolean;
}

export interface UpdateReminderInput {
  title?: string;
  description?: string;
  amount?: number | null;
  currencyCode?: CurrencyCode;
  dueDate?: number;
  reminderTime?: number;
  type?: ReminderType;
  repeatFrequency?: RepeatFrequency;
  customIntervalDays?: number | null;
  personId?: string | null;
  purchaseId?: string | null;
  isNotificationEnabled?: boolean;
}

export interface ReminderFilter {
  projectId?: string | null;
  includeAllProjects?: boolean;
  status?: ReminderStatus | 'active'; // 'active' = upcoming, snoozed, overdue
  type?: ReminderType;
  personId?: string;
  purchaseId?: string;
  startDate?: number;
  endDate?: number;
}

// ================= Repository Implementation =================

export class FinanceRepository {
  // ================= Categories =================
  static async getCategories(): Promise<FinanceCategory[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<any>(
      'SELECT * FROM finance_categories ORDER BY is_custom ASC, name ASC;'
    );
    return rows.map(mapCategoryRow);
  }

  static async getCategoryById(id: string): Promise<FinanceCategory | null> {
    const db = await getDatabase();
    const r = await db.getFirstAsync<any>(
      'SELECT * FROM finance_categories WHERE id = ?;',
      id
    );
    return r ? mapCategoryRow(r) : null;
  }

  static async createCategory(input: {
    name: string;
    icon?: string;
    color?: string;
    type: 'expense' | 'income' | 'both';
  }): Promise<FinanceCategory> {
    const db = await getDatabase();
    const id = 'cat_' + generateId();
    const now = Date.now();
    const icon = input.icon || 'Tag';
    const color = input.color || '#6366F1';

    await db.runAsync(
      `INSERT INTO finance_categories (id, name, name_key, icon, color, type, is_custom, created_at)
       VALUES (?, ?, NULL, ?, ?, ?, 1, ?);`,
      id,
      input.name.trim(),
      icon,
      color,
      input.type,
      now
    );

    return {
      id,
      name: input.name.trim(),
      icon,
      color,
      type: input.type,
      isCustom: true,
      createdAt: now,
    };
  }

  // ================= People & Vendors =================
  static async getPeople(filterOrRole?: PersonRole | PersonFilter): Promise<FinancePerson[]> {
    const db = await getDatabase();
    const whereClauses: string[] = [];
    const params: any[] = [];

    let role: PersonRole | undefined;
    let includeInactive = false;
    let search: string | undefined;

    if (typeof filterOrRole === 'string') {
      role = filterOrRole;
    } else if (filterOrRole && typeof filterOrRole === 'object') {
      role = filterOrRole.role;
      includeInactive = Boolean(filterOrRole.includeInactive);
      search = filterOrRole.search?.trim();
    }

    if (!includeInactive) {
      whereClauses.push('(is_active = 1 OR is_active IS NULL)');
    }
    if (role) {
      whereClauses.push('role = ?');
      params.push(role);
    }
    if (search) {
      whereClauses.push('(name LIKE ? OR phone LIKE ? OR email LIKE ?)');
      const s = `%${search}%`;
      params.push(s, s, s);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const query = `SELECT * FROM finance_people ${whereSql} ORDER BY is_active DESC, name ASC;`;
    const rows = await db.getAllAsync<any>(query, ...params);
    return rows.map(mapPersonRow);
  }

  static async getPersonById(id: string): Promise<FinancePerson | null> {
    const db = await getDatabase();
    const r = await db.getFirstAsync<any>(
      'SELECT * FROM finance_people WHERE id = ?;',
      id
    );
    return r ? mapPersonRow(r) : null;
  }

  static async createPerson(input: CreatePersonInput): Promise<FinancePerson> {
    const db = await getDatabase();
    const id = 'person_' + generateId();
    const now = Date.now();
    const currency = input.currencyPreference || DEFAULT_CURRENCY;

    await db.runAsync(
      `INSERT INTO finance_people (
        id, name, phone, email, address, role, currency_preference, is_active, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?);`,
      id,
      input.name.trim(),
      input.phone || null,
      input.email || null,
      input.address || '',
      input.role,
      currency,
      input.notes || '',
      now,
      now
    );

    return {
      id,
      name: input.name.trim(),
      phone: input.phone,
      email: input.email,
      address: input.address,
      role: input.role,
      currencyPreference: currency,
      isActive: true,
      notes: input.notes || '',
      createdAt: now,
      updatedAt: now,
    };
  }

  static async updatePerson(id: string, input: UpdatePersonInput): Promise<FinancePerson | null> {
    const db = await getDatabase();
    const existing = await this.getPersonById(id);
    if (!existing) return null;

    const now = Date.now();
    const name = input.name !== undefined ? input.name.trim() : existing.name;
    const phone = input.phone !== undefined ? (input.phone ? input.phone.trim() : null) : existing.phone;
    const email = input.email !== undefined ? (input.email ? input.email.trim() : null) : existing.email;
    const address = input.address !== undefined ? (input.address ? input.address.trim() : '') : (existing.address || '');
    const role = input.role !== undefined ? input.role : existing.role;
    const currencyPreference = input.currencyPreference !== undefined ? input.currencyPreference : (existing.currencyPreference || DEFAULT_CURRENCY);
    const isActive = input.isActive !== undefined ? (input.isActive ? 1 : 0) : (existing.isActive ? 1 : 0);
    const notes = input.notes !== undefined ? input.notes.trim() : existing.notes;

    await db.runAsync(
      `UPDATE finance_people
       SET name = ?, phone = ?, email = ?, address = ?, role = ?,
           currency_preference = ?, is_active = ?, notes = ?, updated_at = ?
       WHERE id = ?;`,
      name,
      phone ?? null,
      email ?? null,
      address,
      role,
      currencyPreference,
      isActive,
      notes ?? '',
      now,
      id
    );

    return {
      ...existing,
      name,
      phone: phone || undefined,
      email: email || undefined,
      address: address || undefined,
      role,
      currencyPreference,
      isActive: Boolean(isActive),
      notes,
      updatedAt: now,
    };
  }

  static async deletePerson(id: string, softDelete = true): Promise<boolean> {
    const db = await getDatabase();
    const existing = await this.getPersonById(id);
    if (!existing) return false;

    const now = Date.now();
    if (softDelete) {
      await db.runAsync(
        'UPDATE finance_people SET is_active = 0, updated_at = ? WHERE id = ?;',
        now,
        id
      );
      return true;
    } else {
      await db.runAsync('DELETE FROM finance_people WHERE id = ?;', id);
      return true;
    }
  }

  static async getPersonLedgerSummary(
    personId: string,
    specificCurrency?: CurrencyCode
  ): Promise<PersonLedgerSummary[]> {
    const db = await getDatabase();
    const person = await this.getPersonById(personId);
    if (!person) throw new Error(`Person ${personId} not found`);

    // 1. Find all currencies associated with this person's ledger
    const currencyRows = await db.getAllAsync<{ currency_code: string }>(
      'SELECT DISTINCT currency_code FROM finance_ledger_entries WHERE person_id = ?;',
      personId
    );
    const currencies = new Set<string>();
    currencyRows.forEach((r) => currencies.add(r.currency_code));
    if (person.currencyPreference) {
      currencies.add(person.currencyPreference);
    }
    if (currencies.size === 0) {
      currencies.add(DEFAULT_CURRENCY);
    }

    const targetCurrencies = specificCurrency ? [specificCurrency] : Array.from(currencies);
    const summaries: PersonLedgerSummary[] = [];

    for (const currency of targetCurrencies) {
      // Ledger Debits and Credits
      const ledgerRows = await db.getAllAsync<{ direction: string; total: number; cnt: number }>(
        `SELECT direction, SUM(amount) as total, COUNT(*) as cnt
         FROM finance_ledger_entries
         WHERE person_id = ? AND currency_code = ? AND is_void = 0
         GROUP BY direction;`,
        personId,
        currency
      );

      let totalDebit = 0;
      let totalCredit = 0;
      let entryCount = 0;

      ledgerRows.forEach((r) => {
        entryCount += r.cnt;
        if (r.direction === 'debit') {
          totalDebit += r.total;
        } else if (r.direction === 'credit') {
          totalCredit += r.total;
        }
      });

      // Canonical Net Balance = totalDebit - totalCredit
      // Positive (> 0): Receivable (Person owes me)
      // Negative (< 0): Payable (I owe person)
      const netBalance = totalDebit - totalCredit;
      const totalReceivable = Math.max(0, netBalance);
      const totalPayable = Math.max(0, -netBalance);

      // Detailed transaction breakdowns
      const txRows = await db.getAllAsync<{ type: string; total: number }>(
        `SELECT type, SUM(amount) as total
         FROM finance_transactions
         WHERE person_id = ? AND currency_code = ? AND is_void = 0
         GROUP BY type;`,
        personId,
        currency
      );

      let totalMoneyGiven = 0;
      let totalMoneyReceived = 0;
      let totalMoneyBorrowed = 0;

      txRows.forEach((r) => {
        if (r.type === 'money_given' || r.type === 'receivable') {
          totalMoneyGiven += r.total;
        } else if (r.type === 'money_received') {
          totalMoneyReceived += r.total;
        } else if (r.type === 'payable') {
          totalMoneyBorrowed += r.total;
        }
      });

      // Payments made or received with this person
      const payRows = await db.getAllAsync<{ direction: string; total: number }>(
        `SELECT direction, SUM(amount) as total
         FROM finance_payments
         WHERE person_id = ? AND currency_code = ? AND status = 'valid'
         GROUP BY direction;`,
        personId,
        currency
      );

      let totalPayments = 0;
      let totalMoneyRepaid = 0;

      payRows.forEach((r) => {
        if (r.direction === 'outgoing') {
          totalPayments += r.total;
          totalMoneyRepaid += r.total;
        } else if (r.direction === 'incoming') {
          totalMoneyReceived += r.total;
        }
      });

      // Invoiced purchases from vendor
      const purchRow = await db.getFirstAsync<{ total: number | null }>(
        `SELECT SUM(final_payable_amount) as total
         FROM finance_purchases
         WHERE vendor_id = ? AND currency_code = ? AND status != 'cancelled';`,
        personId,
        currency
      );
      const totalPurchases = purchRow?.total ?? 0;

      summaries.push({
        personId,
        personName: person.name,
        role: person.role,
        currencyCode: currency,
        totalMoneyGiven,
        totalMoneyReceived,
        totalMoneyBorrowed,
        totalMoneyRepaid,
        totalPurchases,
        totalPayments,
        totalReceivable,
        totalPayable,
        netBalance,
        entryCount,
      });
    }

    return summaries;
  }

  static async getAllPeopleSummaries(
    currencyCode: CurrencyCode = DEFAULT_CURRENCY
  ): Promise<Record<string, PersonLedgerSummary>> {
    const people = await this.getPeople();
    const result: Record<string, PersonLedgerSummary> = {};
    for (const p of people) {
      const curr = currencyCode || p.currencyPreference || DEFAULT_CURRENCY;
      const summaries = await this.getPersonLedgerSummary(p.id, curr);
      if (summaries.length > 0) {
        result[p.id] = summaries[0];
      }
    }
    return result;
  }

  static async getPersonLedgerEntries(
    personId: string,
    filter?: LedgerFilter
  ): Promise<FinanceLedgerEntry[]> {
    const db = await getDatabase();
    const whereClauses: string[] = ['person_id = ?'];
    const params: any[] = [personId];

    if (!filter?.includeVoid) {
      whereClauses.push('is_void = 0');
    }
    if (filter?.currencyCode) {
      whereClauses.push('currency_code = ?');
      params.push(filter.currencyCode);
    }
    if (filter?.startDate) {
      whereClauses.push('entry_date >= ?');
      params.push(filter.startDate);
    }
    if (filter?.endDate) {
      whereClauses.push('entry_date <= ?');
      params.push(filter.endDate);
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;
    const query = `SELECT * FROM finance_ledger_entries ${whereSql} ORDER BY entry_date DESC, created_at DESC;`;

    const rows = await db.getAllAsync<any>(query, ...params);
    return rows.map(mapLedgerEntryRow);
  }

  static async recordMoneyGiven(input: {
    personId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    currencyCode?: CurrencyCode;
    transactionDate?: number;
    notes?: string;
    referenceNo?: string;
    projectId?: string | null;
    receiptUri?: string | null;
  }): Promise<FinanceTransaction> {
    return this.createTransaction({
      personId: input.personId,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      currencyCode: input.currencyCode,
      transactionDate: input.transactionDate,
      notes: input.notes,
      referenceNo: input.referenceNo,
      projectId: input.projectId,
      receiptUri: input.receiptUri,
      title: input.notes || 'Money Given',
      type: 'money_given',
    });
  }

  static async recordMoneyReceived(input: {
    personId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    currencyCode?: CurrencyCode;
    transactionDate?: number;
    notes?: string;
    referenceNo?: string;
    projectId?: string | null;
    receiptUri?: string | null;
  }): Promise<FinanceTransaction> {
    return this.createTransaction({
      personId: input.personId,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      currencyCode: input.currencyCode,
      transactionDate: input.transactionDate,
      notes: input.notes,
      referenceNo: input.referenceNo,
      projectId: input.projectId,
      receiptUri: input.receiptUri,
      title: input.notes || 'Money Received',
      type: 'money_received',
    });
  }

  static async recordBorrowing(input: {
    personId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    currencyCode?: CurrencyCode;
    transactionDate?: number;
    notes?: string;
    referenceNo?: string;
    projectId?: string | null;
    receiptUri?: string | null;
  }): Promise<FinanceTransaction> {
    return this.createTransaction({
      personId: input.personId,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      currencyCode: input.currencyCode,
      transactionDate: input.transactionDate,
      notes: input.notes,
      referenceNo: input.referenceNo,
      projectId: input.projectId,
      receiptUri: input.receiptUri,
      title: input.notes || 'Money Borrowed',
      type: 'payable',
    });
  }

  static async recordLoanRepayment(input: {
    personId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    currencyCode?: CurrencyCode;
    paymentDate?: number;
    notes?: string;
    referenceNo?: string;
    projectId?: string | null;
    receiptUri?: string | null;
  }): Promise<FinancePayment> {
    return this.recordPayment({
      personId: input.personId,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      currencyCode: input.currencyCode,
      paymentDate: input.paymentDate,
      notes: input.notes || 'Loan Repayment',
      referenceNo: input.referenceNo,
      projectId: input.projectId,
      receiptUri: input.receiptUri,
      direction: 'outgoing',
    });
  }

  static async recordRepaymentReceived(input: {
    personId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    currencyCode?: CurrencyCode;
    paymentDate?: number;
    notes?: string;
    referenceNo?: string;
    projectId?: string | null;
    receiptUri?: string | null;
  }): Promise<FinancePayment> {
    return this.recordPayment({
      personId: input.personId,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      currencyCode: input.currencyCode,
      paymentDate: input.paymentDate,
      notes: input.notes || 'Repayment Received',
      referenceNo: input.referenceNo,
      projectId: input.projectId,
      receiptUri: input.receiptUri,
      direction: 'incoming',
    });
  }

  static async recordVendorRefund(input: {
    purchaseId: string;
    personId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    currencyCode?: CurrencyCode;
    paymentDate?: number;
    notes?: string;
    referenceNo?: string;
  }): Promise<FinancePayment> {
    if (input.amount <= 0) {
      throw new Error('Refund amount must be strictly positive');
    }
    const db = await getDatabase();
    const now = Date.now();
    const paymentId = 'pay_' + generateId();
    const currency = input.currencyCode || DEFAULT_CURRENCY;
    const paymentDate = input.paymentDate || now;

    await db.withTransactionAsync(async () => {
      // 1. Record incoming payment from vendor
      await db.runAsync(
        `INSERT INTO finance_payments (
          id, project_id, purchase_id, person_id, direction, amount, currency_code,
          payment_date, payment_method, status, reference_no, notes, created_at, updated_at
        ) VALUES (?, NULL, ?, ?, 'incoming', ?, ?, ?, ?, 'valid', ?, ?, ?, ?);`,
        paymentId,
        input.purchaseId,
        input.personId,
        input.amount,
        currency,
        paymentDate,
        input.paymentMethod,
        input.referenceNo ?? null,
        input.notes || 'Vendor cash refund',
        now,
        now
      );

      // 2. Check if the vendor is currently holding an advance balance on this purchase.
      // If so, this refund returns that advance, settling the advance receivable (CREDIT).
      // If there is no advance (such as when purchase is partially or fully paid without overpayment),
      // a cash refund does NOT create a debt owed to the vendor.
      if (input.personId) {
        const purchRow = await db.getFirstAsync<{
          final_payable_amount: number;
          credit_adjustment_amount?: number;
          refund_amount: number;
        }>(
          'SELECT final_payable_amount, credit_adjustment_amount, refund_amount FROM finance_purchases WHERE id = ?;',
          input.purchaseId
        );

        const outRow = await db.getFirstAsync<{ total: number | null }>(
          "SELECT SUM(amount) as total FROM finance_payments WHERE purchase_id = ? AND status = 'valid' AND direction = 'outgoing';",
          input.purchaseId
        );
        const inRow = await db.getFirstAsync<{ total: number | null }>(
          "SELECT SUM(amount) as total FROM finance_payments WHERE purchase_id = ? AND status = 'valid' AND direction = 'incoming' AND id != ?;",
          input.purchaseId,
          paymentId
        );

        const validOutgoingPaid = outRow?.total ?? 0;
        const priorIncomingRefunds = inRow?.total ?? 0;
        const creditAdj = purchRow?.credit_adjustment_amount ?? purchRow?.refund_amount ?? 0;
        const adjustedPayable = Math.max(0, (purchRow?.final_payable_amount ?? 0) - creditAdj);

        // Advance held by vendor on this purchase prior to this refund
        const grossAdvance = Math.max(0, validOutgoingPaid - adjustedPayable);
        const remainingAdvance = Math.max(0, grossAdvance - priorIncomingRefunds);

        const advanceSettlement = Math.min(input.amount, remainingAdvance);
        if (advanceSettlement > 0) {
          await db.runAsync(
            `INSERT INTO finance_ledger_entries (
              id, person_id, transaction_id, payment_id, purchase_id,
              direction, amount, currency_code, entry_date, description, is_void, created_at
            ) VALUES (?, ?, NULL, ?, ?, 'credit', ?, ?, ?, ?, 0, ?);`,
            generateId(),
            input.personId,
            paymentId,
            input.purchaseId,
            advanceSettlement,
            currency,
            paymentDate,
            input.notes || 'Vendor advance refund returned',
            now
          );
        }
      }

      // 3. Re-derive purchase status and metrics (cash refunds do NOT modify credit adjustments)
      await FinanceRepository.syncPurchaseStatus(db, input.purchaseId, now);
    });

    return {
      id: paymentId,
      projectId: null,
      purchaseId: input.purchaseId,
      personId: input.personId,
      direction: 'incoming',
      amount: input.amount,
      currencyCode: currency,
      paymentDate,
      paymentMethod: input.paymentMethod,
      status: 'valid',
      referenceNo: input.referenceNo ?? null,
      notes: input.notes || 'Vendor cash refund',
      createdAt: now,
      updatedAt: now,
    };
  }

  static async recordPurchaseCredit(input: {
    purchaseId: string;
    personId?: string;
    amount: number;
    notes?: string;
  }): Promise<DerivedPurchaseSummary> {
    if (input.amount <= 0) {
      throw new Error('Purchase credit amount must be strictly positive');
    }
    const db = await getDatabase();
    const purchase = await this.getPurchaseById(input.purchaseId);
    if (!purchase) throw new Error(`Purchase ${input.purchaseId} not found`);

    const now = Date.now();
    const vendorId = input.personId || purchase.vendorId;

    await db.withTransactionAsync(async () => {
      // 1. Update purchase discount/refund to reduce payable liability
      await db.runAsync(
        `UPDATE finance_purchases
         SET discount_amount = discount_amount + ?,
             final_payable_amount = MAX(0, final_payable_amount - ?),
             notes = notes || ' [CREDIT: ' || ? || ']',
             updated_at = ?
         WHERE id = ?;`,
        input.amount,
        input.amount,
        input.notes || 'Purchase credit note',
        now,
        input.purchaseId
      );

      // 2. In vendor ledger, DEBIT vendor (reduces our payable liability without cash transfer)
      if (vendorId) {
        await db.runAsync(
          `INSERT INTO finance_ledger_entries (
            id, person_id, transaction_id, payment_id, purchase_id,
            direction, amount, currency_code, entry_date, description, is_void, created_at
          ) VALUES (?, ?, NULL, NULL, ?, 'debit', ?, ?, ?, ?, 0, ?);`,
          generateId(),
          vendorId,
          input.purchaseId,
          input.amount,
          purchase.currencyCode,
          now,
          input.notes || `Purchase Credit Memo: ${purchase.title}`,
          now
        );
      }
    });

    return this.getPurchaseSummary(input.purchaseId);
  }

  // ================= Transactions =================
  static async createTransaction(input: CreateTransactionInput): Promise<FinanceTransaction> {
    if (input.amount <= 0) {
      throw new Error('Transaction amount must be strictly positive');
    }

    const db = await getDatabase();
    const now = Date.now();
    const id = generateId();
    const currency = input.currencyCode || DEFAULT_CURRENCY;
    const transDate = input.transactionDate || now;
    const projectId = input.projectId ?? null;
    const personId = input.personId ?? null;
    const categoryId = input.categoryId ?? null;
    const recurringRuleId = input.recurringRuleId ?? null;
    const fromAccount = input.fromAccount ?? null;
    const toAccount = input.toAccount ?? null;
    const referenceNo = input.referenceNo ?? null;
    const receiptUri = input.receiptUri ?? null;
    const description = input.description ?? '';
    const notes = input.notes ?? '';

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO finance_transactions (
          id, project_id, person_id, category_id, recurring_rule_id,
          title, description, amount, currency_code, transaction_date,
          type, payment_method, from_account, to_account, reference_no,
          receipt_uri, notes, is_void, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?);`,
        id,
        projectId,
        personId,
        categoryId,
        recurringRuleId,
        input.title.trim(),
        description,
        input.amount,
        currency,
        transDate,
        input.type,
        input.paymentMethod,
        fromAccount,
        toAccount,
        referenceNo,
        receiptUri,
        notes,
        now,
        now
      );

      // If associated with a person, record double-entry ledger audit
      if (personId) {
        if (input.type === 'money_given' || input.type === 'receivable') {
          await db.runAsync(
            `INSERT INTO finance_ledger_entries (
              id, person_id, transaction_id, payment_id, purchase_id,
              direction, amount, currency_code, entry_date, description, is_void, created_at
            ) VALUES (?, ?, ?, NULL, NULL, 'debit', ?, ?, ?, ?, 0, ?);`,
            generateId(),
            personId,
            id,
            input.amount,
            currency,
            transDate,
            input.title.trim(),
            now
          );
        } else if (input.type === 'money_received' || input.type === 'payable') {
          await db.runAsync(
            `INSERT INTO finance_ledger_entries (
              id, person_id, transaction_id, payment_id, purchase_id,
              direction, amount, currency_code, entry_date, description, is_void, created_at
            ) VALUES (?, ?, ?, NULL, NULL, 'credit', ?, ?, ?, ?, 0, ?);`,
            generateId(),
            personId,
            id,
            input.amount,
            currency,
            transDate,
            input.title.trim(),
            now
          );
        }
      }

      if (projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          projectId
        );
      }
    });

    return {
      id,
      projectId,
      personId,
      categoryId,
      recurringRuleId,
      title: input.title.trim(),
      description,
      amount: input.amount,
      currencyCode: currency,
      transactionDate: transDate,
      type: input.type,
      paymentMethod: input.paymentMethod,
      fromAccount,
      toAccount,
      referenceNo,
      receiptUri,
      notes,
      isVoid: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  static async getTransactions(filter?: TransactionFilter): Promise<FinanceTransaction[]> {
    const db = await getDatabase();
    const whereClauses: string[] = [];
    const params: any[] = [];

    if (!filter?.includeVoid) {
      whereClauses.push('is_void = 0');
    }

    if (!filter?.includeAllProjects) {
      if (filter?.projectId !== undefined) {
        if (filter.projectId === null) {
          whereClauses.push('project_id IS NULL');
        } else {
          whereClauses.push('project_id = ?');
          params.push(filter.projectId);
        }
      }
    }

    if (filter?.type) {
      whereClauses.push('type = ?');
      params.push(filter.type);
    }

    if (filter?.currencyCode) {
      whereClauses.push('currency_code = ?');
      params.push(filter.currencyCode);
    }

    if (filter?.personId) {
      whereClauses.push('person_id = ?');
      params.push(filter.personId);
    }

    if (filter?.categoryId) {
      whereClauses.push('category_id = ?');
      params.push(filter.categoryId);
    }

    if (filter?.startDate) {
      whereClauses.push('transaction_date >= ?');
      params.push(filter.startDate);
    }

    if (filter?.endDate) {
      whereClauses.push('transaction_date <= ?');
      params.push(filter.endDate);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const query = `SELECT * FROM finance_transactions ${whereSql} ORDER BY transaction_date DESC, created_at DESC;`;

    const rows = await db.getAllAsync<any>(query, ...params);
    return rows.map(mapTransactionRow);
  }

  static async getTransactionById(id: string): Promise<FinanceTransaction | null> {
    const db = await getDatabase();
    const r = await db.getFirstAsync<any>(
      'SELECT * FROM finance_transactions WHERE id = ?;',
      id
    );
    return r ? mapTransactionRow(r) : null;
  }

  static async updateTransaction(
    id: string,
    input: UpdateTransactionInput
  ): Promise<FinanceTransaction | null> {
    const db = await getDatabase();
    const existing = await this.getTransactionById(id);
    if (!existing || existing.isVoid) return null;

    const now = Date.now();
    const updated: FinanceTransaction = {
      ...existing,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      description: input.description !== undefined ? input.description : existing.description,
      amount: input.amount !== undefined ? input.amount : existing.amount,
      currencyCode: input.currencyCode !== undefined ? input.currencyCode : existing.currencyCode,
      transactionDate: input.transactionDate !== undefined ? input.transactionDate : existing.transactionDate,
      type: input.type !== undefined ? input.type : existing.type,
      paymentMethod: input.paymentMethod !== undefined ? input.paymentMethod : existing.paymentMethod,
      fromAccount: input.fromAccount !== undefined ? input.fromAccount : existing.fromAccount,
      toAccount: input.toAccount !== undefined ? input.toAccount : existing.toAccount,
      referenceNo: input.referenceNo !== undefined ? input.referenceNo : existing.referenceNo,
      receiptUri: input.receiptUri !== undefined ? input.receiptUri : existing.receiptUri,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      categoryId: input.categoryId !== undefined ? input.categoryId : existing.categoryId,
      personId: input.personId !== undefined ? input.personId : existing.personId,
      updatedAt: now,
    };

    if (updated.amount <= 0) {
      throw new Error('Transaction amount must be strictly positive');
    }

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE finance_transactions
         SET title = ?, description = ?, amount = ?, currency_code = ?, transaction_date = ?,
             type = ?, payment_method = ?, from_account = ?, to_account = ?, reference_no = ?,
             receipt_uri = ?, notes = ?, category_id = ?, person_id = ?, updated_at = ?
         WHERE id = ?;`,
        updated.title,
        updated.description ?? '',
        updated.amount,
        updated.currencyCode,
        updated.transactionDate,
        updated.type,
        updated.paymentMethod,
        updated.fromAccount ?? null,
        updated.toAccount ?? null,
        updated.referenceNo ?? null,
        updated.receiptUri ?? null,
        updated.notes ?? '',
        updated.categoryId ?? null,
        updated.personId ?? null,
        now,
        id
      );

      // Synchronize ledger entry if amount or person changed
      await db.runAsync(
        `UPDATE finance_ledger_entries
         SET amount = ?, currency_code = ?, entry_date = ?, description = ?
         WHERE transaction_id = ?;`,
        updated.amount,
        updated.currencyCode,
        updated.transactionDate,
        updated.title,
        id
      );

      if (updated.projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          updated.projectId
        );
      }
    });

    return updated;
  }

  static async voidTransaction(id: string, reason = 'Voided by user'): Promise<boolean> {
    const db = await getDatabase();
    const existing = await this.getTransactionById(id);
    if (!existing || existing.isVoid) return false;

    const now = Date.now();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE finance_transactions
         SET is_void = 1, notes = notes || ' [VOID: ' || ? || ']', updated_at = ?
         WHERE id = ?;`,
        reason,
        now,
        id
      );

      await db.runAsync(
        `UPDATE finance_ledger_entries
         SET is_void = 1
         WHERE transaction_id = ?;`,
        id
      );

      if (existing.projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          existing.projectId
        );
      }
    });

    return true;
  }

  static async deleteTransaction(id: string): Promise<boolean> {
    const db = await getDatabase();
    const existing = await this.getTransactionById(id);
    if (!existing) return false;

    const now = Date.now();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM finance_ledger_entries WHERE transaction_id = ?;', id);
      await db.runAsync('DELETE FROM finance_transactions WHERE id = ?;', id);
      if (existing.projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          existing.projectId
        );
      }
    });

    return true;
  }

  // ================= Purchase Management =================
  static async createPurchase(input: CreatePurchaseInput): Promise<FinancePurchase> {
    if (!input.items || input.items.length === 0) {
      throw new Error('Purchase must have at least one line item');
    }

    const db = await getDatabase();
    const now = Date.now();
    const purchaseId = 'purch_' + generateId();
    const currency = input.currencyCode || DEFAULT_CURRENCY;
    const discount = Math.max(0, input.discountAmount || 0);
    const tax = Math.max(0, input.taxAmount || 0);

    // 1. Calculate item subtotals and purchase subtotal
    let subtotal = 0;
    const processedItems: FinancePurchaseItem[] = input.items.map((item) => {
      const quantity = Math.max(0.001, item.quantity);
      const unitPrice = Math.max(0, item.unitPrice);
      const itemSubtotal = Math.round(quantity * unitPrice);
      subtotal += itemSubtotal;
      return {
        id: 'pitem_' + generateId(),
        purchaseId,
        name: item.name.trim(),
        quantity,
        unitPrice,
        subtotal: itemSubtotal,
        currencyCode: currency,
        notes: item.notes,
      };
    });

    // Final payable amount = subtotal - discount + tax
    const finalPayableAmount = Math.max(0, subtotal - discount + tax);

    // Determine initial status
    let status: PurchaseStatus = 'unpaid';

    await db.withTransactionAsync(async () => {
      // Insert purchase header
      await db.runAsync(
        `INSERT INTO finance_purchases (
          id, project_id, vendor_id, title, subtotal, discount_amount, tax_amount,
          final_payable_amount, refund_amount, currency_code, category_id,
          purchase_date, due_date, status, notes, receipt_uri, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        purchaseId,
        input.projectId ?? null,
        input.vendorId ?? null,
        input.title.trim(),
        subtotal,
        discount,
        tax,
        finalPayableAmount,
        currency,
        input.categoryId ?? null,
        input.purchaseDate || now,
        input.dueDate ?? null,
        status,
        input.notes || '',
        input.receiptUri ?? null,
        now,
        now
      );

      // Insert line items
      for (const item of processedItems) {
        await db.runAsync(
          `INSERT INTO finance_purchase_items (id, purchase_id, name, quantity, unit_price, subtotal, currency_code, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
          item.id,
          purchaseId,
          item.name,
          item.quantity,
          item.unitPrice,
          item.subtotal,
          item.currencyCode,
          item.notes || ''
        );
      }

      // If purchase was from a vendor, create payable ledger entry (User owes vendor: CREDIT)
      if (input.vendorId) {
        await db.runAsync(
          `INSERT INTO finance_ledger_entries (
            id, person_id, transaction_id, payment_id, purchase_id,
            direction, amount, currency_code, entry_date, description, is_void, created_at
          ) VALUES (?, ?, NULL, NULL, ?, 'credit', ?, ?, ?, ?, 0, ?);`,
          generateId(),
          input.vendorId,
          purchaseId,
          finalPayableAmount,
          currency,
          input.purchaseDate || now,
          `Purchase: ${input.title.trim()}`,
          now
        );
      }

      // Record any initial payments inside the same transaction
      if (input.initialPayments && input.initialPayments.length > 0) {
        let totalPaid = 0;
        for (const p of input.initialPayments) {
          if (p.amount > 0) {
            totalPaid += p.amount;
            const paymentId = 'pay_' + generateId();
            await db.runAsync(
              `INSERT INTO finance_payments (
                id, project_id, purchase_id, person_id, direction, amount, currency_code,
                payment_date, payment_method, status, reference_no, notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, 'outgoing', ?, ?, ?, ?, 'valid', ?, ?, ?, ?);`,
              paymentId,
              input.projectId ?? null,
              purchaseId,
              input.vendorId ?? null,
              p.amount,
              currency,
              p.paymentDate || now,
              p.paymentMethod,
              p.referenceNo || null,
              p.notes || '',
              now,
              now
            );

            // Settle vendor payable (User pays vendor: DEBIT)
            if (input.vendorId) {
              await db.runAsync(
                `INSERT INTO finance_ledger_entries (
                  id, person_id, transaction_id, payment_id, purchase_id,
                  direction, amount, currency_code, entry_date, description, is_void, created_at
                ) VALUES (?, ?, NULL, ?, ?, 'debit', ?, ?, ?, ?, 0, ?);`,
                generateId(),
                input.vendorId,
                paymentId,
                purchaseId,
                p.amount,
                currency,
                p.paymentDate || now,
                `Payment for ${input.title.trim()}`,
                now
              );
            }
          }
        }

        // Determine derived status
        if (totalPaid >= finalPayableAmount && finalPayableAmount > 0) {
          status = 'paid';
        } else if (totalPaid > 0) {
          status = 'partially_paid';
        }
        await db.runAsync(
          'UPDATE finance_purchases SET status = ? WHERE id = ?;',
          status,
          purchaseId
        );
      }

      if (input.projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          input.projectId
        );
      }
    });

    return {
      id: purchaseId,
      projectId: input.projectId ?? null,
      vendorId: input.vendorId ?? null,
      title: input.title.trim(),
      subtotal,
      discountAmount: discount,
      taxAmount: tax,
      finalPayableAmount,
      refundAmount: 0,
      currencyCode: currency,
      categoryId: input.categoryId ?? null,
      purchaseDate: input.purchaseDate || now,
      dueDate: input.dueDate ?? null,
      status,
      notes: input.notes || '',
      receiptUri: input.receiptUri ?? null,
      items: processedItems,
      createdAt: now,
      updatedAt: now,
    };
  }

  static async getPurchaseById(id: string): Promise<FinancePurchase | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<any>(
      'SELECT * FROM finance_purchases WHERE id = ?;',
      id
    );
    if (!row) return null;

    const items = await db.getAllAsync<any>(
      'SELECT * FROM finance_purchase_items WHERE purchase_id = ?;',
      id
    );

    const purchase = mapPurchaseRow(row);
    purchase.items = items.map(mapPurchaseItemRow);
    return purchase;
  }

  static async updatePurchase(id: string, input: UpdatePurchaseInput): Promise<FinancePurchase> {
    const db = await getDatabase();
    const existing = await this.getPurchaseById(id);
    if (!existing) {
      throw new Error(`Purchase ${id} not found`);
    }

    const now = Date.now();
    const updatedTitle = input.title !== undefined ? input.title.trim() : existing.title;
    const updatedVendorId = input.vendorId !== undefined ? input.vendorId : existing.vendorId;
    const updatedCategoryId = input.categoryId !== undefined ? input.categoryId : existing.categoryId;
    const updatedDueDate = input.dueDate !== undefined ? input.dueDate : existing.dueDate;
    const updatedNotes = input.notes !== undefined ? input.notes : existing.notes;
    const updatedReceiptUri = input.receiptUri !== undefined ? input.receiptUri : existing.receiptUri;

    await db.runAsync(
      `UPDATE finance_purchases
       SET title = ?, vendor_id = ?, category_id = ?, due_date = ?, notes = ?, receipt_uri = ?, updated_at = ?
       WHERE id = ?;`,
      updatedTitle,
      updatedVendorId ?? null,
      updatedCategoryId ?? null,
      updatedDueDate ?? null,
      updatedNotes ?? '',
      updatedReceiptUri ?? null,
      now,
      id
    );

    return {
      ...existing,
      title: updatedTitle,
      vendorId: updatedVendorId,
      categoryId: updatedCategoryId,
      dueDate: updatedDueDate,
      notes: updatedNotes,
      receiptUri: updatedReceiptUri,
      updatedAt: now,
    };
  }

  static async getPurchases(filter?: PurchaseFilter): Promise<FinancePurchase[]> {
    const db = await getDatabase();
    const whereClauses: string[] = [];
    const params: any[] = [];

    if (!filter?.includeAllProjects) {
      if (filter?.projectId !== undefined) {
        if (filter.projectId === null) {
          whereClauses.push('project_id IS NULL');
        } else {
          whereClauses.push('project_id = ?');
          params.push(filter.projectId);
        }
      }
    }

    if (filter?.status) {
      whereClauses.push('status = ?');
      params.push(filter.status);
    }

    if (filter?.currencyCode) {
      whereClauses.push('currency_code = ?');
      params.push(filter.currencyCode);
    }

    if (filter?.vendorId) {
      whereClauses.push('vendor_id = ?');
      params.push(filter.vendorId);
    }

    if (filter?.categoryId) {
      whereClauses.push('category_id = ?');
      params.push(filter.categoryId);
    }

    if (filter?.startDate) {
      whereClauses.push('purchase_date >= ?');
      params.push(filter.startDate);
    }

    if (filter?.endDate) {
      whereClauses.push('purchase_date <= ?');
      params.push(filter.endDate);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const query = `SELECT * FROM finance_purchases ${whereSql} ORDER BY purchase_date DESC, created_at DESC;`;

    const rows = await db.getAllAsync<any>(query, ...params);
    return rows.map(mapPurchaseRow);
  }

  /**
   * Recalculates and synchronizes purchase status, valid payments, and outstanding balances.
   * Accounting rules:
   * - creditAdjustmentAmount: purchRow.credit_adjustment_amount (credit notes / returns reducing invoice payable)
   * - adjustedPayableAmount: max(0, final_payable_amount - creditAdjustmentAmount)
   * - validOutgoingPaid: sum of valid outgoing payments
   * - validIncomingRefunds: sum of valid incoming payments (cash refunds)
   * - netCashOutflow: validOutgoingPaid - validIncomingRefunds
   * - outstandingBalance: max(0, adjustedPayableAmount - validOutgoingPaid)  <-- Cash refunds are NOT subtracted!
   * - overpaidAdvanceAmount: max(0, validOutgoingPaid - adjustedPayableAmount)
   */
  private static async syncPurchaseStatus(
    db: Awaited<ReturnType<typeof getDatabase>>,
    purchaseId: string,
    now: number = Date.now()
  ): Promise<DerivedPurchaseSummary> {
    const purchRow = await db.getFirstAsync<{
      id: string;
      final_payable_amount: number;
      credit_adjustment_amount?: number;
      refund_amount: number;
      status: PurchaseStatus;
      due_date: number | null;
      currency_code: CurrencyCode;
    }>(
      'SELECT id, final_payable_amount, credit_adjustment_amount, refund_amount, status, due_date, currency_code FROM finance_purchases WHERE id = ?;',
      purchaseId
    );
    if (!purchRow) {
      throw new Error(`Purchase ${purchaseId} not found`);
    }

    const outRow = await db.getFirstAsync<{ total: number | null }>(
      "SELECT SUM(amount) as total FROM finance_payments WHERE purchase_id = ? AND status = 'valid' AND direction = 'outgoing';",
      purchaseId
    );
    const inRow = await db.getFirstAsync<{ total: number | null }>(
      "SELECT SUM(amount) as total FROM finance_payments WHERE purchase_id = ? AND status = 'valid' AND direction = 'incoming';",
      purchaseId
    );

    const validOutgoingPaid = outRow?.total ?? 0;
    const validIncomingRefunds = inRow?.total ?? 0;
    const netCashOutflow = validOutgoingPaid - validIncomingRefunds;
    const creditAdjustmentAmount = purchRow.credit_adjustment_amount ?? purchRow.refund_amount ?? 0;
    const adjustedPayableAmount = Math.max(0, purchRow.final_payable_amount - creditAdjustmentAmount);
    
    // CRITICAL: Cash refunds are NOT subtracted from outgoing payments when calculating outstanding payable!
    const outstandingBalance = Math.max(0, adjustedPayableAmount - validOutgoingPaid);
    const overpaidAdvanceAmount = Math.max(0, validOutgoingPaid - adjustedPayableAmount);

    let newStatus: PurchaseStatus = 'unpaid';
    if (purchRow.status === 'cancelled') {
      newStatus = 'cancelled';
    } else if (creditAdjustmentAmount >= purchRow.final_payable_amount && purchRow.final_payable_amount > 0) {
      newStatus = 'refunded';
    } else if (validOutgoingPaid > adjustedPayableAmount) {
      newStatus = 'overpaid';
    } else if (outstandingBalance === 0 && (validOutgoingPaid > 0 || creditAdjustmentAmount > 0)) {
      newStatus = 'paid';
    } else if (validOutgoingPaid > 0) {
      newStatus = 'partially_paid';
    } else if (purchRow.due_date && purchRow.due_date < now) {
      newStatus = 'overdue';
    } else {
      newStatus = 'unpaid';
    }

    if (newStatus !== purchRow.status) {
      await db.runAsync(
        'UPDATE finance_purchases SET status = ?, updated_at = ? WHERE id = ?;',
        newStatus,
        now,
        purchaseId
      );
    }

    return {
      purchaseId,
      currencyCode: purchRow.currency_code,
      finalPayableAmount: purchRow.final_payable_amount,
      creditAdjustmentAmount,
      adjustedPayableAmount,
      totalOutgoingPaid: validOutgoingPaid,
      totalIncomingRefunds: validIncomingRefunds,
      netCashOutflow,
      outstandingBalance,
      overpaidAdvanceAmount,
      status: newStatus,
      // Backward compatibility aliases
      totalPaid: validOutgoingPaid,
      totalRefunded: creditAdjustmentAmount + validIncomingRefunds,
      refundAmount: creditAdjustmentAmount,
    };
  }

  /**
   * Derives current purchase financial summary dynamically.
   * Recalculates total paid, refund amount, and outstanding balance from source records.
   */
  static async getPurchaseSummary(purchaseId: string): Promise<DerivedPurchaseSummary> {
    const db = await getDatabase();
    return this.syncPurchaseStatus(db, purchaseId, Date.now());
  }

  static async recordPurchaseRefund(
    purchaseId: string,
    refundAmount: number,
    notes = 'Purchase credit adjustment'
  ): Promise<DerivedPurchaseSummary> {
    if (refundAmount <= 0) {
      throw new Error('Refund amount must be strictly positive');
    }

    const db = await getDatabase();
    const purchase = await this.getPurchaseById(purchaseId);
    if (!purchase) throw new Error('Purchase not found');

    const now = Date.now();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE finance_purchases
         SET credit_adjustment_amount = credit_adjustment_amount + ?, refund_amount = refund_amount + ?, notes = notes || ' [ADJUSTMENT: ' || ? || ']', updated_at = ?
         WHERE id = ?;`,
        refundAmount,
        refundAmount,
        notes,
        now,
        purchaseId
      );

      // If vendor exists, debit vendor (reducing our liability or establishing a credit)
      if (purchase.vendorId) {
        await db.runAsync(
          `INSERT INTO finance_ledger_entries (
            id, person_id, transaction_id, payment_id, purchase_id,
            direction, amount, currency_code, entry_date, description, is_void, created_at
          ) VALUES (?, ?, NULL, NULL, ?, 'debit', ?, ?, ?, ?, 0, ?);`,
          generateId(),
          purchase.vendorId,
          purchaseId,
          refundAmount,
          purchase.currencyCode,
          now,
          `Credit Note / Return: ${purchase.title}`,
          now
        );
      }
    });

    return this.getPurchaseSummary(purchaseId);
  }

  static async recordPurchaseCreditAdjustment(
    purchaseId: string,
    creditAmount: number,
    notes = 'Purchase credit adjustment'
  ): Promise<DerivedPurchaseSummary> {
    return this.recordPurchaseRefund(purchaseId, creditAmount, notes);
  }

  // ================= Payment Management =================
  static async recordPayment(input: RecordPaymentInput): Promise<FinancePayment> {
    if (input.amount <= 0) {
      throw new Error('Payment amount must be strictly positive');
    }

    const db = await getDatabase();
    const now = Date.now();
    const paymentId = 'pay_' + generateId();
    const currency = input.currencyCode || DEFAULT_CURRENCY;
    const direction = input.direction || 'outgoing';
    const paymentDate = input.paymentDate || now;

    // Check outstanding balance if paying against a purchase
    if (input.purchaseId) {
      const summary = await this.getPurchaseSummary(input.purchaseId);
      if (!input.allowAdvance && input.amount > summary.outstandingBalance) {
        throw new Error(
          `Payment amount (${input.amount}) exceeds outstanding balance (${summary.outstandingBalance}). Enable advance payment to proceed.`
        );
      }
    }

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO finance_payments (
          id, project_id, purchase_id, person_id, direction, amount, currency_code,
          payment_date, payment_method, status, reference_no, notes, receipt_uri, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?, ?, ?, ?, ?);`,
        paymentId,
        input.projectId ?? null,
        input.purchaseId ?? null,
        input.personId ?? null,
        direction,
        input.amount,
        currency,
        paymentDate,
        input.paymentMethod,
        input.referenceNo ?? null,
        input.notes || '',
        input.receiptUri ?? null,
        now,
        now
      );

      // If associated with a person/vendor, record double entry
      if (input.personId) {
        // Outgoing payment settles liability (DEBIT)
        // Incoming payment reduces receivable (CREDIT)
        const ledgerDir = direction === 'outgoing' ? 'debit' : 'credit';
        await db.runAsync(
          `INSERT INTO finance_ledger_entries (
            id, person_id, transaction_id, payment_id, purchase_id,
            direction, amount, currency_code, entry_date, description, is_void, created_at
          ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, ?);`,
          generateId(),
          input.personId,
          paymentId,
          input.purchaseId ?? null,
          ledgerDir,
          input.amount,
          currency,
          paymentDate,
          input.notes || (direction === 'outgoing' ? 'Payment sent' : 'Payment received'),
          now
        );
      }

      // If against a purchase, re-evaluate purchase status
      if (input.purchaseId) {
        await FinanceRepository.syncPurchaseStatus(db, input.purchaseId, now);
      }

      if (input.projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          input.projectId
        );
      }
    });

    return {
      id: paymentId,
      projectId: input.projectId ?? null,
      purchaseId: input.purchaseId ?? null,
      personId: input.personId ?? null,
      direction,
      amount: input.amount,
      currencyCode: currency,
      paymentDate,
      paymentMethod: input.paymentMethod,
      status: 'valid',
      referenceNo: input.referenceNo ?? null,
      notes: input.notes || '',
      receiptUri: input.receiptUri ?? null,
      createdAt: now,
      updatedAt: now,
    };
  }

  static async getPayments(filter?: PaymentFilter): Promise<FinancePayment[]> {
    const db = await getDatabase();
    const whereClauses: string[] = [];
    const params: any[] = [];

    if (!filter?.includeAllProjects) {
      if (filter?.projectId !== undefined) {
        if (filter.projectId === null) {
          whereClauses.push('project_id IS NULL');
        } else {
          whereClauses.push('project_id = ?');
          params.push(filter.projectId);
        }
      }
    }

    if (filter?.purchaseId) {
      whereClauses.push('purchase_id = ?');
      params.push(filter.purchaseId);
    }

    if (filter?.personId) {
      whereClauses.push('person_id = ?');
      params.push(filter.personId);
    }

    if (filter?.status) {
      whereClauses.push('status = ?');
      params.push(filter.status);
    }

    if (filter?.currencyCode) {
      whereClauses.push('currency_code = ?');
      params.push(filter.currencyCode);
    }

    if (filter?.startDate) {
      whereClauses.push('payment_date >= ?');
      params.push(filter.startDate);
    }

    if (filter?.endDate) {
      whereClauses.push('payment_date <= ?');
      params.push(filter.endDate);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const query = `SELECT * FROM finance_payments ${whereSql} ORDER BY payment_date DESC, created_at DESC;`;

    const rows = await db.getAllAsync<any>(query, ...params);
    return rows.map(mapPaymentRow);
  }

  /**
   * Reverses an existing payment for auditability without physical deletion.
   * Updates dependent purchase status and marks corresponding ledger entries void.
   */
  static async reversePayment(
    paymentId: string,
    reason = 'Payment reversed'
  ): Promise<FinancePayment | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<any>(
      'SELECT * FROM finance_payments WHERE id = ?;',
      paymentId
    );
    if (!row || row.status === 'reversed') return null;

    const payment = mapPaymentRow(row);
    const now = Date.now();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE finance_payments
         SET status = 'reversed', reversal_reason = ?, updated_at = ?
         WHERE id = ?;`,
        reason,
        now,
        paymentId
      );

      // Void the corresponding ledger entry
      await db.runAsync(
        'UPDATE finance_ledger_entries SET is_void = 1 WHERE payment_id = ?;',
        paymentId
      );

      // If associated with a purchase, re-derive purchase status
      if (payment.purchaseId) {
        await FinanceRepository.syncPurchaseStatus(db, payment.purchaseId, now);
      }
    });

    return {
      ...payment,
      status: 'reversed',
      reversalReason: reason,
      updatedAt: now,
    };
  }

  static async getPaymentById(id: string): Promise<FinancePayment | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<any>(
      'SELECT * FROM finance_payments WHERE id = ?;',
      id
    );
    return row ? mapPaymentRow(row) : null;
  }

  static async getPaymentsByPurchase(purchaseId: string): Promise<FinancePayment[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<any>(
      'SELECT * FROM finance_payments WHERE purchase_id = ? ORDER BY payment_date DESC, created_at DESC;',
      purchaseId
    );
    return rows.map(mapPaymentRow);
  }

  /**
   * Voids an existing payment without deleting it from database.
   * Restores dependent purchase balance and marks linked ledger entries void.
   */
  static async voidPayment(paymentId: string, reason = 'Payment voided'): Promise<boolean> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<any>(
      'SELECT * FROM finance_payments WHERE id = ?;',
      paymentId
    );
    if (!row || row.status === 'void' || row.status === 'reversed') return false;

    const payment = mapPaymentRow(row);
    const now = Date.now();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE finance_payments
         SET status = 'void', reversal_reason = ?, updated_at = ?
         WHERE id = ?;`,
        reason,
        now,
        paymentId
      );

      // Void the corresponding ledger entry
      await db.runAsync(
        'UPDATE finance_ledger_entries SET is_void = 1 WHERE payment_id = ?;',
        paymentId
      );

      // If associated with a purchase, re-derive purchase status
      if (payment.purchaseId) {
        await FinanceRepository.syncPurchaseStatus(db, payment.purchaseId, now);
      }

      if (payment.projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          payment.projectId
        );
      }
    });

    return true;
  }

  /**
   * Refunds an existing payment for accounting clarity without deleting.
   * Updates dependent purchase status and marks corresponding ledger entries void.
   */
  static async refundPayment(paymentId: string, reason = 'Payment refunded'): Promise<FinancePayment | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<any>(
      'SELECT * FROM finance_payments WHERE id = ?;',
      paymentId
    );
    if (!row || row.status === 'refunded' || row.status === 'reversed' || row.status === 'void') return null;

    const payment = mapPaymentRow(row);
    const now = Date.now();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE finance_payments
         SET status = 'refunded', reversal_reason = ?, updated_at = ?
         WHERE id = ?;`,
        reason,
        now,
        paymentId
      );

      // Void the corresponding ledger entry so money is not owed
      await db.runAsync(
        'UPDATE finance_ledger_entries SET is_void = 1 WHERE payment_id = ?;',
        paymentId
      );

      // If associated with a purchase, re-derive purchase status
      if (payment.purchaseId) {
        await FinanceRepository.syncPurchaseStatus(db, payment.purchaseId, now);
      }

      if (payment.projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          payment.projectId
        );
      }
    });

    return {
      ...payment,
      status: 'refunded',
      reversalReason: reason,
      updatedAt: now,
    };
  }

  /**
   * Edits an existing valid payment.
   * Recalculates outstanding balance, checks overpayment constraints,
   * updates payment row, synchronizes ledger entries, and re-derives purchase status.
   */
  static async editPayment(paymentId: string, input: EditPaymentInput): Promise<FinancePayment> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<any>(
      'SELECT * FROM finance_payments WHERE id = ?;',
      paymentId
    );
    if (!row) throw new Error(`Payment ${paymentId} not found`);
    if (row.status !== 'valid') throw new Error(`Cannot edit payment with status '${row.status}'`);

    const currentPayment = mapPaymentRow(row);
    const now = Date.now();
    const newAmount = input.amount !== undefined ? input.amount : currentPayment.amount;
    if (newAmount <= 0) {
      throw new Error('Payment amount must be strictly positive');
    }

    const newMethod = input.paymentMethod || currentPayment.paymentMethod;
    const newDate = input.paymentDate || currentPayment.paymentDate;
    const newRef = input.referenceNo !== undefined ? input.referenceNo : currentPayment.referenceNo;
    const newNotes = input.notes !== undefined ? input.notes : currentPayment.notes;

    // Check purchase overpayment constraint if linked to a purchase
    if (currentPayment.purchaseId) {
      const purch = await this.getPurchaseById(currentPayment.purchaseId);
      if (purch) {
        const payRow = await db.getFirstAsync<{ total_paid: number | null }>(
          "SELECT SUM(amount) as total_paid FROM finance_payments WHERE purchase_id = ? AND status = 'valid' AND direction = 'outgoing' AND id != ?;",
          currentPayment.purchaseId,
          paymentId
        );
        const otherPaid = payRow?.total_paid ?? 0;
        const creditAdj = purch.creditAdjustmentAmount ?? purch.refundAmount ?? 0;
        const adjustedPayable = Math.max(0, purch.finalPayableAmount - creditAdj);
        const availableOutstanding = Math.max(0, adjustedPayable - otherPaid);
        if (!input.allowAdvance && newAmount > availableOutstanding) {
          throw new Error(
            `Payment amount (${newAmount}) exceeds outstanding balance (${availableOutstanding}). Enable advance payment to proceed.`
          );
        }
      }
    }

    const newReceiptUri = input.receiptUri !== undefined ? input.receiptUri : currentPayment.receiptUri;

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE finance_payments
         SET amount = ?, payment_method = ?, payment_date = ?, reference_no = ?, notes = ?, receipt_uri = ?, updated_at = ?
         WHERE id = ?;`,
        newAmount,
        newMethod,
        newDate,
        newRef ?? null,
        newNotes ?? '',
        newReceiptUri ?? null,
        now,
        paymentId
      );

      // Synchronize ledger entry
      await db.runAsync(
        `UPDATE finance_ledger_entries
         SET amount = ?, entry_date = ?, description = ?
         WHERE payment_id = ?;`,
        newAmount,
        newDate,
        newNotes || (currentPayment.direction === 'outgoing' ? 'Payment sent' : 'Payment received'),
        paymentId
      );

      // Re-derive purchase status if linked
      if (currentPayment.purchaseId) {
        await FinanceRepository.syncPurchaseStatus(db, currentPayment.purchaseId, now);
      }

      if (currentPayment.projectId) {
        await db.runAsync(
          'UPDATE workspace_projects SET updated_at = ? WHERE id = ?;',
          now,
          currentPayment.projectId
        );
      }
    });

    return {
      ...currentPayment,
      amount: newAmount,
      paymentMethod: newMethod,
      paymentDate: newDate,
      referenceNo: newRef ?? null,
      notes: newNotes,
      receiptUri: newReceiptUri ?? null,
      updatedAt: now,
    };
  }

  // ================= Cash Flow Summaries =================
  static async getCashFlowSummaries(
    projectId?: string | null,
    includeAllProjects = false
  ): Promise<DerivedCashFlowSummary[]> {
    const db = await getDatabase();
    const whereClauses: string[] = ['is_void = 0'];
    const params: any[] = [];

    if (!includeAllProjects) {
      if (projectId === null) {
        whereClauses.push('project_id IS NULL');
      } else if (projectId !== undefined) {
        whereClauses.push('project_id = ?');
        params.push(projectId);
      }
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const rows = await db.getAllAsync<{
      currency_code: string;
      type: string;
      total: number;
    }>(
      `SELECT currency_code, type, SUM(amount) as total
       FROM finance_transactions
       ${whereSql}
       GROUP BY currency_code, type;`,
      ...params
    );

    const paymentWhereClauses: string[] = ["status = 'valid'"];
    const paymentParams: any[] = [];
    if (!includeAllProjects) {
      if (projectId === null) {
        paymentWhereClauses.push('project_id IS NULL');
      } else if (projectId !== undefined) {
        paymentWhereClauses.push('project_id = ?');
        paymentParams.push(projectId);
      }
    }
    const paymentWhereSql = `WHERE ${paymentWhereClauses.join(' AND ')}`;
    const paymentRows = await db.getAllAsync<{
      currency_code: string;
      direction: string;
      total: number;
    }>(
      `SELECT currency_code, direction, SUM(amount) as total
       FROM finance_payments
       ${paymentWhereSql}
       GROUP BY currency_code, direction;`,
      ...paymentParams
    );

    const purchaseWhereClauses: string[] = ["status != 'cancelled'"];
    const purchaseParams: any[] = [];
    if (!includeAllProjects) {
      if (projectId === null) {
        purchaseWhereClauses.push('project_id IS NULL');
      } else if (projectId !== undefined) {
        purchaseWhereClauses.push('project_id = ?');
        purchaseParams.push(projectId);
      }
    }
    const purchaseWhereSql = `WHERE ${purchaseWhereClauses.join(' AND ')}`;
    const purchaseRows = await db.getAllAsync<{
      currency_code: string;
      total_payable: number;
    }>(
      `SELECT currency_code, SUM(final_payable_amount) as total_payable
       FROM finance_purchases
       ${purchaseWhereSql}
       GROUP BY currency_code;`,
      ...purchaseParams
    );

    const currencies = new Set<string>();
    rows.forEach((r) => currencies.add(r.currency_code));
    paymentRows.forEach((r) => currencies.add(r.currency_code));
    purchaseRows.forEach((r) => currencies.add(r.currency_code));

    if (currencies.size === 0) {
      currencies.add(DEFAULT_CURRENCY);
    }

    const summaries: DerivedCashFlowSummary[] = [];

    for (const currency of currencies) {
      let totalIncome = 0;
      let directExpenses = 0;
      let totalMoneyGiven = 0;
      let totalMoneyReceived = 0;
      let totalMoneyBorrowed = 0;
      let totalMoneyRepaid = 0;
      let totalReceivables = 0;
      let totalPayables = 0;

      rows
        .filter((r) => r.currency_code === currency)
        .forEach((r) => {
          switch (r.type) {
            case 'income':
              totalIncome += r.total;
              break;
            case 'expense':
              directExpenses += r.total;
              break;
            case 'money_given':
              totalMoneyGiven += r.total;
              break;
            case 'money_received':
              totalMoneyReceived += r.total;
              break;
            case 'receivable':
              totalReceivables += r.total;
              break;
            case 'payable':
              totalPayables += r.total;
              break;
          }
        });

      let purchasePaymentsOutgoing = 0;
      paymentRows
        .filter((r) => r.currency_code === currency && r.direction === 'outgoing')
        .forEach((r) => {
          purchasePaymentsOutgoing += r.total;
        });

      let totalPurchases = 0;
      purchaseRows
        .filter((r) => r.currency_code === currency)
        .forEach((r) => {
          totalPurchases += r.total_payable;
        });

      // Total expense = direct one-off expenses + actual purchase payments
      const totalExpense = directExpenses + purchasePaymentsOutgoing;

      // Cash flow: Inflows vs Outflows
      const cashInflow = totalIncome + totalMoneyReceived;
      const cashOutflow = directExpenses + purchasePaymentsOutgoing + totalMoneyGiven;
      const netCashFlow = cashInflow - cashOutflow;

      const outstandingPayables = Math.max(0, totalPurchases - purchasePaymentsOutgoing) + totalPayables;
      const outstandingReceivables = Math.max(0, totalMoneyGiven - totalMoneyReceived) + totalReceivables;

      summaries.push({
        currencyCode: currency,
        totalIncome,
        totalExpense,
        totalPurchases,
        totalMoneyGiven,
        totalMoneyReceived,
        totalMoneyBorrowed,
        totalMoneyRepaid,
        totalOutstandingReceivables: outstandingReceivables,
        totalOutstandingPayables: outstandingPayables,
        netCashFlow,
      });
    }

    return summaries;
  }

  // ================= Reminders & Due Dates =================

  static async createReminder(input: CreateReminderInput): Promise<FinanceReminder> {
    const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

    if (isDev) {
      console.log('[FinanceRepository.createReminder] Repository input received:', input);
    }

    if (!input.title || !input.title.trim()) {
      throw new Error('Reminder title is required');
    }

    // Strict validation and canonical mapping before touching database
    const rawType = input.type !== undefined ? input.type : 'custom';
    const type = normalizeReminderType(rawType);

    const db = await getDatabase();
    const now = Date.now();
    const id = generateId();
    const projectId = input.projectId ?? null;
    const personId = input.personId ?? null;
    const purchaseId = input.purchaseId ?? null;
    const transactionId = input.transactionId ?? null;
    const recurringRuleId = input.recurringRuleId ?? null;
    const currency = input.currencyCode || DEFAULT_CURRENCY;
    const dueDate = input.dueDate;
    const reminderTime = input.reminderTime ?? dueDate;
    const repeatFrequency = input.repeatFrequency || 'none';
    const customIntervalDays = input.customIntervalDays ?? null;
    const isNotificationEnabled = input.isNotificationEnabled ?? true;
    const amount = input.amount !== undefined && input.amount !== null ? Math.max(0, input.amount) : null;
    const description = input.description?.trim() || '';

    const insertSql = `INSERT INTO finance_reminders (
      id, project_id, person_id, purchase_id, transaction_id, recurring_rule_id,
      title, description, amount, currency_code, due_date, reminder_time,
      type, repeat_frequency, custom_interval_days, status, is_completed,
      completed_at, snoozed_until, is_notification_enabled, notification_id,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upcoming', 0, NULL, NULL, ?, NULL, ?, ?);`;

    const boundParams = [
      id,
      projectId,
      personId,
      purchaseId,
      transactionId,
      recurringRuleId,
      input.title.trim(),
      description,
      amount,
      currency,
      dueDate,
      reminderTime,
      type,
      repeatFrequency,
      customIntervalDays,
      isNotificationEnabled ? 1 : 0,
      now,
      now,
    ];

    if (isDev) {
      console.log('[FinanceRepository.createReminder] Final SQL INSERT statement:', insertSql);
      console.log('[FinanceRepository.createReminder] Bound SQL parameters:', boundParams);
    }

    // Insert reminder record into SQLite
    try {
      await db.runAsync(insertSql, ...boundParams);
    } catch (err: any) {
      if (isDev) {
        console.error(
          '[FinanceRepository.createReminder] SQLite error during insert:',
          err?.message,
          err?.stack
        );
      }
      throw err;
    }

    let createdReminder = (await this.getReminderById(id))!;

    // If notifications enabled, schedule via NotificationService
    if (isNotificationEnabled && reminderTime > now) {
      try {
        const notifId = await NotificationService.scheduleReminderNotification(createdReminder);
        if (notifId) {
          await db.runAsync(
            'UPDATE finance_reminders SET notification_id = ? WHERE id = ?;',
            notifId,
            id
          );
          createdReminder = { ...createdReminder, notificationId: notifId };
        }
      } catch {
        // Notification failure never destroys saved reminder
      }
    }

    return createdReminder;
  }

  static async getReminders(filter?: ReminderFilter): Promise<FinanceReminder[]> {
    const db = await getDatabase();
    const whereClauses: string[] = [];
    const params: any[] = [];
    const now = Date.now();

    if (!filter?.includeAllProjects) {
      if (filter?.projectId === null) {
        whereClauses.push('project_id IS NULL');
      } else if (filter?.projectId) {
        whereClauses.push('project_id = ?');
        params.push(filter.projectId);
      }
    }

    if (filter?.personId) {
      whereClauses.push('person_id = ?');
      params.push(filter.personId);
    }

    if (filter?.purchaseId) {
      whereClauses.push('purchase_id = ?');
      params.push(filter.purchaseId);
    }

    if (filter?.type) {
      whereClauses.push('type = ?');
      params.push(filter.type);
    }

    if (filter?.startDate) {
      whereClauses.push('due_date >= ?');
      params.push(filter.startDate);
    }

    if (filter?.endDate) {
      whereClauses.push('due_date <= ?');
      params.push(filter.endDate);
    }

    if (filter?.status) {
      if (filter.status === 'completed') {
        whereClauses.push('(status = "completed" OR is_completed = 1)');
      } else if (filter.status === 'cancelled') {
        whereClauses.push('status = "cancelled"');
      } else if (filter.status === 'snoozed') {
        whereClauses.push('status = "snoozed" AND snoozed_until > ?');
        params.push(now);
      } else if (filter.status === 'overdue') {
        whereClauses.push('is_completed = 0 AND status != "cancelled" AND (snoozed_until IS NULL OR snoozed_until <= ?) AND due_date < ?');
        params.push(now, now);
      } else if (filter.status === 'upcoming') {
        whereClauses.push('is_completed = 0 AND status != "cancelled" AND (snoozed_until IS NOT NULL OR due_date >= ?)');
        params.push(now);
      } else if (filter.status === 'active') {
        whereClauses.push('is_completed = 0 AND status != "cancelled"');
      }
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const sql = `SELECT * FROM finance_reminders ${whereSql} ORDER BY due_date ASC, reminder_time ASC;`;
    const rows = await db.getAllAsync<any>(sql, ...params);
    return rows.map(mapReminderRow);
  }

  static async getReminderById(id: string): Promise<FinanceReminder | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<any>(
      'SELECT * FROM finance_reminders WHERE id = ?;',
      id
    );
    return row ? mapReminderRow(row) : null;
  }

  static async updateReminder(id: string, input: UpdateReminderInput): Promise<FinanceReminder | null> {
    const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

    if (isDev) {
      console.log('[FinanceRepository.updateReminder] Repository input received:', { id, ...input });
    }

    const db = await getDatabase();
    const existing = await this.getReminderById(id);
    if (!existing) return null;

    const now = Date.now();
    const title = input.title !== undefined ? input.title.trim() : existing.title;
    const description = input.description !== undefined ? input.description.trim() : (existing.description ?? '');
    const amount = input.amount !== undefined ? (input.amount !== null ? Math.max(0, input.amount) : null) : (existing.amount ?? null);
    const currency = input.currencyCode || existing.currencyCode;
    const dueDate = input.dueDate !== undefined ? input.dueDate : existing.dueDate;
    const reminderTime = input.reminderTime !== undefined ? input.reminderTime : (input.dueDate !== undefined ? input.dueDate : existing.reminderTime);
    const type = input.type !== undefined ? normalizeReminderType(input.type) : normalizeReminderType(existing.type);
    const repeatFrequency = input.repeatFrequency || existing.repeatFrequency;
    const customIntervalDays = input.customIntervalDays !== undefined ? input.customIntervalDays : (existing.customIntervalDays ?? null);
    const personId = input.personId !== undefined ? input.personId : (existing.personId ?? null);
    const purchaseId = input.purchaseId !== undefined ? input.purchaseId : (existing.purchaseId ?? null);
    const isNotificationEnabled = input.isNotificationEnabled !== undefined ? input.isNotificationEnabled : existing.isNotificationEnabled;

    let notificationId = existing.notificationId ?? null;

    // Reschedule notification if date, time or notification toggle changed
    const timeChanged = dueDate !== existing.dueDate || reminderTime !== existing.reminderTime;
    const notifToggleChanged = isNotificationEnabled !== existing.isNotificationEnabled;

    if (timeChanged || notifToggleChanged) {
      if (existing.notificationId) {
        await NotificationService.cancelReminderNotification(existing.notificationId);
        notificationId = null;
      }
      if (isNotificationEnabled && reminderTime > now) {
        notificationId = await NotificationService.scheduleReminderNotification({
          ...existing,
          title,
          description,
          amount: amount ?? undefined,
          currencyCode: currency,
          dueDate,
          reminderTime,
          isNotificationEnabled: true,
        });
      }
    }

    const updateSql = `UPDATE finance_reminders SET
        title = ?, description = ?, amount = ?, currency_code = ?,
        due_date = ?, reminder_time = ?, type = ?, repeat_frequency = ?,
        custom_interval_days = ?, person_id = ?, purchase_id = ?,
        is_notification_enabled = ?, notification_id = ?, updated_at = ?
      WHERE id = ?;`;

    const boundParams = [
      title,
      description,
      amount,
      currency,
      dueDate,
      reminderTime,
      type,
      repeatFrequency,
      customIntervalDays,
      personId,
      purchaseId,
      isNotificationEnabled ? 1 : 0,
      notificationId,
      now,
      id,
    ];

    if (isDev) {
      console.log('[FinanceRepository.updateReminder] Final SQL UPDATE statement:', updateSql);
      console.log('[FinanceRepository.updateReminder] Bound SQL parameters:', boundParams);
    }

    try {
      await db.runAsync(updateSql, ...boundParams);
    } catch (err: any) {
      if (isDev) {
        console.error(
          '[FinanceRepository.updateReminder] SQLite error during update:',
          err?.message,
          err?.stack
        );
      }
      throw err;
    }

    return this.getReminderById(id);
  }

  static async deleteReminder(id: string): Promise<boolean> {
    const db = await getDatabase();
    const existing = await this.getReminderById(id);
    if (!existing) return false;

    if (existing.notificationId) {
      await NotificationService.cancelReminderNotification(existing.notificationId);
    }

    await db.runAsync('DELETE FROM finance_reminders WHERE id = ?;', id);
    return true;
  }

  static async cancelReminder(id: string): Promise<FinanceReminder | null> {
    const db = await getDatabase();
    const existing = await this.getReminderById(id);
    if (!existing) return null;

    if (existing.notificationId) {
      await NotificationService.cancelReminderNotification(existing.notificationId);
    }

    const now = Date.now();
    await db.runAsync(
      'UPDATE finance_reminders SET status = "cancelled", notification_id = NULL, updated_at = ? WHERE id = ?;',
      now,
      id
    );
    return this.getReminderById(id);
  }

  static async snoozeReminder(id: string, snoozeOption: SnoozeOption, customDate?: number): Promise<FinanceReminder | null> {
    const db = await getDatabase();
    const existing = await this.getReminderById(id);
    if (!existing) return null;

    const now = Date.now();
    const snoozedUntil = calculateSnoozeDate(snoozeOption, customDate, now);

    // Cancel old notification
    if (existing.notificationId) {
      await NotificationService.cancelReminderNotification(existing.notificationId);
    }

    // Schedule snoozed notification
    let newNotifId: string | null = null;
    if (existing.isNotificationEnabled && snoozedUntil > now) {
      newNotifId = await NotificationService.scheduleReminderNotification({
        ...existing,
        snoozedUntil,
      });
    }

    // Keep original due_date untouched!
    await db.runAsync(
      `UPDATE finance_reminders SET
        status = 'snoozed',
        snoozed_until = ?,
        notification_id = ?,
        updated_at = ?
      WHERE id = ?;`,
      snoozedUntil,
      newNotifId,
      now,
      id
    );

    return this.getReminderById(id);
  }

  static async completeReminder(id: string): Promise<{ reminder: FinanceReminder; nextReminder?: FinanceReminder }> {
    const db = await getDatabase();
    const existing = await this.getReminderById(id);
    if (!existing) throw new Error(`Reminder ${id} not found`);

    const now = Date.now();

    // Cancel notification for this completed occurrence
    if (existing.notificationId) {
      await NotificationService.cancelReminderNotification(existing.notificationId);
    }

    // Mark current reminder completed
    await db.runAsync(
      `UPDATE finance_reminders SET
        status = 'completed',
        is_completed = 1,
        completed_at = ?,
        notification_id = NULL,
        updated_at = ?
      WHERE id = ?;`,
      now,
      now,
      id
    );

    const completed = (await this.getReminderById(id))!;
    let nextReminder: FinanceReminder | undefined;

    // If recurring, calculate next occurrence and schedule next reminder
    if (existing.repeatFrequency !== 'none') {
      const nextDueDate = calculateNextOccurrence(existing.dueDate, existing.repeatFrequency, existing.customIntervalDays || 1);
      const nextReminderTime = calculateNextOccurrence(existing.reminderTime, existing.repeatFrequency, existing.customIntervalDays || 1);

      nextReminder = await this.createReminder({
        projectId: existing.projectId,
        personId: existing.personId,
        purchaseId: existing.purchaseId,
        transactionId: existing.transactionId,
        recurringRuleId: existing.recurringRuleId,
        title: existing.title,
        description: existing.description,
        amount: existing.amount,
        currencyCode: existing.currencyCode,
        dueDate: nextDueDate,
        reminderTime: nextReminderTime,
        type: existing.type,
        repeatFrequency: existing.repeatFrequency,
        customIntervalDays: existing.customIntervalDays,
        isNotificationEnabled: existing.isNotificationEnabled,
      });
    }

    return { reminder: completed, nextReminder };
  }

  static async rescheduleAllActiveReminders(): Promise<number> {
    const db = await getDatabase();
    const reminders = await this.getReminders({ status: 'active', includeAllProjects: true });
    return NotificationService.rescheduleAllActiveReminders(reminders, async (reminderId, notifId) => {
      await db.runAsync('UPDATE finance_reminders SET notification_id = ? WHERE id = ?;', notifId, reminderId);
    });
  }
}
