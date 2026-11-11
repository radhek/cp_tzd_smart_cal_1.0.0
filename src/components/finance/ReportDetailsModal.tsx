import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { FinanceReportResult } from '../../types/finance';
import { formatCurrency } from '../../utils/currencyUtils';
import { FinanceExportService } from '../../services/finance/financeExportService';
import {
  X,
  Search,
  FileDown,
  FileText,
  AlertCircle,
} from 'lucide-react-native';

export interface ReportDetailsModalProps {
  visible: boolean;
  onClose: () => void;
  report: FinanceReportResult | null;
}

export const ReportDetailsModal: React.FC<ReportDetailsModalProps> = ({
  visible,
  onClose,
  report,
}) => {
  const insets = useSafeAreaInsets();
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();

  const [searchQuery, setSearchQuery] = useState('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);

  const filteredRows = useMemo(() => {
    if (!report || !report.rows) return [];
    if (!searchQuery.trim()) return report.rows;
    const q = searchQuery.toLowerCase().trim();

    return report.rows.filter((r) => {
      const title = (r.title || '').toLowerCase();
      const name = (r.name || '').toLowerCase();
      const vendor = (r.vendor_name || '').toLowerCase();
      const person = (r.person_name || '').toLowerCase();
      const category = (r.category_name || '').toLowerCase();
      const method = (r.payment_method || '').toLowerCase();
      const notes = (r.notes || '').toLowerCase();
      return (
        title.includes(q) ||
        name.includes(q) ||
        vendor.includes(q) ||
        person.includes(q) ||
        category.includes(q) ||
        method.includes(q) ||
        notes.includes(q)
      );
    });
  }, [report, searchQuery]);

  const dateRangeText = useMemo(() => {
    if (!report || (!report.startDate && !report.endDate)) return t('finance.reports.allTime', 'All Time');
    const s = report.startDate ? new Date(report.startDate).toLocaleDateString() : 'Start';
    const e = report.endDate && report.endDate !== Infinity ? new Date(report.endDate).toLocaleDateString() : 'Present';
    return `${s} – ${e}`;
  }, [report, t]);

  if (!report) return null;

  const handleExportPdf = async () => {
    try {
      setIsExportingPdf(true);
      const html = FinanceExportService.generateReportHtml(report);
      await FinanceExportService.exportPdfAndShare(html, report.title);
    } catch {
      Alert.alert(
        t('common.error', 'Error'),
        t('finance.reports.exportPdfError', 'Failed to export PDF.')
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      setIsExportingCsv(true);
      const csv = FinanceExportService.generateReportCsv(report);
      await FinanceExportService.exportCsvAndShare(csv, report.title);
    } catch {
      Alert.alert(
        t('common.error', 'Error'),
        t('finance.reports.exportCsvError', 'Failed to export CSV.')
      );
    } finally {
      setIsExportingCsv(false);
    }
  };

  const renderSummaryCards = () => {
    const s = report.summary || {};
    const num = (v: any): number => (typeof v === 'number' ? v : Number(v) || 0);

    return (
      <View style={styles.summaryContainer}>
        {report.reportType === 'income' && (
          <View style={[styles.summaryCard, { backgroundColor: '#10B98115', borderColor: '#10B98140' }]}>
            <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
              {t('finance.reports.totalIncome', 'Total Income')}
            </Text>
            <Text style={[styles.summaryCardValue, { color: '#10B981' }]}>
              {formatCurrency(num(s.totalIncome), report.currencyCode)}
            </Text>
          </View>
        )}

        {report.reportType === 'expense' && (
          <View style={[styles.summaryCard, { backgroundColor: '#EF444415', borderColor: '#EF444440' }]}>
            <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
              {t('finance.reports.totalExpense', 'Total Expenses')}
            </Text>
            <Text style={[styles.summaryCardValue, { color: '#EF4444' }]}>
              {formatCurrency(num(s.totalExpense), report.currencyCode)}
            </Text>
          </View>
        )}

        {report.reportType === 'purchase' && (
          <>
            <View style={[styles.summaryCard, { backgroundColor: '#8B5CF615', borderColor: '#8B5CF640' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.totalPurchases', 'Total Value')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: '#8B5CF6' }]}>
                {formatCurrency(num(s.totalPurchases), report.currencyCode)}
              </Text>
            </View>
            <View style={[styles.summaryCard, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B40' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.totalOutstanding', 'Pending')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: '#F59E0B' }]}>
                {formatCurrency(num(s.totalOutstanding), report.currencyCode)}
              </Text>
            </View>
          </>
        )}

        {report.reportType === 'payment' && (
          <View style={[styles.summaryCard, { backgroundColor: '#3B82F615', borderColor: '#3B82F640' }]}>
            <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
              {t('finance.reports.totalPayments', 'Total Payments')}
            </Text>
            <Text style={[styles.summaryCardValue, { color: '#3B82F6' }]}>
              {formatCurrency(num(s.totalPayments), report.currencyCode)}
            </Text>
          </View>
        )}

        {report.reportType === 'outstanding_payables' && (
          <View style={[styles.summaryCard, { backgroundColor: '#EF444415', borderColor: '#EF444440' }]}>
            <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
              {t('finance.reports.totalPayables', 'Total Payables')}
            </Text>
            <Text style={[styles.summaryCardValue, { color: '#EF4444' }]}>
              {formatCurrency(num(s.totalPayables), report.currencyCode)}
            </Text>
          </View>
        )}

        {report.reportType === 'outstanding_receivables' && (
          <View style={[styles.summaryCard, { backgroundColor: '#10B98115', borderColor: '#10B98140' }]}>
            <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
              {t('finance.reports.totalReceivables', 'Total Receivables')}
            </Text>
            <Text style={[styles.summaryCardValue, { color: '#10B981' }]}>
              {formatCurrency(num(s.totalReceivables), report.currencyCode)}
            </Text>
          </View>
        )}

        {report.reportType === 'cash_flow' && (
          <>
            <View style={[styles.summaryCard, { backgroundColor: '#10B98115', borderColor: '#10B98140' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.inflow', 'Inflow')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: '#10B981' }]}>
                {formatCurrency(num(s.totalInflow), report.currencyCode)}
              </Text>
            </View>
            <View style={[styles.summaryCard, { backgroundColor: '#EF444415', borderColor: '#EF444440' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.outflow', 'Outflow')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: '#EF4444' }]}>
                {formatCurrency(num(s.totalOutflow), report.currencyCode)}
              </Text>
            </View>
            <View style={[styles.summaryCard, { backgroundColor: num(s.netCashFlow) >= 0 ? '#10B98115' : '#EF444415', borderColor: num(s.netCashFlow) >= 0 ? '#10B98140' : '#EF444440' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.netCashFlow', 'Net Flow')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: num(s.netCashFlow) >= 0 ? '#10B981' : '#EF4444' }]}>
                {formatCurrency(num(s.netCashFlow), report.currencyCode)}
              </Text>
            </View>
          </>
        )}

        {report.reportType === 'category_expenses' && (
          <View style={[styles.summaryCard, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B40' }]}>
            <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
              {t('finance.reports.totalExpense', 'Total Expense')}
            </Text>
            <Text style={[styles.summaryCardValue, { color: '#F59E0B' }]}>
              {formatCurrency(num(s.totalExpense), report.currencyCode)}
            </Text>
          </View>
        )}

        {report.reportType === 'vendor_purchases' && (
          <>
            <View style={[styles.summaryCard, { backgroundColor: '#8B5CF615', borderColor: '#8B5CF640' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.totalPurchases', 'Total Invoices')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: '#8B5CF6' }]}>
                {formatCurrency(num(s.totalPurchases), report.currencyCode)}
              </Text>
            </View>
            <View style={[styles.summaryCard, { backgroundColor: '#EF444415', borderColor: '#EF444440' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.totalOutstanding', 'Outstanding')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: '#EF4444' }]}>
                {formatCurrency(num(s.totalOutstanding), report.currencyCode)}
              </Text>
            </View>
          </>
        )}

        {report.reportType === 'person_ledger' && (
          <>
            <View style={[styles.summaryCard, { backgroundColor: '#3B82F615', borderColor: '#3B82F640' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.totalGiven', 'Total Given')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: '#3B82F6' }]}>
                {formatCurrency(num(s.totalGiven), report.currencyCode)}
              </Text>
            </View>
            <View style={[styles.summaryCard, { backgroundColor: '#10B98115', borderColor: '#10B98140' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.totalReceived', 'Total Received')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: '#10B981' }]}>
                {formatCurrency(num(s.totalReceived), report.currencyCode)}
              </Text>
            </View>
            <View style={[styles.summaryCard, { backgroundColor: num(s.netBalance) >= 0 ? '#10B98115' : '#EF444415', borderColor: num(s.netBalance) >= 0 ? '#10B98140' : '#EF444440' }]}>
              <Text style={[styles.summaryCardLabel, { color: colors.textSecondary }]}>
                {t('finance.reports.netBalance', 'Net Balance')}
              </Text>
              <Text style={[styles.summaryCardValue, { color: num(s.netBalance) >= 0 ? '#10B981' : '#EF4444' }]}>
                {formatCurrency(num(s.netBalance), report.currencyCode)}
              </Text>
            </View>
          </>
        )}
      </View>
    );
  };

  const renderRow = (r: any, idx: number) => {
    let mainTitle = r.title || r.name || r.vendor_name || r.person_name || 'Item';
    let subtitle = '';
    let amountStr = '';
    let amountColor = colors.text;
    let badgeText = '';
    let badgeBg = '#64748B20';
    let badgeColor = '#64748B';

    switch (report.reportType) {
      case 'income': {
        const d = r.transaction_date ? new Date(r.transaction_date).toLocaleDateString() : '';
        subtitle = `${d} · ${r.category_name || 'General'} · ${(r.payment_method || '').toUpperCase()}`;
        amountStr = `+${formatCurrency(r.amount, report.currencyCode)}`;
        amountColor = '#10B981';
        badgeText = r.is_void ? 'VOID' : 'VALID';
        badgeBg = r.is_void ? '#EF444420' : '#10B98120';
        badgeColor = r.is_void ? '#EF4444' : '#10B981';
        break;
      }
      case 'expense': {
        const d = r.transaction_date ? new Date(r.transaction_date).toLocaleDateString() : '';
        subtitle = `${d} · ${r.category_name || 'General'} · ${(r.payment_method || '').toUpperCase()}`;
        amountStr = `-${formatCurrency(r.amount, report.currencyCode)}`;
        amountColor = '#EF4444';
        badgeText = r.is_void ? 'VOID' : 'VALID';
        badgeBg = r.is_void ? '#EF444420' : '#10B98120';
        badgeColor = r.is_void ? '#EF4444' : '#10B981';
        break;
      }
      case 'purchase': {
        const d = r.purchase_date ? new Date(r.purchase_date).toLocaleDateString() : '';
        subtitle = `${d} · Vendor: ${r.vendor_name || 'N/A'}`;
        amountStr = formatCurrency(r.final_payable_amount, report.currencyCode);
        badgeText = (r.payment_status || 'unpaid').toUpperCase();
        badgeBg = r.payment_status === 'paid' ? '#10B98120' : r.payment_status === 'partial' ? '#F59E0B20' : '#EF444420';
        badgeColor = r.payment_status === 'paid' ? '#10B981' : r.payment_status === 'partial' ? '#F59E0B' : '#EF4444';
        break;
      }
      case 'payment': {
        const d = r.payment_date ? new Date(r.payment_date).toLocaleDateString() : '';
        mainTitle = r.purchase_title || r.notes || 'Payment';
        subtitle = `${d} · ${(r.payment_method || '').toUpperCase()} · ${r.direction}`;
        amountStr = formatCurrency(r.amount, report.currencyCode);
        amountColor = r.direction === 'incoming' ? '#10B981' : '#3B82F6';
        badgeText = (r.status || 'valid').toUpperCase();
        badgeBg = r.status === 'valid' ? '#10B98120' : '#EF444420';
        badgeColor = r.status === 'valid' ? '#10B981' : '#EF4444';
        break;
      }
      case 'outstanding_payables': {
        const dueVal = r.due_date || r.dueDate;
        const d = dueVal ? `Due: ${new Date(dueVal).toLocaleDateString()}` : 'No Due Date';
        const party = r.vendor_name || r.counterparty || '';
        mainTitle = r.title || party || 'Payable';
        subtitle = `${party ? `Vendor: ${party} · ` : ''}${d}`;
        const outAmt = r.outstanding_amount ?? r.outstandingAmount ?? 0;
        amountStr = formatCurrency(outAmt, report.currencyCode);
        amountColor = '#EF4444';
        badgeText = 'OUTSTANDING';
        badgeBg = '#EF444420';
        badgeColor = '#EF4444';
        break;
      }
      case 'outstanding_receivables': {
        mainTitle = r.person_name || r.name || 'Debtor';
        const pRole = r.person_type || r.role || 'contact';
        const phone = r.mobile_number || r.phone || 'N/A';
        subtitle = `Role: ${pRole.toUpperCase()} · Phone: ${phone}`;
        const recvAmt = r.receivable_amount ?? r.outstandingReceivable ?? 0;
        amountStr = formatCurrency(recvAmt, report.currencyCode);
        amountColor = '#10B981';
        badgeText = 'RECEIVABLE';
        badgeBg = '#10B98120';
        badgeColor = '#10B981';
        break;
      }
      case 'cash_flow': {
        mainTitle = r.item || r.title || 'Cash Flow Item';
        const d = r.flow_date ? `${new Date(r.flow_date).toLocaleDateString()} · ` : '';
        const isIn = r.direction === 'inflow';
        subtitle = `${d}${isIn ? 'Cash Inflow' : 'Cash Outflow'}`;
        amountStr = `${isIn ? '+' : '-'}${formatCurrency(r.amount, report.currencyCode)}`;
        amountColor = isIn ? '#10B981' : '#EF4444';
        badgeText = isIn ? 'INFLOW' : 'OUTFLOW';
        badgeBg = isIn ? '#10B98120' : '#EF444420';
        badgeColor = isIn ? '#10B981' : '#EF4444';
        break;
      }
      case 'category_expenses': {
        mainTitle = r.category_name || r.categoryName || 'Category';
        const cnt = r.transaction_count ?? r.transactionCount ?? 0;
        subtitle = `${cnt} transactions`;
        const catAmt = r.total_amount ?? r.totalAmount ?? 0;
        amountStr = formatCurrency(catAmt, report.currencyCode);
        amountColor = '#EF4444';
        badgeText = `${r.percentage ? Number(r.percentage).toFixed(1) : '0'}%`;
        badgeBg = '#3B82F620';
        badgeColor = '#3B82F6';
        break;
      }
      case 'vendor_purchases': {
        mainTitle = r.vendor_name || r.vendorName || 'Vendor';
        const pCount = r.purchase_count ?? r.purchaseCount ?? 0;
        const pPaid = r.total_paid ?? r.totalPaid ?? 0;
        const pPurchased = r.total_purchased ?? r.totalPurchases ?? 0;
        const pOut = r.total_outstanding ?? r.outstandingAmount ?? 0;
        subtitle = `${pCount} orders · Paid: ${formatCurrency(pPaid, report.currencyCode)}`;
        amountStr = formatCurrency(pPurchased, report.currencyCode);
        badgeText = pOut > 0 ? `Due: ${formatCurrency(pOut, report.currencyCode)}` : 'SETTLED';
        badgeBg = pOut > 0 ? '#EF444420' : '#10B98120';
        badgeColor = pOut > 0 ? '#EF4444' : '#10B981';
        break;
      }
      case 'person_ledger': {
        mainTitle = r.person_name || r.personName || r.description || 'Person Entry';
        if (r.entry_date) {
          const d = new Date(r.entry_date).toLocaleDateString();
          subtitle = `${d} · ${r.description || (r.direction === 'debit' ? 'Debit' : 'Credit')}`;
          amountStr = `${r.direction === 'debit' ? '+' : '-'}${formatCurrency(r.amount, report.currencyCode)}`;
          amountColor = r.direction === 'debit' ? '#10B981' : '#EF4444';
          badgeText = (r.direction || 'ENTRY').toUpperCase();
          badgeBg = r.direction === 'debit' ? '#10B98120' : '#EF444420';
          badgeColor = r.direction === 'debit' ? '#10B981' : '#EF4444';
        } else {
          const given = r.total_given ?? r.totalGiven ?? 0;
          const recvd = r.total_received ?? r.totalReceived ?? 0;
          subtitle = `Given: ${formatCurrency(given, report.currencyCode)} · Recv: ${formatCurrency(recvd, report.currencyCode)}`;
          const net = r.net_balance ?? r.netBalance ?? 0;
          amountStr = formatCurrency(Math.abs(net), report.currencyCode);
          amountColor = net >= 0 ? '#10B981' : '#EF4444';
          badgeText = net > 0 ? 'THEY OWE' : net < 0 ? 'YOU OWE' : 'SETTLED';
          badgeBg = net > 0 ? '#10B98120' : net < 0 ? '#EF444420' : '#64748B20';
          badgeColor = net > 0 ? '#10B981' : net < 0 ? '#EF4444' : '#64748B';
        }
        break;
      }
    }

    return (
      <View
        key={`row_${idx}`}
        style={[
          styles.rowItem,
          {
            backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <View style={styles.rowInfo}>
          <View style={styles.rowTitleRow}>
            <Text
              style={[
                styles.rowTitle,
                { color: colors.text, fontFamily: typography.fontFamily.semiBold },
              ]}
              numberOfLines={1}
            >
              {mainTitle}
            </Text>
            {badgeText ? (
              <View style={[styles.badgeWrap, { backgroundColor: badgeBg }]}>
                <Text style={[styles.badgeText, { color: badgeColor, fontFamily: typography.fontFamily.semiBold }]}>
                  {badgeText}
                </Text>
              </View>
            ) : null}
          </View>
          {subtitle ? (
            <Text
              style={[
                styles.rowSubtitle,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
              ]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        <Text
          style={[
            styles.rowAmount,
            { color: amountColor, fontFamily: typography.fontFamily.bold },
          ]}
        >
          {amountStr}
        </Text>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.container,
          {
            backgroundColor: isDarkMode ? '#06131D' : colors.background,
            paddingTop: insets.top,
          },
        ]}
      >
        {/* Header */}
        <View
          style={[
            styles.header,
            {
              backgroundColor: isDarkMode ? '#0A2031' : colors.surface,
              borderBottomColor: colors.borderSubtle,
            },
          ]}
        >
          <View style={styles.headerTitleWrap}>
            <Text
              style={[
                styles.headerTitle,
                { color: colors.text, fontFamily: typography.fontFamily.bold },
              ]}
              numberOfLines={1}
            >
              {report.title}
            </Text>
            <View style={styles.metaRow}>
              <View style={[styles.metaPill, { backgroundColor: colors.primary + '20' }]}>
                <Text style={[styles.metaPillText, { color: colors.primary, fontFamily: typography.fontFamily.medium }]}>
                  {report.currencyCode}
                </Text>
              </View>
              <Text style={[styles.metaText, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
                {dateRangeText} · {report.rows.length} {t('finance.reports.records', 'records')}
              </Text>
            </View>
          </View>

          <TouchableOpacity onPress={onClose} hitSlop={12} style={styles.closeBtn}>
            <X size={24} color={colors.text} />
          </TouchableOpacity>
        </View>

        {/* Action Bar (Export PDF & CSV) */}
        <View style={styles.actionBar}>
          <TouchableOpacity
            onPress={handleExportPdf}
            disabled={isExportingPdf}
            style={[styles.exportBtn, { backgroundColor: '#EF4444' }]}
          >
            {isExportingPdf ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <>
                <FileText size={16} color="#FFF" />
                <Text style={[styles.exportBtnText, { fontFamily: typography.fontFamily.semiBold }]}>
                  {t('finance.reports.exportPdf', 'Export PDF')}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleExportCsv}
            disabled={isExportingCsv}
            style={[styles.exportBtn, { backgroundColor: '#10B981' }]}
          >
            {isExportingCsv ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <>
                <FileDown size={16} color="#FFF" />
                <Text style={[styles.exportBtnText, { fontFamily: typography.fontFamily.semiBold }]}>
                  {t('finance.reports.exportCsv', 'Export CSV')}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <View style={styles.searchWrap}>
          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <Search size={18} color={colors.textSecondary} />
            <TextInput
              style={[
                styles.searchInput,
                { color: colors.text, fontFamily: typography.fontFamily.regular },
              ]}
              placeholder={t('finance.reports.searchPlaceholder', 'Filter results...')}
              placeholderTextColor={colors.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                <X size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Content Body */}
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {renderSummaryCards()}

          <View style={styles.listHeaderRow}>
            <Text
              style={[
                styles.listSectionTitle,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.semiBold },
              ]}
            >
              {t('finance.reports.detailedRows', 'Itemized Statement')} ({filteredRows.length})
            </Text>
          </View>

          {filteredRows.length === 0 ? (
            <View style={styles.emptyWrap}>
              <AlertCircle size={36} color={colors.textSecondary} />
              <Text
                style={[
                  styles.emptyText,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                ]}
              >
                {t('finance.reports.noMatchingRows', 'No records match your query.')}
              </Text>
            </View>
          ) : (
            filteredRows.map((r, i) => renderRow(r, i))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitleWrap: {
    flex: 1,
    paddingRight: 12,
  },
  headerTitle: {
    fontSize: 18,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  metaPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metaText: {
    fontSize: 12,
  },
  closeBtn: {
    padding: 6,
  },
  actionBar: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  exportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 8,
  },
  exportBtnText: {
    color: '#FFF',
    fontSize: 13,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  summaryContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  summaryCard: {
    flex: 1,
    minWidth: '45%',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  summaryCardLabel: {
    fontSize: 11,
    textTransform: 'uppercase',
    fontWeight: '600',
    marginBottom: 4,
  },
  summaryCardValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  listHeaderRow: {
    marginBottom: 8,
  },
  listSectionTitle: {
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 8,
  },
  rowInfo: {
    flex: 1,
    paddingRight: 10,
  },
  rowTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  rowTitle: {
    fontSize: 14,
    flexShrink: 1,
  },
  badgeWrap: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 10,
  },
  rowSubtitle: {
    fontSize: 12,
  },
  rowAmount: {
    fontSize: 14,
  },
  emptyWrap: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  emptyText: {
    fontSize: 14,
  },
});
