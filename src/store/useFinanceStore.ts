import { create } from 'zustand';
import {
  FinanceCategory,
  FinanceTransaction,
  FinancePurchase,
  FinancePayment,
  FinancePerson,
  FinanceLedgerEntry,
  FinanceReminder,
  SnoozeOption,
  PersonLedgerSummary,
  CurrencyCode,
  PaymentMethod,
  DerivedCashFlowSummary,
  DerivedPurchaseSummary,
  FinancialDashboardData,
  FinancialAnalyticsData,
  FinanceReportType,
  FinanceReportFilter,
  FinanceReportResult,
} from '../types/finance';
import { DateRangeFilter } from '../utils/dateFilterUtils';
import { FinanceReportService } from '../services/finance/financeReportService';
import {
  FinanceRepository,
  CreateTransactionInput,
  UpdateTransactionInput,
  CreatePurchaseInput,
  UpdatePurchaseInput,
  RecordPaymentInput,
  EditPaymentInput,
  CreatePersonInput,
  UpdatePersonInput,
  CreateReminderInput,
  UpdateReminderInput,
  ReminderFilter,
  PersonFilter,
  LedgerFilter,
  TransactionFilter,
  PurchaseFilter,
} from '../services/finance/financeRepository';

interface FinanceState {
  categories: FinanceCategory[];
  transactions: FinanceTransaction[];
  purchases: FinancePurchase[];
  payments: FinancePayment[];
  people: FinancePerson[];
  peopleSummaries: Record<string, PersonLedgerSummary>;
  reminders: FinanceReminder[];
  cashFlowSummaries: DerivedCashFlowSummary[];
  activeProjectId: string | null | undefined; // undefined = all, null = everyday/global, string = project
  isLoading: boolean;
  error: string | null;

  // Phase 6: Dashboard, Analytics & Reporting
  dashboardData: FinancialDashboardData | null;
  analyticsData: FinancialAnalyticsData | null;
  selectedCurrency: CurrencyCode;
  selectedDateRange: DateRangeFilter;
  activeReportResult: FinanceReportResult | null;
  isGeneratingReport: boolean;

  // Actions
  loadInitialData: () => Promise<void>;
  loadProjectFinance: (projectId?: string | null) => Promise<void>;
  setActiveProject: (projectId: string | null | undefined) => void;
  setSelectedCurrency: (currency: CurrencyCode) => void;
  setSelectedDateRange: (range: DateRangeFilter) => void;
  loadDashboardAndAnalytics: (projectId?: string | null, currency?: CurrencyCode, dateRange?: DateRangeFilter) => Promise<void>;
  generateReport: (reportType: FinanceReportType, filter: FinanceReportFilter) => Promise<FinanceReportResult>;

  createTransaction: (input: CreateTransactionInput) => Promise<FinanceTransaction>;
  updateTransaction: (id: string, input: UpdateTransactionInput) => Promise<FinanceTransaction | null>;
  voidTransaction: (id: string, reason?: string) => Promise<boolean>;
  deleteTransaction: (id: string) => Promise<boolean>;

  createPurchase: (input: CreatePurchaseInput) => Promise<FinancePurchase>;
  updatePurchase: (id: string, input: UpdatePurchaseInput) => Promise<FinancePurchase>;
  recordPayment: (input: RecordPaymentInput) => Promise<FinancePayment>;
  editPayment: (id: string, input: EditPaymentInput) => Promise<FinancePayment>;
  voidPayment: (id: string, reason?: string) => Promise<boolean>;
  reversePayment: (id: string, reason?: string) => Promise<FinancePayment | null>;
  refundPayment: (id: string, reason?: string) => Promise<FinancePayment | null>;
  recordPurchaseRefund: (purchaseId: string, amount: number, notes?: string) => Promise<DerivedPurchaseSummary>;
  getPaymentsByPurchase: (purchaseId: string) => Promise<FinancePayment[]>;
  getPurchaseSummary: (purchaseId: string) => Promise<DerivedPurchaseSummary>;

  createPerson: (input: CreatePersonInput) => Promise<FinancePerson>;
  updatePerson: (id: string, input: UpdatePersonInput) => Promise<FinancePerson | null>;
  deletePerson: (id: string, softDelete?: boolean) => Promise<boolean>;
  loadPeople: (filter?: PersonFilter) => Promise<void>;
  loadPeopleSummaries: (currencyCode?: CurrencyCode) => Promise<void>;
  getPersonLedgerSummary: (personId: string, currencyCode?: CurrencyCode) => Promise<PersonLedgerSummary[]>;
  getPersonLedgerEntries: (personId: string, filter?: LedgerFilter) => Promise<FinanceLedgerEntry[]>;
  recordMoneyGiven: (input: { personId: string; amount: number; paymentMethod: PaymentMethod; currencyCode?: CurrencyCode; transactionDate?: number; notes?: string; referenceNo?: string; projectId?: string | null; receiptUri?: string | null }) => Promise<FinanceTransaction>;
  recordMoneyReceived: (input: { personId: string; amount: number; paymentMethod: PaymentMethod; currencyCode?: CurrencyCode; transactionDate?: number; notes?: string; referenceNo?: string; projectId?: string | null; receiptUri?: string | null }) => Promise<FinanceTransaction>;
  recordBorrowing: (input: { personId: string; amount: number; paymentMethod: PaymentMethod; currencyCode?: CurrencyCode; transactionDate?: number; notes?: string; referenceNo?: string; projectId?: string | null; receiptUri?: string | null }) => Promise<FinanceTransaction>;
  recordLoanRepayment: (input: { personId: string; amount: number; paymentMethod: PaymentMethod; currencyCode?: CurrencyCode; paymentDate?: number; notes?: string; referenceNo?: string; projectId?: string | null; receiptUri?: string | null }) => Promise<FinancePayment>;
  recordRepaymentReceived: (input: { personId: string; amount: number; paymentMethod: PaymentMethod; currencyCode?: CurrencyCode; paymentDate?: number; notes?: string; referenceNo?: string; projectId?: string | null; receiptUri?: string | null }) => Promise<FinancePayment>;
  recordVendorRefund: (input: { purchaseId: string; personId: string; amount: number; paymentMethod: PaymentMethod; currencyCode?: CurrencyCode; paymentDate?: number; notes?: string; referenceNo?: string }) => Promise<FinancePayment>;
  recordPurchaseCredit: (input: { purchaseId: string; personId?: string; amount: number; notes?: string }) => Promise<DerivedPurchaseSummary>;

  loadReminders: (filter?: ReminderFilter) => Promise<void>;
  createReminder: (input: CreateReminderInput) => Promise<FinanceReminder>;
  updateReminder: (id: string, input: UpdateReminderInput) => Promise<FinanceReminder | null>;
  deleteReminder: (id: string) => Promise<boolean>;
  cancelReminder: (id: string) => Promise<FinanceReminder | null>;
  snoozeReminder: (id: string, snoozeOption: SnoozeOption, customDate?: number) => Promise<FinanceReminder | null>;
  completeReminder: (id: string) => Promise<{ reminder: FinanceReminder; nextReminder?: FinanceReminder }>;
  rescheduleActiveNotifications: () => Promise<number>;
}

export const useFinanceStore = create<FinanceState>((set, get) => ({
  categories: [],
  transactions: [],
  purchases: [],
  payments: [],
  people: [],
  peopleSummaries: {},
  reminders: [],
  cashFlowSummaries: [],
  activeProjectId: null, // default to global everyday finance
  isLoading: false,
  error: null,

  dashboardData: null,
  analyticsData: null,
  selectedCurrency: 'INR',
  selectedDateRange: { preset: 'all' },
  activeReportResult: null,
  isGeneratingReport: false,

  loadInitialData: async () => {
    set({ isLoading: true, error: null });
    try {
      const [categories, people] = await Promise.all([
        FinanceRepository.getCategories(),
        FinanceRepository.getPeople(),
      ]);
      set({ categories, people, isLoading: false });
      await get().loadProjectFinance(get().activeProjectId);
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load finance data', isLoading: false });
    }
  },

  loadProjectFinance: async (projectId?: string | null) => {
    set({ isLoading: true, error: null, activeProjectId: projectId });
    try {
      const transFilter: TransactionFilter =
        projectId === undefined ? { includeAllProjects: true } : { projectId };
      const purchFilter: PurchaseFilter =
        projectId === undefined ? { includeAllProjects: true } : { projectId };
      const remFilter: ReminderFilter =
        projectId === undefined ? { includeAllProjects: true } : { projectId };

      const [transactions, purchases, payments, cashFlowSummaries, people, peopleSummaries, reminders] = await Promise.all([
        FinanceRepository.getTransactions(transFilter),
        FinanceRepository.getPurchases(purchFilter),
        FinanceRepository.getPayments(projectId === undefined ? { includeAllProjects: true } : { projectId }),
        FinanceRepository.getCashFlowSummaries(projectId, projectId === undefined),
        FinanceRepository.getPeople(),
        FinanceRepository.getAllPeopleSummaries(),
        FinanceRepository.getReminders(remFilter),
      ]);

      set({
        transactions,
        purchases,
        payments,
        cashFlowSummaries,
        people,
        peopleSummaries,
        reminders,
        isLoading: false,
      });

      // Load dashboard and analytics in background
      get().loadDashboardAndAnalytics(projectId);
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load project finances', isLoading: false });
    }
  },

  setActiveProject: (projectId: string | null | undefined) => {
    set({ activeProjectId: projectId });
    get().loadProjectFinance(projectId);
  },

  createTransaction: async (input: CreateTransactionInput) => {
    set({ isLoading: true, error: null });
    try {
      const tx = await FinanceRepository.createTransaction(input);
      await get().loadProjectFinance(get().activeProjectId);
      return tx;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to create transaction', isLoading: false });
      throw err;
    }
  },

  updateTransaction: async (id: string, input: UpdateTransactionInput) => {
    try {
      const updated = await FinanceRepository.updateTransaction(id, input);
      await get().loadProjectFinance(get().activeProjectId);
      return updated;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update transaction' });
      throw err;
    }
  },

  voidTransaction: async (id: string, reason?: string) => {
    try {
      const ok = await FinanceRepository.voidTransaction(id, reason);
      if (ok) {
        await get().loadProjectFinance(get().activeProjectId);
      }
      return ok;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to void transaction' });
      throw err;
    }
  },

  deleteTransaction: async (id: string) => {
    try {
      const ok = await FinanceRepository.deleteTransaction(id);
      if (ok) {
        set((state) => ({
          transactions: state.transactions.filter((tx) => tx.id !== id),
        }));
        await get().loadProjectFinance(get().activeProjectId);
      }
      return ok;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to delete transaction' });
      throw err;
    }
  },

  createPurchase: async (input: CreatePurchaseInput) => {
    set({ isLoading: true, error: null });
    try {
      const purchase = await FinanceRepository.createPurchase(input);
      await get().loadProjectFinance(get().activeProjectId);
      return purchase;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to create purchase', isLoading: false });
      throw err;
    }
  },

  updatePurchase: async (id: string, input: UpdatePurchaseInput) => {
    try {
      const updated = await FinanceRepository.updatePurchase(id, input);
      set((state) => ({
        purchases: state.purchases.map((p) => (p.id === id ? updated : p)),
      }));
      await get().loadProjectFinance(get().activeProjectId);
      return updated;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update purchase' });
      throw err;
    }
  },

  recordPayment: async (input: RecordPaymentInput) => {
    set({ isLoading: true, error: null });
    try {
      const payment = await FinanceRepository.recordPayment(input);
      await get().loadProjectFinance(get().activeProjectId);
      return payment;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to record payment', isLoading: false });
      throw err;
    }
  },

  editPayment: async (id: string, input: EditPaymentInput) => {
    try {
      const updated = await FinanceRepository.editPayment(id, input);
      await get().loadProjectFinance(get().activeProjectId);
      return updated;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to edit payment' });
      throw err;
    }
  },

  voidPayment: async (id: string, reason?: string) => {
    try {
      const ok = await FinanceRepository.voidPayment(id, reason);
      if (ok) {
        await get().loadProjectFinance(get().activeProjectId);
      }
      return ok;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to void payment' });
      throw err;
    }
  },

  reversePayment: async (id: string, reason?: string) => {
    try {
      const reversed = await FinanceRepository.reversePayment(id, reason);
      await get().loadProjectFinance(get().activeProjectId);
      return reversed;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to reverse payment' });
      throw err;
    }
  },

  refundPayment: async (id: string, reason?: string) => {
    try {
      const refunded = await FinanceRepository.refundPayment(id, reason);
      await get().loadProjectFinance(get().activeProjectId);
      return refunded;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to refund payment' });
      throw err;
    }
  },

  recordPurchaseRefund: async (purchaseId: string, amount: number, notes?: string) => {
    try {
      const summary = await FinanceRepository.recordPurchaseRefund(purchaseId, amount, notes);
      await get().loadProjectFinance(get().activeProjectId);
      return summary;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to record refund' });
      throw err;
    }
  },

  getPaymentsByPurchase: async (purchaseId: string) => {
    return FinanceRepository.getPaymentsByPurchase(purchaseId);
  },

  getPurchaseSummary: async (purchaseId: string) => {
    return FinanceRepository.getPurchaseSummary(purchaseId);
  },

  createPerson: async (input: CreatePersonInput) => {
    try {
      const person = await FinanceRepository.createPerson(input);
      await get().loadPeople();
      return person;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to create person' });
      throw err;
    }
  },

  updatePerson: async (id: string, input: UpdatePersonInput) => {
    try {
      const updated = await FinanceRepository.updatePerson(id, input);
      await get().loadPeople();
      return updated;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update person' });
      throw err;
    }
  },

  deletePerson: async (id: string, softDelete = true) => {
    try {
      const ok = await FinanceRepository.deletePerson(id, softDelete);
      await get().loadPeople();
      return ok;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to delete person' });
      throw err;
    }
  },

  loadPeople: async (filter?: PersonFilter) => {
    try {
      const people = await FinanceRepository.getPeople(filter);
      const peopleSummaries = await FinanceRepository.getAllPeopleSummaries();
      set({ people, peopleSummaries });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load people' });
    }
  },

  loadPeopleSummaries: async (currencyCode?: CurrencyCode) => {
    try {
      const peopleSummaries = await FinanceRepository.getAllPeopleSummaries(currencyCode);
      set({ peopleSummaries });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load people summaries' });
    }
  },

  getPersonLedgerSummary: async (personId: string, currencyCode?: CurrencyCode) => {
    return FinanceRepository.getPersonLedgerSummary(personId, currencyCode);
  },

  getPersonLedgerEntries: async (personId: string, filter?: LedgerFilter) => {
    return FinanceRepository.getPersonLedgerEntries(personId, filter);
  },

  recordMoneyGiven: async (input) => {
    const tx = await FinanceRepository.recordMoneyGiven(input);
    await get().loadProjectFinance(get().activeProjectId);
    return tx;
  },

  recordMoneyReceived: async (input) => {
    const tx = await FinanceRepository.recordMoneyReceived(input);
    await get().loadProjectFinance(get().activeProjectId);
    return tx;
  },

  recordBorrowing: async (input) => {
    const tx = await FinanceRepository.recordBorrowing(input);
    await get().loadProjectFinance(get().activeProjectId);
    return tx;
  },

  recordLoanRepayment: async (input) => {
    const pay = await FinanceRepository.recordLoanRepayment(input);
    await get().loadProjectFinance(get().activeProjectId);
    return pay;
  },

  recordRepaymentReceived: async (input) => {
    const pay = await FinanceRepository.recordRepaymentReceived(input);
    await get().loadProjectFinance(get().activeProjectId);
    return pay;
  },

  recordVendorRefund: async (input) => {
    const pay = await FinanceRepository.recordVendorRefund(input);
    await get().loadProjectFinance(get().activeProjectId);
    return pay;
  },

  recordPurchaseCredit: async (input) => {
    const summary = await FinanceRepository.recordPurchaseCredit(input);
    await get().loadProjectFinance(get().activeProjectId);
    return summary;
  },

  loadReminders: async (filter?: ReminderFilter) => {
    try {
      const reminders = await FinanceRepository.getReminders(filter);
      set({ reminders });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load reminders' });
    }
  },

  createReminder: async (input: CreateReminderInput) => {
    const rem = await FinanceRepository.createReminder(input);
    await get().loadProjectFinance(get().activeProjectId);
    return rem;
  },

  updateReminder: async (id: string, input: UpdateReminderInput) => {
    const rem = await FinanceRepository.updateReminder(id, input);
    await get().loadProjectFinance(get().activeProjectId);
    return rem;
  },

  deleteReminder: async (id: string) => {
    const ok = await FinanceRepository.deleteReminder(id);
    await get().loadProjectFinance(get().activeProjectId);
    return ok;
  },

  cancelReminder: async (id: string) => {
    const rem = await FinanceRepository.cancelReminder(id);
    await get().loadProjectFinance(get().activeProjectId);
    return rem;
  },

  snoozeReminder: async (id: string, snoozeOption: SnoozeOption, customDate?: number) => {
    const rem = await FinanceRepository.snoozeReminder(id, snoozeOption, customDate);
    await get().loadProjectFinance(get().activeProjectId);
    return rem;
  },

  completeReminder: async (id: string) => {
    const res = await FinanceRepository.completeReminder(id);
    await get().loadProjectFinance(get().activeProjectId);
    return res;
  },

  rescheduleActiveNotifications: async () => {
    return FinanceRepository.rescheduleAllActiveReminders();
  },

  setSelectedCurrency: (currency: CurrencyCode) => {
    set({ selectedCurrency: currency });
    get().loadDashboardAndAnalytics(get().activeProjectId, currency, get().selectedDateRange);
  },

  setSelectedDateRange: (range: DateRangeFilter) => {
    set({ selectedDateRange: range });
    get().loadDashboardAndAnalytics(get().activeProjectId, get().selectedCurrency, range);
  },

  loadDashboardAndAnalytics: async (
    projectId?: string | null,
    currency?: CurrencyCode,
    dateRange?: DateRangeFilter
  ) => {
    try {
      const cur = currency || get().selectedCurrency;
      const dRange = dateRange || get().selectedDateRange;
      const targetProj = projectId !== undefined ? projectId : get().activeProjectId;

      const [dashboardData, analyticsData] = await Promise.all([
        FinanceReportService.getDashboardData(targetProj, cur, dRange),
        FinanceReportService.getAnalyticsData(targetProj, cur, dRange),
      ]);

      set({ dashboardData, analyticsData });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load dashboard data' });
    }
  },

  generateReport: async (reportType: FinanceReportType, filter: FinanceReportFilter) => {
    set({ isGeneratingReport: true });
    try {
      const result = await FinanceReportService.getReportData(reportType, filter);
      set({ activeReportResult: result, isGeneratingReport: false });
      return result;
    } catch (err: any) {
      set({ isGeneratingReport: false, error: err?.message || 'Failed to generate report' });
      throw err;
    }
  },
}));
