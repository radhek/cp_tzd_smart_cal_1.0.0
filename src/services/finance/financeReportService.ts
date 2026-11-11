import { getDatabase } from '../workspace/database';
import {
  CurrencyCode,
  FinanceReportType,
  FinancialDashboardData,
  FinancialAnalyticsData,
  FinanceReportFilter,
  FinanceReportResult,
  MonthlyCashFlowPoint,
  CategoryBreakdownItem,
  PaymentMethodBreakdownItem,
  TopEntityItem,
  PaymentMethod,
} from '../../types/finance';
import { DateRangeFilter, getDateRangeTimestamps } from '../../utils/dateFilterUtils';
import { DEFAULT_CURRENCY } from '../../utils/currencyUtils';

export class FinanceReportService {
  /**
   * Helper to construct safe project filtering clause and query parameters.
   * - undefined: All projects (no filter)
   * - null: Everyday personal finance only (project_id IS NULL)
   * - string: Specific project only (project_id = ?)
   */
  private static buildProjectFilter(
    projectId: string | null | undefined,
    tableColumn = 'project_id'
  ): { clause: string; params: any[] } {
    if (projectId === undefined) {
      return { clause: '1 = 1', params: [] };
    }
    if (projectId === null) {
      return { clause: `${tableColumn} IS NULL`, params: [] };
    }
    return { clause: `${tableColumn} = ?`, params: [projectId] };
  }

  /**
   * Generates comprehensive KPI metrics for the Financial Dashboard.
   * All metrics are strictly segregated by currencyCode and isolated by project.
   */
  static async getDashboardData(
    projectId: string | null | undefined,
    currencyCode: CurrencyCode = DEFAULT_CURRENCY,
    dateRange?: DateRangeFilter,
    referenceTime: number = Date.now()
  ): Promise<FinancialDashboardData> {
    const db = await getDatabase();
    const { start, end } = getDateRangeTimestamps(
      dateRange?.preset || 'all',
      dateRange?.startDate,
      dateRange?.endDate,
      referenceTime
    );

    const { clause: projectFilter, params: projectParams } = this.buildProjectFilter(
      projectId,
      'project_id'
    );
    const purProjectFilter = this.buildProjectFilter(projectId, 'pur.project_id').clause;

    // 1. Total Income (valid transactions of type 'income')
    const incomeRow = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(amount) as total FROM finance_transactions
       WHERE ${projectFilter} AND currency_code = ? AND type = 'income' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );
    const totalIncome = incomeRow?.total ?? 0;

    // 2. Total Direct Expenses (valid transactions of type 'expense')
    const expenseRow = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(amount) as total FROM finance_transactions
       WHERE ${projectFilter} AND currency_code = ? AND type = 'expense' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );
    const totalDirectExpenses = expenseRow?.total ?? 0;

    // 3. Total Purchase Value (invoiced purchase amount)
    const purchaseRow = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(final_payable_amount) as total FROM finance_purchases
       WHERE ${projectFilter} AND currency_code = ? AND status != 'cancelled'
         AND purchase_date >= ? AND purchase_date <= ?;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );
    const totalPurchaseValue = purchaseRow?.total ?? 0;

    // 4. Total Purchase Payments (cash paid towards purchases)
    const purchasePaymentRow = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(p.amount) as total FROM finance_payments p
       INNER JOIN finance_purchases pur ON p.purchase_id = pur.id
       WHERE ${purProjectFilter}
         AND p.currency_code = ? AND p.direction = 'outgoing' AND p.status = 'valid'
         AND p.payment_date >= ? AND p.payment_date <= ?;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );
    const totalPurchasePayments = purchasePaymentRow?.total ?? 0;

    // 5. Total Money Given (loans lent)
    const moneyGivenRow = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(amount) as total FROM finance_transactions
       WHERE ${projectFilter} AND currency_code = ? AND type = 'money_given' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );
    const totalMoneyGiven = moneyGivenRow?.total ?? 0;

    // 6. Total Money Received (loan repayments received)
    const moneyReceivedRow = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(amount) as total FROM finance_transactions
       WHERE ${projectFilter} AND currency_code = ? AND type = 'money_received' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );
    const totalMoneyReceived = moneyReceivedRow?.total ?? 0;

    // 7. Vendor refunds received (Cash inflow)
    const vendorRefundRow = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(p.amount) as total FROM finance_payments p
       INNER JOIN finance_purchases pur ON p.purchase_id = pur.id
       WHERE ${purProjectFilter}
         AND p.currency_code = ? AND p.direction = 'incoming' AND p.status = 'valid'
         AND p.payment_date >= ? AND p.payment_date <= ?;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );
    const totalVendorRefunds = vendorRefundRow?.total ?? 0;

    // 8. Loan repayments made (Cash outflow)
    const loanRepaymentRow = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(p.amount) as total FROM finance_payments p
       WHERE p.purchase_id IS NULL AND p.direction = 'outgoing' AND p.status = 'valid'
         AND p.currency_code = ? AND p.payment_date >= ? AND p.payment_date <= ?;`,
      currencyCode,
      start,
      end
    );
    const totalLoanRepayments = loanRepaymentRow?.total ?? 0;

    // 9. Total Receivables and Direct Payables from People Ledger (cumulative balance for currency)
    // Direct People Payables (non-purchase borrowings, loans from friends/family/contacts)
    const directPeopleLedgerRows = await db.getAllAsync<{ person_id: string; direction: string; total: number }>(
      `SELECT person_id, direction, SUM(amount) as total
       FROM finance_ledger_entries
       WHERE currency_code = ? AND is_void = 0 AND purchase_id IS NULL
       GROUP BY person_id, direction;`,
      currencyCode
    );

    const directPersonBalances: Record<string, number> = {};
    for (const r of directPeopleLedgerRows) {
      if (!directPersonBalances[r.person_id]) directPersonBalances[r.person_id] = 0;
      if (r.direction === 'debit') {
        directPersonBalances[r.person_id] += r.total;
      } else {
        directPersonBalances[r.person_id] -= r.total;
      }
    }

    let peoplePayables = 0;
    for (const bal of Object.values(directPersonBalances)) {
      if (bal < 0) {
        peoplePayables += Math.abs(bal);
      }
    }

    // Receivables: all net positive balances in ledger (money lent + vendor advances)
    const allLedgerRows = await db.getAllAsync<{ person_id: string; direction: string; total: number }>(
      `SELECT person_id, direction, SUM(amount) as total
       FROM finance_ledger_entries
       WHERE currency_code = ? AND is_void = 0
       GROUP BY person_id, direction;`,
      currencyCode
    );

    const allBalances: Record<string, number> = {};
    for (const r of allLedgerRows) {
      if (!allBalances[r.person_id]) allBalances[r.person_id] = 0;
      if (r.direction === 'debit') allBalances[r.person_id] += r.total;
      else allBalances[r.person_id] -= r.total;
    }

    let totalReceivables = 0;
    for (const bal of Object.values(allBalances)) {
      if (bal > 0) {
        totalReceivables += bal;
      }
    }

    // 10. Outstanding Purchase Amount (Unpaid purchase balances)
    const allPurchases = await db.getAllAsync<{
      id: string;
      final_payable_amount: number;
      credit_adjustment_amount?: number;
      refund_amount: number;
    }>(
      `SELECT id, final_payable_amount, credit_adjustment_amount, refund_amount FROM finance_purchases
       WHERE ${projectFilter} AND currency_code = ? AND status != 'cancelled';`,
      ...projectParams,
      currencyCode
    );

    let outstandingPurchases = 0;
    for (const pur of allPurchases) {
      const payRow = await db.getFirstAsync<{ paid: number | null }>(
        `SELECT SUM(amount) as paid FROM finance_payments
         WHERE purchase_id = ? AND direction = 'outgoing' AND status = 'valid';`,
        pur.id
      );
      const outgoingPaid = payRow?.paid ?? 0;
      const creditAdjustment = pur.credit_adjustment_amount ?? pur.refund_amount ?? 0;
      const adjustedPayable = Math.max(0, pur.final_payable_amount - creditAdjustment);
      // Outstanding payable is strictly adjusted payable minus valid outgoing payments.
      // Cash refunds are NOT subtracted from outgoing payments when computing outstanding debt.
      const outstanding = Math.max(0, adjustedPayable - outgoingPaid);
      outstandingPurchases += outstanding;
    }

    const totalPayables = peoplePayables + outstandingPurchases;

    // 11. Net Cash Flow = Cash Inflows - Cash Outflows
    const totalCashInflows = totalIncome + totalMoneyReceived + totalVendorRefunds;
    const totalCashOutflows = totalDirectExpenses + totalPurchasePayments + totalMoneyGiven + totalLoanRepayments;
    const netCashFlow = totalCashInflows - totalCashOutflows;

    // 12. Upcoming and Overdue Reminders
    const reminders = await db.getAllAsync<{
      type: string;
      amount: number | null;
      due_date: number;
      snoozed_until: number | null;
    }>(
      `SELECT type, amount, due_date, snoozed_until FROM finance_reminders
       WHERE ${projectFilter} AND currency_code = ? AND is_completed = 0 AND status != 'cancelled';`,
      ...projectParams,
      currencyCode
    );

    let upcomingPayments = 0;
    let overduePayments = 0;
    let upcomingReceivables = 0;
    let overdueReceivables = 0;

    for (const rem of reminders) {
      const effectiveDue = rem.snoozed_until && rem.snoozed_until > referenceTime ? rem.snoozed_until : rem.due_date;
      const isPast = effectiveDue < referenceTime;
      const amt = rem.amount || 0;

      const isPayable =
        rem.type === 'payment_due' ||
        rem.type === 'pay_person' ||
        rem.type === 'purchase_followup' ||
        rem.type === 'purchase_payment' ||
        rem.type === 'loan_repayment' ||
        rem.type === 'bill_payment' ||
        rem.type === 'expense_reminder';

      const isReceivable =
        rem.type === 'money_collection' ||
        rem.type === 'collect_money' ||
        rem.type === 'income_reminder';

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

  /**
   * Aggregates analytical datasets and chart distributions.
   */
  static async getAnalyticsData(
    projectId: string | null | undefined,
    currencyCode: CurrencyCode = DEFAULT_CURRENCY,
    dateRange?: DateRangeFilter,
    referenceTime: number = Date.now()
  ): Promise<FinancialAnalyticsData> {
    const db = await getDatabase();
    const dashboard = await this.getDashboardData(projectId, currencyCode, dateRange, referenceTime);
    const { start, end } = getDateRangeTimestamps(
      dateRange?.preset || 'all',
      dateRange?.startDate,
      dateRange?.endDate,
      referenceTime
    );

    const { clause: projectFilter, params: projectParams } = this.buildProjectFilter(
      projectId,
      'project_id'
    );
    const purProjectFilter = this.buildProjectFilter(projectId, 'pur.project_id').clause;

    // 1. Income vs Expense
    const incomeVsExpense = {
      income: dashboard.totalIncome,
      expense: dashboard.totalDirectExpenses + dashboard.totalPurchasePayments,
      net: dashboard.totalIncome - (dashboard.totalDirectExpenses + dashboard.totalPurchasePayments),
    };

    // 2. Monthly Trend: Past 6 months
    const monthlyTrend: MonthlyCashFlowPoint[] = [];
    const refDate = new Date(referenceTime);
    for (let i = 5; i >= 0; i--) {
      const d = new Date(refDate.getFullYear(), refDate.getMonth() - i, 1);
      const year = d.getFullYear();
      const month = d.getMonth();
      const mStart = new Date(year, month, 1, 0, 0, 0, 0).getTime();
      const mEnd = new Date(year, month + 1, 0, 23, 59, 59, 999).getTime();

      const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
      const monthLabel = d.toLocaleDateString([], { month: 'short' }) + ' ' + String(year).slice(2);

      // Inflow
      const inRow = await db.getFirstAsync<{ total: number | null }>(
        `SELECT SUM(amount) as total FROM finance_transactions
         WHERE ${projectFilter} AND currency_code = ? AND (type = 'income' OR type = 'money_received')
           AND is_void = 0 AND transaction_date >= ? AND transaction_date <= ?;`,
        ...projectParams,
        currencyCode,
        mStart,
        mEnd
      );

      // Outflow (Direct expense + purchase payment + money given)
      const outTxRow = await db.getFirstAsync<{ total: number | null }>(
        `SELECT SUM(amount) as total FROM finance_transactions
         WHERE ${projectFilter} AND currency_code = ? AND (type = 'expense' OR type = 'money_given')
           AND is_void = 0 AND transaction_date >= ? AND transaction_date <= ?;`,
        ...projectParams,
        currencyCode,
        mStart,
        mEnd
      );
      const outPayRow = await db.getFirstAsync<{ total: number | null }>(
        `SELECT SUM(p.amount) as total FROM finance_payments p
         INNER JOIN finance_purchases pur ON p.purchase_id = pur.id
         WHERE ${purProjectFilter}
           AND p.currency_code = ? AND p.direction = 'outgoing' AND p.status = 'valid'
           AND p.payment_date >= ? AND p.payment_date <= ?;`,
        ...projectParams,
        currencyCode,
        mStart,
        mEnd
      );

      const inflow = inRow?.total ?? 0;
      const outflow = (outTxRow?.total ?? 0) + (outPayRow?.total ?? 0);
      monthlyTrend.push({
        monthKey,
        monthLabel,
        year,
        month,
        inflow,
        outflow,
        net: inflow - outflow,
      });
    }

    // 3. Expense Category Breakdown
    const expCatRows = await db.getAllAsync<{ category_id: string | null; total: number; cnt: number }>(
      `SELECT category_id, SUM(amount) as total, COUNT(*) as cnt
       FROM finance_transactions
       WHERE ${projectFilter} AND currency_code = ? AND type = 'expense' AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?
       GROUP BY category_id ORDER BY total DESC;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );

    const allCats = await db.getAllAsync<{ id: string; name: string; color?: string }>(
      'SELECT id, name, color FROM finance_categories;'
    );
    const catMap = new Map(allCats.map((c) => [c.id, c]));

    const totalExpSum = expCatRows.reduce((acc, row) => acc + row.total, 0);
    const expenseCategories: CategoryBreakdownItem[] = expCatRows.map((row) => {
      const cat = row.category_id ? catMap.get(row.category_id) : null;
      return {
        categoryId: row.category_id || 'uncategorized',
        categoryName: cat?.name || 'General Expense',
        amount: row.total,
        count: row.cnt,
        percentage: totalExpSum > 0 ? Math.round((row.total / totalExpSum) * 100) : 0,
        color: cat?.color || '#3B82F6',
      };
    });

    // 4. Purchase Category Breakdown
    const purCatRows = await db.getAllAsync<{ category_id: string | null; total: number; cnt: number }>(
      `SELECT category_id, SUM(final_payable_amount) as total, COUNT(*) as cnt
       FROM finance_purchases
       WHERE ${projectFilter} AND currency_code = ? AND status != 'cancelled'
         AND purchase_date >= ? AND purchase_date <= ?
       GROUP BY category_id ORDER BY total DESC;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );

    const totalPurSum = purCatRows.reduce((acc, row) => acc + row.total, 0);
    const purchaseCategories: CategoryBreakdownItem[] = purCatRows.map((row) => {
      const cat = row.category_id ? catMap.get(row.category_id) : null;
      return {
        categoryId: row.category_id || 'uncategorized',
        categoryName: cat?.name || 'Standard Purchase',
        amount: row.total,
        count: row.cnt,
        percentage: totalPurSum > 0 ? Math.round((row.total / totalPurSum) * 100) : 0,
        color: cat?.color || '#F59E0B',
      };
    });

    // 5. Payment Methods Breakdown
    const methodCounts: Record<PaymentMethod, { amount: number; count: number }> = {
      cash: { amount: 0, count: 0 },
      upi: { amount: 0, count: 0 },
      bank_transfer: { amount: 0, count: 0 },
      debit_card: { amount: 0, count: 0 },
      credit_card: { amount: 0, count: 0 },
      cheque: { amount: 0, count: 0 },
      other: { amount: 0, count: 0 },
    };

    const txMethods = await db.getAllAsync<{ payment_method: string | null; total: number; cnt: number }>(
      `SELECT payment_method, SUM(amount) as total, COUNT(*) as cnt
       FROM finance_transactions
       WHERE ${projectFilter} AND currency_code = ? AND is_void = 0
         AND transaction_date >= ? AND transaction_date <= ?
       GROUP BY payment_method;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );

    for (const r of txMethods) {
      const m = (r.payment_method as PaymentMethod) || 'other';
      if (methodCounts[m]) {
        methodCounts[m].amount += r.total;
        methodCounts[m].count += r.cnt;
      }
    }

    const payMethods = await db.getAllAsync<{ payment_method: string | null; total: number; cnt: number }>(
      `SELECT p.payment_method, SUM(p.amount) as total, COUNT(*) as cnt
       FROM finance_payments p
       INNER JOIN finance_purchases pur ON p.purchase_id = pur.id
       WHERE ${purProjectFilter}
         AND p.currency_code = ? AND p.status = 'valid'
         AND p.payment_date >= ? AND p.payment_date <= ?
       GROUP BY p.payment_method;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );

    for (const r of payMethods) {
      const m = (r.payment_method as PaymentMethod) || 'other';
      if (methodCounts[m]) {
        methodCounts[m].amount += r.total;
        methodCounts[m].count += r.cnt;
      }
    }

    const totalMethodVolume = Object.values(methodCounts).reduce((acc, c) => acc + c.amount, 0);
    const paymentMethods: PaymentMethodBreakdownItem[] = Object.entries(methodCounts)
      .filter(([_, data]) => data.count > 0)
      .map(([method, data]) => ({
        method: method as PaymentMethod,
        amount: data.amount,
        count: data.count,
        percentage: totalMethodVolume > 0 ? Math.round((data.amount / totalMethodVolume) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    // 6. Top Vendors
    const vendorRows = await db.getAllAsync<{ vendor_id: string | null; total: number; cnt: number }>(
      `SELECT vendor_id, SUM(final_payable_amount) as total, COUNT(*) as cnt
       FROM finance_purchases
       WHERE ${projectFilter} AND currency_code = ? AND status != 'cancelled'
         AND purchase_date >= ? AND purchase_date <= ?
       GROUP BY vendor_id ORDER BY total DESC LIMIT 5;`,
      ...projectParams,
      currencyCode,
      start,
      end
    );

    const peopleList = await db.getAllAsync<{ id: string; name: string }>(
      'SELECT id, name FROM finance_people;'
    );
    const peopleMap = new Map(peopleList.map((p) => [p.id, p.name]));

    const topVendors: TopEntityItem[] = vendorRows.map((r) => ({
      id: r.vendor_id || 'general',
      name: (r.vendor_id && peopleMap.get(r.vendor_id)) || 'General Vendor',
      amount: r.total,
      subtext: `${r.cnt} purchases`,
    }));

    // 7. Top Debtors & Creditors (from people ledger)
    const personLedgers = await db.getAllAsync<{ person_id: string; direction: string; total: number }>(
      `SELECT person_id, direction, SUM(amount) as total
       FROM finance_ledger_entries
       WHERE currency_code = ? AND is_void = 0
       GROUP BY person_id, direction;`,
      currencyCode
    );

    const personNetMap: Record<string, number> = {};
    for (const r of personLedgers) {
      if (!personNetMap[r.person_id]) personNetMap[r.person_id] = 0;
      if (r.direction === 'debit') personNetMap[r.person_id] += r.total;
      else personNetMap[r.person_id] -= r.total;
    }

    const topDebtors: TopEntityItem[] = [];
    const topCreditors: TopEntityItem[] = [];

    for (const [pId, net] of Object.entries(personNetMap)) {
      const pName = peopleMap.get(pId) || 'Unknown Person';
      if (net > 0) {
        topDebtors.push({
          id: pId,
          name: pName,
          amount: net,
          subtext: 'Owes you',
        });
      } else if (net < 0) {
        topCreditors.push({
          id: pId,
          name: pName,
          amount: Math.abs(net),
          subtext: 'You owe',
        });
      }
    }

    topDebtors.sort((a, b) => b.amount - a.amount);
    topCreditors.sort((a, b) => b.amount - a.amount);

    return {
      incomeVsExpense,
      monthlyTrend,
      expenseCategories,
      purchaseCategories,
      paymentMethods,
      receivableVsPayable: {
        receivable: dashboard.totalReceivables,
        payable: dashboard.totalPayables,
        net: dashboard.totalReceivables - dashboard.totalPayables,
      },
      topExpenseCategories: expenseCategories.slice(0, 5),
      topVendors,
      topDebtors: topDebtors.slice(0, 5),
      topCreditors: topCreditors.slice(0, 5),
    };
  }

  /**
   * Generates detailed tabular data and summaries for all 10 report types.
   */
  static async getReportData(
    reportType: FinanceReportType,
    filter: FinanceReportFilter
  ): Promise<FinanceReportResult> {
    const db = await getDatabase();
    const currency = filter.currencyCode || DEFAULT_CURRENCY;
    const start = filter.startDate ?? 0;
    const end = filter.endDate ?? Date.now() + 86400000 * 365;

    const { clause: projectFilter, params: projectParams } = this.buildProjectFilter(
      filter.projectId,
      'project_id'
    );
    const purProjectFilter = this.buildProjectFilter(filter.projectId, 'pur.project_id').clause;

    switch (reportType) {
      case 'income': {
        const rows = await db.getAllAsync<any>(
          `SELECT t.*, c.name as category_name, p.name as person_name
           FROM finance_transactions t
           LEFT JOIN finance_categories c ON t.category_id = c.id
           LEFT JOIN finance_people p ON t.person_id = p.id
           WHERE ${projectFilter} AND t.currency_code = ? AND t.type = 'income' AND t.is_void = 0
             AND t.transaction_date >= ? AND t.transaction_date <= ?
           ORDER BY t.transaction_date DESC;`,
          ...projectParams,
          currency,
          start,
          end
        );
        const total = rows.reduce((sum, r) => sum + r.amount, 0);
        return {
          reportType,
          title: 'Income Report',
          currencyCode: currency,
          startDate: filter.startDate,
          endDate: filter.endDate,
          generatedAt: Date.now(),
          rows,
          summary: { totalIncome: total, count: rows.length },
        };
      }

      case 'expense': {
        const rows = await db.getAllAsync<any>(
          `SELECT t.*, c.name as category_name, p.name as person_name
           FROM finance_transactions t
           LEFT JOIN finance_categories c ON t.category_id = c.id
           LEFT JOIN finance_people p ON t.person_id = p.id
           WHERE ${projectFilter} AND t.currency_code = ? AND t.type = 'expense' AND t.is_void = 0
             AND t.transaction_date >= ? AND t.transaction_date <= ?
           ORDER BY t.transaction_date DESC;`,
          ...projectParams,
          currency,
          start,
          end
        );
        const total = rows.reduce((sum, r) => sum + r.amount, 0);
        return {
          reportType,
          title: 'Direct Expenses Report',
          currencyCode: currency,
          startDate: filter.startDate,
          endDate: filter.endDate,
          generatedAt: Date.now(),
          rows,
          summary: { totalExpense: total, count: rows.length },
        };
      }

      case 'purchase': {
        const rows = await db.getAllAsync<any>(
          `SELECT pur.*, p.name as vendor_name, c.name as category_name
           FROM finance_purchases pur
           LEFT JOIN finance_people p ON pur.vendor_id = p.id
           LEFT JOIN finance_categories c ON pur.category_id = c.id
           WHERE ${purProjectFilter} AND pur.currency_code = ? AND pur.status != 'cancelled'
             AND pur.purchase_date >= ? AND pur.purchase_date <= ?
           ORDER BY pur.purchase_date DESC;`,
          ...projectParams,
          currency,
          start,
          end
        );

        let totalPayable = 0;
        let totalPaid = 0;
        let totalOutstanding = 0;
        let totalCashRefunds = 0;
        let totalCreditAdjustments = 0;

        for (const row of rows) {
          const payRow = await db.getFirstAsync<{ paid: number | null }>(
            `SELECT SUM(amount) as paid FROM finance_payments
             WHERE purchase_id = ? AND direction = 'outgoing' AND status = 'valid';`,
            row.id
          );
          const refRow = await db.getFirstAsync<{ refunds: number | null }>(
            `SELECT SUM(amount) as refunds FROM finance_payments
             WHERE purchase_id = ? AND direction = 'incoming' AND status = 'valid';`,
            row.id
          );
          const outgoingPaid = payRow?.paid ?? 0;
          const incomingRefunds = refRow?.refunds ?? 0;
          const creditAdjustment = row.credit_adjustment_amount ?? row.refund_amount ?? 0;
          const adjustedPayable = Math.max(0, row.final_payable_amount - creditAdjustment);
          const outstanding = Math.max(0, adjustedPayable - outgoingPaid);

          row.paidAmount = outgoingPaid;
          row.refundAmount = incomingRefunds;
          row.creditAdjustmentAmount = creditAdjustment;
          row.adjustedPayableAmount = adjustedPayable;
          row.netPaidAmount = outgoingPaid - incomingRefunds;
          row.outstandingAmount = outstanding;

          totalPayable += row.final_payable_amount;
          totalPaid += outgoingPaid;
          totalCashRefunds += incomingRefunds;
          totalCreditAdjustments += creditAdjustment;
          totalOutstanding += outstanding;
        }

        return {
          reportType,
          title: 'Purchases & Procurement Report',
          currencyCode: currency,
          startDate: filter.startDate,
          endDate: filter.endDate,
          generatedAt: Date.now(),
          rows,
          summary: {
            totalPurchaseValue: totalPayable,
            totalPaid,
            totalCashRefunds,
            totalCreditAdjustments,
            totalOutstanding,
            count: rows.length,
          },
        };
      }

      case 'payment': {
        const pProjectFilter = this.buildProjectFilter(filter.projectId, 'p.project_id').clause;
        const rows = await db.getAllAsync<any>(
          `SELECT p.*, pur.title as purchase_title, pers.name as person_name
           FROM finance_payments p
           LEFT JOIN finance_purchases pur ON p.purchase_id = pur.id
           LEFT JOIN finance_people pers ON p.person_id = pers.id
           WHERE ${pProjectFilter} AND p.currency_code = ? AND p.status = 'valid'
             AND p.payment_date >= ? AND p.payment_date <= ?
           ORDER BY p.payment_date DESC;`,
          ...projectParams,
          currency,
          start,
          end
        );

        let totalIncoming = 0;
        let totalOutgoing = 0;
        for (const r of rows) {
          if (r.direction === 'incoming') totalIncoming += r.amount;
          else totalOutgoing += r.amount;
        }

        return {
          reportType,
          title: 'Payments & Settlements Report',
          currencyCode: currency,
          startDate: filter.startDate,
          endDate: filter.endDate,
          generatedAt: Date.now(),
          rows,
          summary: {
            totalIncoming,
            totalOutgoing,
            netPaid: totalOutgoing - totalIncoming,
            count: rows.length,
          },
        };
      }

      case 'outstanding_payables': {
        // Purchases with outstanding balance
        const purchases = await db.getAllAsync<any>(
          `SELECT pur.*, p.name as vendor_name
           FROM finance_purchases pur
           LEFT JOIN finance_people p ON pur.vendor_id = p.id
           WHERE ${purProjectFilter} AND pur.currency_code = ? AND pur.status != 'cancelled';`,
          ...projectParams,
          currency
        );

        const payableItems: any[] = [];
        let totalOutstandingPurchases = 0;

        for (const pur of purchases) {
          const payRow = await db.getFirstAsync<{ paid: number | null }>(
            `SELECT SUM(amount) as paid FROM finance_payments
             WHERE purchase_id = ? AND direction = 'outgoing' AND status = 'valid';`,
            pur.id
          );
          const outgoingPaid = payRow?.paid ?? 0;
          const creditAdjustment = pur.credit_adjustment_amount ?? pur.refund_amount ?? 0;
          const adjustedPayable = Math.max(0, pur.final_payable_amount - creditAdjustment);
          const outstanding = Math.max(0, adjustedPayable - outgoingPaid);

          if (outstanding > 0) {
            totalOutstandingPurchases += outstanding;
            payableItems.push({
              id: pur.id,
              type: 'purchase',
              title: pur.title,
              counterparty: pur.vendor_name || 'Vendor',
              vendor_name: pur.vendor_name || 'Vendor',
              totalAmount: pur.final_payable_amount,
              adjustedAmount: adjustedPayable,
              paidAmount: outgoingPaid,
              outstandingAmount: outstanding,
              outstanding_amount: outstanding,
              date: pur.purchase_date,
              dueDate: pur.due_date,
              due_date: pur.due_date,
            });
          }
        }

        // People whom we owe money (negative net balance)
        const peopleList = await db.getAllAsync<{ id: string; name: string; role: string }>(
          'SELECT id, name, role FROM finance_people;'
        );

        let totalPeoplePayables = 0;
        for (const p of peopleList) {
          const debRow = await db.getFirstAsync<{ s: number | null }>(
            `SELECT SUM(amount) as s FROM finance_ledger_entries WHERE person_id = ? AND direction = 'debit' AND currency_code = ? AND is_void = 0 AND purchase_id IS NULL;`,
            p.id,
            currency
          );
          const credRow = await db.getFirstAsync<{ s: number | null }>(
            `SELECT SUM(amount) as s FROM finance_ledger_entries WHERE person_id = ? AND direction = 'credit' AND currency_code = ? AND is_void = 0 AND purchase_id IS NULL;`,
            p.id,
            currency
          );
          const net = (debRow?.s ?? 0) - (credRow?.s ?? 0);
          if (net < 0) {
            const payableAmt = Math.abs(net);
            totalPeoplePayables += payableAmt;
            payableItems.push({
              id: p.id,
              type: 'person_credit',
              title: `Owed to ${p.name}`,
              counterparty: `${p.name} (${p.role})`,
              vendor_name: p.name,
              totalAmount: credRow?.s ?? 0,
              paidAmount: debRow?.s ?? 0,
              outstandingAmount: payableAmt,
              outstanding_amount: payableAmt,
              date: Date.now(),
            });
          }
        }

        return {
          reportType,
          title: 'Outstanding Payables Report',
          currencyCode: currency,
          generatedAt: Date.now(),
          rows: payableItems,
          summary: {
            totalOutstandingPurchases,
            totalPeoplePayables,
            totalPayables: totalOutstandingPurchases + totalPeoplePayables,
            count: payableItems.length,
          },
        };
      }

      case 'outstanding_receivables': {
        const peopleList = await db.getAllAsync<{ id: string; name: string; role: string; phone: string | null }>(
          'SELECT id, name, role, phone FROM finance_people;'
        );

        const receivableItems: any[] = [];
        let totalReceivables = 0;

        for (const p of peopleList) {
          const debRow = await db.getFirstAsync<{ s: number | null }>(
            `SELECT SUM(amount) as s FROM finance_ledger_entries WHERE person_id = ? AND direction = 'debit' AND currency_code = ? AND is_void = 0;`,
            p.id,
            currency
          );
          const credRow = await db.getFirstAsync<{ s: number | null }>(
            `SELECT SUM(amount) as s FROM finance_ledger_entries WHERE person_id = ? AND direction = 'credit' AND currency_code = ? AND is_void = 0;`,
            p.id,
            currency
          );
          const net = (debRow?.s ?? 0) - (credRow?.s ?? 0);
          if (net > 0) {
            totalReceivables += net;
            receivableItems.push({
              personId: p.id,
              name: p.name,
              person_name: p.name,
              role: p.role,
              person_type: p.role,
              phone: p.phone,
              mobile_number: p.phone,
              totalLent: debRow?.s ?? 0,
              totalRepaid: credRow?.s ?? 0,
              outstandingReceivable: net,
              receivableAmount: net,
              receivable_amount: net,
            });
          }
        }

        receivableItems.sort((a, b) => b.outstandingReceivable - a.outstandingReceivable);

        return {
          reportType,
          title: 'Outstanding Receivables Report',
          currencyCode: currency,
          generatedAt: Date.now(),
          rows: receivableItems,
          summary: {
            totalReceivables,
            count: receivableItems.length,
          },
        };
      }

      case 'person_ledger': {
        const targetPersonId = filter.personId;
        const whereClauses = ['l.currency_code = ?', 'l.is_void = 0'];
        const params: any[] = [currency];

        if (targetPersonId) {
          whereClauses.push('l.person_id = ?');
          params.push(targetPersonId);
        }
        if (filter.startDate) {
          whereClauses.push('l.entry_date >= ?');
          params.push(filter.startDate);
        }
        if (filter.endDate) {
          whereClauses.push('l.entry_date <= ?');
          params.push(filter.endDate);
        }

        const rows = await db.getAllAsync<any>(
          `SELECT l.*, p.name as person_name, p.role as person_role
           FROM finance_ledger_entries l
           INNER JOIN finance_people p ON l.person_id = p.id
           WHERE ${whereClauses.join(' AND ')}
           ORDER BY l.entry_date DESC;`,
          ...params
        );

        let totalDebit = 0;
        let totalCredit = 0;
        for (const r of rows) {
          if (r.direction === 'debit') totalDebit += r.amount;
          else totalCredit += r.amount;
        }

        return {
          reportType,
          title: 'Person-wise Ledger Report',
          currencyCode: currency,
          startDate: filter.startDate,
          endDate: filter.endDate,
          generatedAt: Date.now(),
          rows,
          summary: {
            totalDebit,
            totalCredit,
            netBalance: totalDebit - totalCredit,
            count: rows.length,
          },
        };
      }

      case 'vendor_purchases': {
        const vendors = await db.getAllAsync<{ id: string; name: string }>(
          `SELECT DISTINCT p.id, p.name
           FROM finance_people p
           INNER JOIN finance_purchases pur ON pur.vendor_id = p.id
           WHERE pur.currency_code = ? AND pur.status != 'cancelled';`,
          currency
        );

        const vendorStats: any[] = [];
        let grandPurchases = 0;
        let grandPaid = 0;
        let grandOutstanding = 0;

        for (const v of vendors) {
          const purRows = await db.getAllAsync<any>(
            `SELECT * FROM finance_purchases
             WHERE vendor_id = ? AND currency_code = ? AND status != 'cancelled'
               AND purchase_date >= ? AND purchase_date <= ?;`,
            v.id,
            currency,
            start,
            end
          );

          if (purRows.length === 0) continue;

          let vTotal = 0;
          let vPaid = 0;
          let vRefunds = 0;
          let vCreditAdjustments = 0;
          let vOutstanding = 0;

          for (const p of purRows) {
            const payRow = await db.getFirstAsync<{ paid: number | null }>(
              `SELECT SUM(amount) as paid FROM finance_payments
               WHERE purchase_id = ? AND direction = 'outgoing' AND status = 'valid';`,
              p.id
            );
            const refRow = await db.getFirstAsync<{ refunds: number | null }>(
              `SELECT SUM(amount) as refunds FROM finance_payments
               WHERE purchase_id = ? AND direction = 'incoming' AND status = 'valid';`,
              p.id
            );
            const paid = payRow?.paid ?? 0;
            const refunds = refRow?.refunds ?? 0;
            const creditAdjustment = p.credit_adjustment_amount ?? p.refund_amount ?? 0;
            const adjustedPayable = Math.max(0, p.final_payable_amount - creditAdjustment);
            const outstanding = Math.max(0, adjustedPayable - paid);

            vTotal += p.final_payable_amount;
            vPaid += paid;
            vRefunds += refunds;
            vCreditAdjustments += creditAdjustment;
            vOutstanding += outstanding;
          }

          grandPurchases += vTotal;
          grandPaid += vPaid;
          grandOutstanding += vOutstanding;

          vendorStats.push({
            vendorId: v.id,
            vendorName: v.name,
            totalPurchases: vTotal,
            totalPaid: vPaid,
            totalRefunds: vRefunds,
            totalCreditAdjustments: vCreditAdjustments,
            netPaid: vPaid - vRefunds,
            outstandingAmount: vOutstanding,
            purchaseCount: purRows.length,
            // Cross-compatible keys for views
            vendor_name: v.name,
            total_purchased: vTotal,
            total_paid: vPaid,
            total_outstanding: vOutstanding,
            purchase_count: purRows.length,
          });
        }

        vendorStats.sort((a, b) => b.totalPurchases - a.totalPurchases);

        return {
          reportType,
          title: 'Vendor-wise Purchase Report',
          currencyCode: currency,
          startDate: filter.startDate,
          endDate: filter.endDate,
          generatedAt: Date.now(),
          rows: vendorStats,
          summary: {
            totalPurchases: grandPurchases,
            totalPaid: grandPaid,
            totalOutstanding: grandOutstanding,
            vendorCount: vendorStats.length,
          },
        };
      }

      case 'cash_flow': {
        const dashboard = await this.getDashboardData(filter.projectId, currency, {
          preset: 'custom',
          startDate: filter.startDate,
          endDate: filter.endDate,
        });

        const flowItems = [
          { item: 'Operating Income', title: 'Operating Income', direction: 'inflow', amount: dashboard.totalIncome },
          { item: 'Money Received / Loan Collections', title: 'Money Received / Loan Collections', direction: 'inflow', amount: dashboard.totalMoneyReceived },
          { item: 'Direct Operational Expenses', title: 'Direct Operational Expenses', direction: 'outflow', amount: dashboard.totalDirectExpenses },
          { item: 'Purchase & Supplier Payments', title: 'Purchase & Supplier Payments', direction: 'outflow', amount: dashboard.totalPurchasePayments },
          { item: 'Money Given / Loans Lent', title: 'Money Given / Loans Lent', direction: 'outflow', amount: dashboard.totalMoneyGiven },
        ];

        const totalInflows = dashboard.totalIncome + dashboard.totalMoneyReceived;
        const totalOutflows = dashboard.totalDirectExpenses + dashboard.totalPurchasePayments + dashboard.totalMoneyGiven;

        return {
          reportType,
          title: 'Cash Flow Statement Report',
          currencyCode: currency,
          startDate: filter.startDate,
          endDate: filter.endDate,
          generatedAt: Date.now(),
          rows: flowItems,
          summary: {
            totalInflow: totalInflows,
            totalOutflow: totalOutflows,
            netCashFlow: dashboard.netCashFlow,
          },
        };
      }

      case 'category_expenses': {
        const catRows = await db.getAllAsync<{ category_id: string | null; total: number; cnt: number }>(
          `SELECT category_id, SUM(amount) as total, COUNT(*) as cnt
           FROM finance_transactions
           WHERE ${projectFilter} AND currency_code = ? AND type = 'expense' AND is_void = 0
             AND transaction_date >= ? AND transaction_date <= ?
           GROUP BY category_id ORDER BY total DESC;`,
          ...projectParams,
          currency,
          start,
          end
        );

        const allCats = await db.getAllAsync<{ id: string; name: string }>(
          'SELECT id, name FROM finance_categories;'
        );
        const catMap = new Map(allCats.map((c) => [c.id, c.name]));
        const grandTotal = catRows.reduce((sum, r) => sum + r.total, 0);

        const rows = catRows.map((r) => ({
          categoryId: r.category_id || 'uncategorized',
          categoryName: (r.category_id && catMap.get(r.category_id)) || 'General Expense',
          category_name: (r.category_id && catMap.get(r.category_id)) || 'General Expense',
          totalAmount: r.total,
          total_amount: r.total,
          transactionCount: r.cnt,
          transaction_count: r.cnt,
          percentage: grandTotal > 0 ? Math.round((r.total / grandTotal) * 100) : 0,
        }));

        return {
          reportType,
          title: 'Category-wise Expense Report',
          currencyCode: currency,
          startDate: filter.startDate,
          endDate: filter.endDate,
          generatedAt: Date.now(),
          rows,
          summary: {
            totalExpense: grandTotal,
            categoryCount: rows.length,
          },
        };
      }

      default:
        throw new Error(`Unsupported report type: ${reportType}`);
    }
  }
}
