import {
  CurrencyCode,
  FinanceReportResult,
  FinancialDashboardData,
  FinancePerson,
  FinancePurchase,
  FinancePayment,
  FinanceLedgerEntry,
} from '../../types/finance';
import { formatCurrency, formatCurrencyAmountOnly } from '../../utils/currencyUtils';

export class FinanceExportService {
  /**
   * Generates standard CSV string for any FinanceReportResult.
   */
  static generateReportCsv(report: FinanceReportResult): string {
    const lines: string[] = [];

    // Header Metadata
    lines.push(`"REPORT","${escapeCsv(report.title)}"`);
    lines.push(`"CURRENCY","${escapeCsv(report.currencyCode)}"`);
    lines.push(`"GENERATED_AT","${new Date(report.generatedAt).toISOString()}"`);
    if (report.startDate || report.endDate) {
      const s = report.startDate ? new Date(report.startDate).toLocaleDateString() : 'Start';
      const e = report.endDate && report.endDate !== Infinity ? new Date(report.endDate).toLocaleDateString() : 'Present';
      lines.push(`"DATE_RANGE","${s} - ${e}"`);
    }
    lines.push(''); // Blank separator

    if (report.rows.length === 0) {
      lines.push('"No records found matching the selected filters"');
      return lines.join('\n');
    }

    // Determine columns based on reportType
    switch (report.reportType) {
      case 'income':
      case 'expense': {
        lines.push('"Date","Title","Category","Payment Method","Amount","Status"');
        for (const r of report.rows) {
          const d = new Date(r.transaction_date).toLocaleDateString();
          const amt = formatCurrencyAmountOnly(r.amount);
          lines.push(
            `"${d}","${escapeCsv(r.title)}","${escapeCsv(r.category_name || 'General')}","${r.payment_method || 'other'}","${amt}","${r.is_void ? 'Void' : 'Valid'}"`
          );
        }
        lines.push('');
        if (report.summary.totalIncome !== undefined) {
          lines.push(`"TOTAL INCOME","${formatCurrencyAmountOnly(report.summary.totalIncome as number)}"`);
        }
        if (report.summary.totalExpense !== undefined) {
          lines.push(`"TOTAL EXPENSE","${formatCurrencyAmountOnly(report.summary.totalExpense as number)}"`);
        }
        break;
      }

      case 'purchase': {
        lines.push('"Date","Title","Vendor","Category","Subtotal","Discount","Tax","Final Payable","Credit Adjustment","Adjusted Payable","Paid","Cash Refund","Outstanding","Status"');
        for (const r of report.rows) {
          const d = new Date(r.purchase_date).toLocaleDateString();
          lines.push(
            `"${d}","${escapeCsv(r.title)}","${escapeCsv(r.vendor_name || 'Vendor')}","${escapeCsv(r.category_name || 'Purchase')}","${formatCurrencyAmountOnly(r.subtotal)}","${formatCurrencyAmountOnly(r.discount_amount)}","${formatCurrencyAmountOnly(r.tax_amount)}","${formatCurrencyAmountOnly(r.final_payable_amount)}","${formatCurrencyAmountOnly(r.creditAdjustmentAmount || 0)}","${formatCurrencyAmountOnly(r.adjustedPayableAmount ?? r.final_payable_amount)}","${formatCurrencyAmountOnly(r.paidAmount || 0)}","${formatCurrencyAmountOnly(r.refundAmount || 0)}","${formatCurrencyAmountOnly(r.outstandingAmount || 0)}","${r.status}"`
          );
        }
        lines.push('');
        lines.push(`"TOTAL PURCHASE VALUE","${formatCurrencyAmountOnly(report.summary.totalPurchaseValue as number)}"`);
        lines.push(`"TOTAL CREDIT ADJUSTMENTS","${formatCurrencyAmountOnly((report.summary.totalCreditAdjustments as number) || 0)}"`);
        lines.push(`"TOTAL PAID","${formatCurrencyAmountOnly(report.summary.totalPaid as number)}"`);
        lines.push(`"TOTAL CASH REFUNDS","${formatCurrencyAmountOnly((report.summary.totalCashRefunds as number) || 0)}"`);
        lines.push(`"TOTAL OUTSTANDING","${formatCurrencyAmountOnly(report.summary.totalOutstanding as number)}"`);
        break;
      }

      case 'payment': {
        lines.push('"Date","Direction","Payment Method","Amount","Purchase / Reference","Counterparty","Status"');
        for (const r of report.rows) {
          const d = new Date(r.payment_date).toLocaleDateString();
          lines.push(
            `"${d}","${r.direction}","${r.payment_method || 'other'}","${formatCurrencyAmountOnly(r.amount)}","${escapeCsv(r.purchase_title || 'Direct')}","${escapeCsv(r.person_name || 'General')}","${r.status}"`
          );
        }
        lines.push('');
        lines.push(`"TOTAL INCOMING","${formatCurrencyAmountOnly(report.summary.totalIncoming as number)}"`);
        lines.push(`"TOTAL OUTGOING","${formatCurrencyAmountOnly(report.summary.totalOutgoing as number)}"`);
        lines.push(`"NET PAID","${formatCurrencyAmountOnly(report.summary.netPaid as number)}"`);
        break;
      }

      case 'outstanding_payables': {
        lines.push('"Date","Type","Title","Counterparty","Total Invoiced","Paid","Outstanding Payable"');
        for (const r of report.rows) {
          const d = new Date(r.date).toLocaleDateString();
          lines.push(
            `"${d}","${r.type}","${escapeCsv(r.title)}","${escapeCsv(r.counterparty)}","${formatCurrencyAmountOnly(r.totalAmount)}","${formatCurrencyAmountOnly(r.paidAmount)}","${formatCurrencyAmountOnly(r.outstandingAmount)}"`
          );
        }
        lines.push('');
        lines.push(`"TOTAL OUTSTANDING PAYABLES","${formatCurrencyAmountOnly(report.summary.totalPayables as number)}"`);
        break;
      }

      case 'outstanding_receivables': {
        lines.push('"Name","Role","Phone","Total Lent","Total Repaid","Outstanding Receivable"');
        for (const r of report.rows) {
          lines.push(
            `"${escapeCsv(r.name)}","${r.role}","${r.phone || ''}","${formatCurrencyAmountOnly(r.totalLent)}","${formatCurrencyAmountOnly(r.totalRepaid)}","${formatCurrencyAmountOnly(r.outstandingReceivable)}"`
          );
        }
        lines.push('');
        lines.push(`"TOTAL OUTSTANDING RECEIVABLES","${formatCurrencyAmountOnly(report.summary.totalReceivables as number)}"`);
        break;
      }

      case 'person_ledger': {
        lines.push('"Date","Person","Description","Debit (Owed to Us)","Credit (We Owe)","Status"');
        for (const r of report.rows) {
          const d = new Date(r.entry_date).toLocaleDateString();
          const deb = r.direction === 'debit' ? formatCurrencyAmountOnly(r.amount) : '0.00';
          const cred = r.direction === 'credit' ? formatCurrencyAmountOnly(r.amount) : '0.00';
          lines.push(`"${d}","${escapeCsv(r.person_name)}","${escapeCsv(r.description)}","${deb}","${cred}","${r.is_void ? 'Void' : 'Valid'}"`);
        }
        lines.push('');
        lines.push(`"TOTAL DEBIT","${formatCurrencyAmountOnly(report.summary.totalDebit as number)}"`);
        lines.push(`"TOTAL CREDIT","${formatCurrencyAmountOnly(report.summary.totalCredit as number)}"`);
        lines.push(`"NET BALANCE","${formatCurrencyAmountOnly(report.summary.netBalance as number)}"`);
        break;
      }

      case 'vendor_purchases': {
        lines.push('"Vendor Name","Total Purchases","Total Paid","Refunds Received","Net Cash Outflow","Outstanding Amount","Purchase Count"');
        for (const r of report.rows) {
          lines.push(
            `"${escapeCsv(r.vendorName)}","${formatCurrencyAmountOnly(r.totalPurchases)}","${formatCurrencyAmountOnly(r.totalPaid)}","${formatCurrencyAmountOnly(r.totalRefunds || 0)}","${formatCurrencyAmountOnly(r.netPaid ?? (r.totalPaid - (r.totalRefunds || 0)))}","${formatCurrencyAmountOnly(r.outstandingAmount)}","${r.purchaseCount}"`
          );
        }
        lines.push('');
        lines.push(`"GRAND TOTAL PURCHASES","${formatCurrencyAmountOnly(report.summary.totalPurchases as number)}"`);
        lines.push(`"GRAND TOTAL PAID","${formatCurrencyAmountOnly(report.summary.totalPaid as number)}"`);
        lines.push(`"GRAND TOTAL OUTSTANDING","${formatCurrencyAmountOnly(report.summary.totalOutstanding as number)}"`);
        break;
      }

      case 'cash_flow': {
        lines.push('"Cash Flow Item","Direction","Amount"');
        for (const r of report.rows) {
          lines.push(`"${escapeCsv(r.item)}","${r.direction}","${formatCurrencyAmountOnly(r.amount)}"`);
        }
        lines.push('');
        lines.push(`"TOTAL INFLOW","${formatCurrencyAmountOnly(report.summary.totalInflow as number)}"`);
        lines.push(`"TOTAL OUTFLOW","${formatCurrencyAmountOnly(report.summary.totalOutflow as number)}"`);
        lines.push(`"NET CASH FLOW","${formatCurrencyAmountOnly(report.summary.netCashFlow as number)}"`);
        break;
      }

      case 'category_expenses': {
        lines.push('"Category","Total Amount","Percentage","Transaction Count"');
        for (const r of report.rows) {
          lines.push(`"${escapeCsv(r.categoryName)}","${formatCurrencyAmountOnly(r.totalAmount)}","${r.percentage}%","${r.transactionCount}"`);
        }
        lines.push('');
        lines.push(`"TOTAL EXPENSES","${formatCurrencyAmountOnly(report.summary.totalExpense as number)}"`);
        break;
      }

      default:
        lines.push('"Data exported successfully"');
    }

    return lines.join('\n');
  }

  /**
   * Generates a beautifully styled, print-ready HTML document for any FinanceReportResult.
   */
  static generateReportHtml(report: FinanceReportResult, projectName?: string): string {
    const title = report.title;
    const currency = report.currencyCode;
    const projectHeader = projectName ? `Project: ${projectName}` : 'Everyday Personal Finance';
    const dateRangeStr =
      report.startDate || report.endDate
        ? `${report.startDate ? new Date(report.startDate).toLocaleDateString() : 'Start'} – ${
            report.endDate && report.endDate !== Infinity ? new Date(report.endDate).toLocaleDateString() : 'Present'
          }`
        : 'All Time';

    let tableHeaders = '';
    let tableRows = '';
    let summaryHtml = '';

    if (report.rows.length === 0) {
      tableRows = `<tr><td colspan="6" style="text-align: center; padding: 24px; color: #64748B;">No records found for the selected filters.</td></tr>`;
    } else {
      switch (report.reportType) {
        case 'income':
        case 'expense':
          tableHeaders = `<th>Date</th><th>Title</th><th>Category</th><th>Method</th><th style="text-align:right;">Amount</th>`;
          tableRows = report.rows
            .map((r) => {
              const d = new Date(r.transaction_date).toLocaleDateString();
              const amt = formatCurrency(r.amount, currency);
              return `<tr>
                <td>${d}</td>
                <td><strong>${escapeHtml(r.title)}</strong></td>
                <td>${escapeHtml(r.category_name || 'General')}</td>
                <td>${escapeHtml(r.payment_method || 'other')}</td>
                <td style="text-align:right; font-weight:bold;">${amt}</td>
              </tr>`;
            })
            .join('');
          break;

        case 'purchase':
          tableHeaders = `<th>Date</th><th>Title</th><th>Vendor</th><th style="text-align:right;">Final Payable</th><th style="text-align:right;">Credit Adj</th><th style="text-align:right;">Adjusted</th><th style="text-align:right;">Paid</th><th style="text-align:right;">Cash Refund</th><th style="text-align:right;">Outstanding</th><th>Status</th>`;
          tableRows = report.rows
            .map((r) => {
              const d = new Date(r.purchase_date).toLocaleDateString();
              return `<tr>
                <td>${d}</td>
                <td><strong>${escapeHtml(r.title)}</strong></td>
                <td>${escapeHtml(r.vendor_name || 'Vendor')}</td>
                <td style="text-align:right; font-weight:bold;">${formatCurrency(r.final_payable_amount, currency)}</td>
                <td style="text-align:right;">${formatCurrency(r.creditAdjustmentAmount || 0, currency)}</td>
                <td style="text-align:right; font-weight:bold;">${formatCurrency(r.adjustedPayableAmount ?? r.final_payable_amount, currency)}</td>
                <td style="text-align:right; color:#10B981;">${formatCurrency(r.paidAmount || 0, currency)}</td>
                <td style="text-align:right; color:#3B82F6;">${formatCurrency(r.refundAmount || 0, currency)}</td>
                <td style="text-align:right; color:${r.outstandingAmount > 0 ? '#EF4444' : '#10B981'}; font-weight:bold;">${formatCurrency(r.outstandingAmount || 0, currency)}</td>
                <td><span class="badge">${escapeHtml(r.status.toUpperCase())}</span></td>
              </tr>`;
            })
            .join('');
          break;

        case 'vendor_purchases':
          tableHeaders = `<th>Vendor</th><th style="text-align:right;">Purchases</th><th style="text-align:right;">Total Paid</th><th style="text-align:right;">Refunds</th><th style="text-align:right;">Net Paid</th><th style="text-align:right;">Outstanding</th><th>Count</th>`;
          tableRows = report.rows
            .map((r: any) => {
              return `<tr>
                <td><strong>${escapeHtml(r.vendorName || r.vendor_name)}</strong></td>
                <td style="text-align:right; font-weight:bold;">${formatCurrency(r.totalPurchases || r.total_purchased, currency)}</td>
                <td style="text-align:right; color:#10B981;">${formatCurrency(r.totalPaid || r.total_paid, currency)}</td>
                <td style="text-align:right; color:#3B82F6;">${formatCurrency(r.totalRefunds || 0, currency)}</td>
                <td style="text-align:right;">${formatCurrency(r.netPaid ?? ((r.totalPaid || 0) - (r.totalRefunds || 0)), currency)}</td>
                <td style="text-align:right; color:${(r.outstandingAmount || r.total_outstanding) > 0 ? '#EF4444' : '#10B981'}; font-weight:bold;">${formatCurrency(r.outstandingAmount || r.total_outstanding, currency)}</td>
                <td>${r.purchaseCount || r.purchase_count}</td>
              </tr>`;
            })
            .join('');
          break;

        case 'outstanding_payables':
          tableHeaders = `<th>Type</th><th>Title</th><th>Counterparty</th><th style="text-align:right;">Invoiced</th><th style="text-align:right;">Paid</th><th style="text-align:right;">Payable</th>`;
          tableRows = report.rows
            .map((r) => {
              return `<tr>
                <td><span class="badge">${escapeHtml(r.type.toUpperCase())}</span></td>
                <td><strong>${escapeHtml(r.title)}</strong></td>
                <td>${escapeHtml(r.counterparty)}</td>
                <td style="text-align:right;">${formatCurrency(r.totalAmount, currency)}</td>
                <td style="text-align:right; color:#10B981;">${formatCurrency(r.paidAmount, currency)}</td>
                <td style="text-align:right; color:#EF4444; font-weight:bold;">${formatCurrency(r.outstandingAmount, currency)}</td>
              </tr>`;
            })
            .join('');
          break;

        case 'outstanding_receivables':
          tableHeaders = `<th>Name</th><th>Role</th><th>Phone</th><th style="text-align:right;">Total Lent</th><th style="text-align:right;">Repaid</th><th style="text-align:right;">Receivable</th>`;
          tableRows = report.rows
            .map((r) => {
              return `<tr>
                <td><strong>${escapeHtml(r.name || r.person_name)}</strong></td>
                <td>${escapeHtml(r.role || r.person_type || 'contact')}</td>
                <td>${escapeHtml(r.phone || r.mobile_number || '–')}</td>
                <td style="text-align:right;">${formatCurrency(r.totalLent, currency)}</td>
                <td style="text-align:right; color:#10B981;">${formatCurrency(r.totalRepaid, currency)}</td>
                <td style="text-align:right; color:#00D09C; font-weight:bold;">${formatCurrency(r.outstandingReceivable || r.receivable_amount || 0, currency)}</td>
              </tr>`;
            })
            .join('');
          break;

        default:
          tableHeaders = `<th>Description</th><th style="text-align:right;">Amount</th>`;
          tableRows = report.rows
            .map((r: any) => {
              const label = r.item || r.title || r.categoryName || r.name || 'Record';
              const amt = r.amount || r.totalAmount || r.final_payable_amount || 0;
              return `<tr>
                <td><strong>${escapeHtml(label)}</strong></td>
                <td style="text-align:right; font-weight:bold;">${formatCurrency(amt, currency)}</td>
              </tr>`;
            })
            .join('');
      }
    }

    // Build Summary Cards
    summaryHtml = Object.entries(report.summary)
      .map(([key, val]) => {
        const titleKey = key.replace(/([A-Z])/g, ' $1').toUpperCase();
        const displayVal = typeof val === 'number' && key.toLowerCase().includes('total')
          ? formatCurrency(val, currency)
          : String(val);
        return `<div class="summary-card">
          <div class="summary-label">${escapeHtml(titleKey)}</div>
          <div class="summary-val">${escapeHtml(displayVal)}</div>
        </div>`;
      })
      .join('');

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 24px; color: #1E293B; background: #FFFFFF; }
    .header { border-bottom: 2px solid #0056D2; padding-bottom: 16px; margin-bottom: 20px; }
    .project-tag { font-size: 13px; text-transform: uppercase; color: #64748B; font-weight: 600; letter-spacing: 0.5px; }
    .report-title { font-size: 24px; font-weight: 800; color: #0056D2; margin: 4px 0; }
    .meta-row { display: flex; justify-content: space-between; font-size: 12px; color: #64748B; margin-top: 8px; }
    .summary-grid { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 24px; }
    .summary-card { flex: 1; min-width: 140px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 12px; }
    .summary-label { font-size: 11px; color: #64748B; font-weight: 600; }
    .summary-val { font-size: 18px; font-weight: 700; color: #0056D2; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
    th { background: #F1F5F9; color: #475569; text-align: left; padding: 10px 12px; border-bottom: 1px solid #CBD5E1; font-weight: 600; }
    td { padding: 10px 12px; border-bottom: 1px solid #E2E8F0; }
    tr:nth-child(even) { background: #F8FAFC; }
    .badge { display: inline-block; padding: 2px 6px; font-size: 10px; font-weight: 700; border-radius: 4px; background: #E2E8F0; color: #334155; }
    .footer { margin-top: 32px; border-top: 1px solid #E2E8F0; padding-top: 12px; font-size: 11px; color: #94A3B8; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div class="project-tag">${escapeHtml(projectHeader)}</div>
    <div class="report-title">${escapeHtml(title)}</div>
    <div class="meta-row">
      <span>Date Range: <strong>${escapeHtml(dateRangeStr)}</strong></span>
      <span>Generated: <strong>${new Date(report.generatedAt).toLocaleString()}</strong></span>
    </div>
  </div>

  <div class="summary-grid">
    ${summaryHtml}
  </div>

  <table>
    <thead>
      <tr>${tableHeaders}</tr>
    </thead>
    <tbody>
      ${tableRows}
    </tbody>
  </table>

  <div class="footer">
    Generated via Smart Calculator Workspace · 100% Offline Local-First Financial Integrity
  </div>
</body>
</html>`;
  }

  /**
   * Generates CSV for an individual person's complete ledger.
   */
  static generatePersonLedgerCsv(
    person: FinancePerson,
    entries: FinanceLedgerEntry[],
    currencyCode: CurrencyCode = 'INR'
  ): string {
    const lines: string[] = [];
    lines.push(`"INDIVIDUAL LEDGER REPORT","${escapeCsv(person.name)}"`);
    lines.push(`"ROLE","${person.role}"`);
    lines.push(`"PHONE","${person.phone || ''}"`);
    lines.push(`"CURRENCY","${currencyCode}"`);
    lines.push(`"EXPORTED_AT","${new Date().toISOString()}"`);
    lines.push('');

    lines.push('"Date","Description","Debit (Given / Owed to Us)","Credit (Received / Repaid)","Status"');
    let totalDebit = 0;
    let totalCredit = 0;

    for (const e of entries) {
      const d = new Date(e.entryDate).toLocaleDateString();
      const deb = e.direction === 'debit' ? formatCurrencyAmountOnly(e.amount) : '0.00';
      const cred = e.direction === 'credit' ? formatCurrencyAmountOnly(e.amount) : '0.00';
      if (!e.isVoid) {
        if (e.direction === 'debit') totalDebit += e.amount;
        else totalCredit += e.amount;
      }
      lines.push(`"${d}","${escapeCsv(e.description)}","${deb}","${cred}","${e.isVoid ? 'Void' : 'Valid'}"`);
    }

    lines.push('');
    lines.push(`"TOTAL DEBIT","${formatCurrencyAmountOnly(totalDebit)}"`);
    lines.push(`"TOTAL CREDIT","${formatCurrencyAmountOnly(totalCredit)}"`);
    lines.push(`"NET BALANCE","${formatCurrencyAmountOnly(totalDebit - totalCredit)}"`);
    return lines.join('\n');
  }

  /**
   * Generates CSV for a single purchase with all its payments.
   */
  static generatePurchaseHistoryCsv(
    purchase: FinancePurchase,
    payments: FinancePayment[]
  ): string {
    const lines: string[] = [];
    lines.push(`"PURCHASE DETAILS & PAYMENT HISTORY","${escapeCsv(purchase.title)}"`);
    lines.push(`"PURCHASE DATE","${new Date(purchase.purchaseDate).toLocaleDateString()}"`);
    lines.push(`"CURRENCY","${purchase.currencyCode}"`);
    lines.push(`"FINAL PAYABLE","${formatCurrencyAmountOnly(purchase.finalPayableAmount)}"`);
    lines.push('');

    lines.push('"Payment Date","Method","Amount","Direction","Status"');
    let validPaid = 0;
    let validRefunds = 0;
    for (const p of payments) {
      const d = new Date(p.paymentDate).toLocaleDateString();
      if (p.status === 'valid') {
        if (p.direction === 'outgoing') validPaid += p.amount;
        else if (p.direction === 'incoming') validRefunds += p.amount;
      }
      lines.push(`"${d}","${escapeCsv(p.paymentMethod || 'other')}","${formatCurrencyAmountOnly(p.amount)}","${p.direction}","${p.status}"`);
    }

    const creditAdjustment = purchase.creditAdjustmentAmount ?? purchase.refundAmount ?? 0;
    const adjustedPayable = Math.max(0, purchase.finalPayableAmount - creditAdjustment);
    const outstanding = Math.max(0, adjustedPayable - validPaid);
    const netCashOutflow = validPaid - validRefunds;

    lines.push('');
    lines.push(`"GROSS INVOICE PAYABLE","${formatCurrencyAmountOnly(purchase.finalPayableAmount)}"`);
    lines.push(`"CREDIT ADJUSTMENT","${formatCurrencyAmountOnly(creditAdjustment)}"`);
    lines.push(`"ADJUSTED PAYABLE","${formatCurrencyAmountOnly(adjustedPayable)}"`);
    lines.push(`"TOTAL PAID","${formatCurrencyAmountOnly(validPaid)}"`);
    lines.push(`"CASH REFUNDS","${formatCurrencyAmountOnly(validRefunds)}"`);
    lines.push(`"NET CASH OUTFLOW","${formatCurrencyAmountOnly(netCashOutflow)}"`);
    lines.push(`"OUTSTANDING","${formatCurrencyAmountOnly(outstanding)}"`);
    return lines.join('\n');
  }

  /**
   * Generates CSV for the Financial Dashboard KPI Summary.
   */
  static generateDashboardSummaryCsv(
    dashboard: FinancialDashboardData,
    dateRangeLabel: string
  ): string {
    const lines: string[] = [];
    lines.push(`"FINANCIAL DASHBOARD SUMMARY"`);
    lines.push(`"PERIOD","${escapeCsv(dateRangeLabel)}"`);
    lines.push(`"CURRENCY","${dashboard.currencyCode}"`);
    lines.push(`"GENERATED_AT","${new Date().toISOString()}"`);
    lines.push('');

    lines.push('"Metric","Amount"');
    lines.push(`"Total Income","${formatCurrencyAmountOnly(dashboard.totalIncome)}"`);
    lines.push(`"Total Direct Expenses","${formatCurrencyAmountOnly(dashboard.totalDirectExpenses)}"`);
    lines.push(`"Total Purchase Value","${formatCurrencyAmountOnly(dashboard.totalPurchaseValue)}"`);
    lines.push(`"Total Purchase Payments","${formatCurrencyAmountOnly(dashboard.totalPurchasePayments)}"`);
    lines.push(`"Total Money Given","${formatCurrencyAmountOnly(dashboard.totalMoneyGiven)}"`);
    lines.push(`"Total Money Received","${formatCurrencyAmountOnly(dashboard.totalMoneyReceived)}"`);
    lines.push(`"Total Receivables","${formatCurrencyAmountOnly(dashboard.totalReceivables)}"`);
    lines.push(`"Total Payables","${formatCurrencyAmountOnly(dashboard.totalPayables)}"`);
    lines.push(`"Outstanding Purchase Amount","${formatCurrencyAmountOnly(dashboard.outstandingPurchases)}"`);
    lines.push(`"Net Cash Flow","${formatCurrencyAmountOnly(dashboard.netCashFlow)}"`);
    lines.push(`"Upcoming Payments","${formatCurrencyAmountOnly(dashboard.upcomingPayments)}"`);
    lines.push(`"Overdue Payments","${formatCurrencyAmountOnly(dashboard.overduePayments)}"`);
    lines.push(`"Upcoming Receivables","${formatCurrencyAmountOnly(dashboard.upcomingReceivables)}"`);
    lines.push(`"Overdue Receivables","${formatCurrencyAmountOnly(dashboard.overdueReceivables)}"`);
    return lines.join('\n');
  }

  /**
   * Native PDF export using expo-print and expo-sharing.
   */
  static async exportPdfAndShare(html: string, title: string): Promise<void> {
    try {
      const Print = await import('expo-print');
      const Sharing = await import('expo-sharing');
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(uri, {
          UTI: 'com.adobe.pdf',
          mimeType: 'application/pdf',
          dialogTitle: `Share ${title} PDF`,
        });
        return;
      }
    } catch {
      // Fallback if expo-print / expo-sharing are not available
    }

    try {
      const { Share } = await import('react-native');
      await Share.share({ message: html, title });
    } catch {
      // ignore
    }
  }

  /**
   * Native CSV export using FileSystem and expo-sharing with iOS/Android compatible MIME/UTI.
   */
  static async exportCsvAndShare(csvContent: string, title: string): Promise<void> {
    try {
      const FileSystem = await import('expo-file-system/legacy');
      const Sharing = await import('expo-sharing');

      const sanitizedTitle = (title || 'report').replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `${sanitizedTitle}_${Date.now()}.csv`;
      const fileUri = `${FileSystem.cacheDirectory}${filename}`;

      await FileSystem.writeAsStringAsync(fileUri, csvContent, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/csv',
          UTI: 'public.comma-separated-values-text',
          dialogTitle: `Share ${title} CSV`,
        });
        return;
      }
    } catch (fsError) {
      console.warn('[FinanceExportService] File-based CSV share fallback:', fsError);
    }

    try {
      const { Share } = await import('react-native');
      await Share.share({
        message: csvContent,
        title: `${title}.csv`,
      });
    } catch {
      // ignore
    }
  }
}

function escapeCsv(str: string): string {
  if (!str) return '';
  let s = str.replace(/"/g, '""');
  if (/^[=\+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  return s;
}

function escapeHtml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
