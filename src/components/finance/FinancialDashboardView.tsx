import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useFinanceStore } from '../../store/useFinanceStore';
import { CurrencyCode, FinanceTransaction } from '../../types/finance';
import { DateRangePreset, formatDateRangeLabel } from '../../utils/dateFilterUtils';
import { formatCurrency } from '../../utils/currencyUtils';
import { FinanceExportService } from '../../services/finance/financeExportService';
import {
  TrendingUp,
  TrendingDown,
  ShoppingBag,
  CreditCard,
  AlertCircle,
  Users,
  FileDown,
  FileText,
  ArrowUpRight,
  ArrowDownLeft,
  Clock,
  Calendar,
  Wallet,
  ChevronRight,
  RefreshCw,
  HandCoins,
  CheckCircle,
  Bell,
  Paperclip,
} from 'lucide-react-native';

const SUPPORTED_CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'CAD', 'EUR', 'GBP', 'AUD'];

const DATE_PRESETS: { key: DateRangePreset; labelKey: string; fallback: string }[] = [
  { key: 'all', labelKey: 'common.all', fallback: 'All' },
  { key: 'today', labelKey: 'finance.dateFilter.today', fallback: 'Today' },
  { key: 'yesterday', labelKey: 'finance.dateFilter.yesterday', fallback: 'Yesterday' },
  { key: 'this_week', labelKey: 'finance.dateFilter.thisWeek', fallback: 'This Week' },
  { key: 'this_month', labelKey: 'finance.dateFilter.thisMonth', fallback: 'This Month' },
  { key: 'last_month', labelKey: 'finance.dateFilter.lastMonth', fallback: 'Last Month' },
  { key: 'this_year', labelKey: 'finance.dateFilter.thisYear', fallback: 'This Year' },
];

export interface FinancialDashboardViewProps {
  projectId?: string | null;
  onNavigateToTab?: (tab: 'transactions' | 'purchases' | 'people' | 'reminders' | 'reports') => void;
  onSelectTransaction?: (tx: FinanceTransaction) => void;
}

export const FinancialDashboardView: React.FC<FinancialDashboardViewProps> = ({
  projectId,
  onNavigateToTab,
  onSelectTransaction,
}) => {
  const { colors, typography, isDarkMode, shadows } = useAppTheme();
  const { t } = useTranslation();

  const {
    transactions,
    purchases,
    reminders,
    dashboardData,
    analyticsData,
    selectedCurrency,
    selectedDateRange,
    setSelectedCurrency,
    setSelectedDateRange,
    loadDashboardAndAnalytics,
    isLoading,
    error,
  } = useFinanceStore();

  const [isExporting, setIsExporting] = useState(false);

  const dateLabel = formatDateRangeLabel(selectedDateRange.preset);

  // Today & Month timestamps
  const [currentTimestamp] = useState(() => Date.now());
  const todayStartMs = useMemo(() => {
    const d = new Date(currentTimestamp);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, [currentTimestamp]);
  const todayEndMs = todayStartMs + 86400000 - 1;

  const monthStartMs = useMemo(() => {
    const d = new Date(currentTimestamp);
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, [currentTimestamp]);
  const monthEndMs = useMemo(() => {
    const d = new Date(currentTimestamp);
    return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
  }, [currentTimestamp]);

  // Currency-filtered valid transactions
  const currencyTransactions = useMemo(() => {
    return transactions.filter(
      (tx) => !tx.isVoid && tx.currencyCode === selectedCurrency
    );
  }, [transactions, selectedCurrency]);

  // Today's Income & Expenses
  const todayIncome = useMemo(() => {
    return currencyTransactions
      .filter((tx) => tx.type === 'income' && tx.transactionDate >= todayStartMs && tx.transactionDate <= todayEndMs)
      .reduce((sum, tx) => sum + tx.amount, 0);
  }, [currencyTransactions, todayStartMs, todayEndMs]);

  const todayExpenses = useMemo(() => {
    return currencyTransactions
      .filter((tx) => tx.type === 'expense' && tx.transactionDate >= todayStartMs && tx.transactionDate <= todayEndMs)
      .reduce((sum, tx) => sum + tx.amount, 0);
  }, [currencyTransactions, todayStartMs, todayEndMs]);

  // Monthly Income & Expenses
  const monthlyIncome = useMemo(() => {
    return currencyTransactions
      .filter((tx) => tx.type === 'income' && tx.transactionDate >= monthStartMs && tx.transactionDate <= monthEndMs)
      .reduce((sum, tx) => sum + tx.amount, 0);
  }, [currencyTransactions, monthStartMs, monthEndMs]);

  const monthlyExpenses = useMemo(() => {
    return currencyTransactions
      .filter((tx) => tx.type === 'expense' && tx.transactionDate >= monthStartMs && tx.transactionDate <= monthEndMs)
      .reduce((sum, tx) => sum + tx.amount, 0);
  }, [currencyTransactions, monthStartMs, monthEndMs]);

  // Money Borrowed (transactions of type 'payable')
  const moneyBorrowed = useMemo(() => {
    return currencyTransactions
      .filter((tx) => tx.type === 'payable')
      .reduce((sum, tx) => sum + tx.amount, 0);
  }, [currencyTransactions]);

  // Upcoming Reminders
  const upcomingRemindersList = useMemo(() => {
    return reminders
      .filter((r) => !r.isCompleted && r.status !== 'cancelled' && r.currencyCode === selectedCurrency)
      .sort((a, b) => a.dueDate - b.dueDate)
      .slice(0, 4);
  }, [reminders, selectedCurrency]);

  // Recent Transactions (latest 5)
  const recentTransactionsList = useMemo(() => {
    return currencyTransactions
      .slice()
      .sort((a, b) => b.transactionDate - a.transactionDate)
      .slice(0, 5);
  }, [currencyTransactions]);

  const handleExportDashboardPdf = async () => {
    if (!dashboardData) return;
    try {
      setIsExporting(true);
      const fakeReport = {
        reportType: 'cash_flow' as const,
        title: `${t('finance.dashboard.summaryTitle', 'Financial Dashboard Summary')} (${dateLabel})`,
        currencyCode: dashboardData.currencyCode,
        startDate: selectedDateRange.startDate,
        endDate: selectedDateRange.endDate,
        generatedAt: Date.now(),
        summary: {
          totalInflow: dashboardData.totalIncome + dashboardData.totalMoneyReceived,
          totalOutflow: dashboardData.totalDirectExpenses + dashboardData.totalPurchasePayments + dashboardData.totalMoneyGiven,
          netCashFlow: dashboardData.netCashFlow,
        },
        rows: [
          { flow_date: Date.now(), flow_type: 'Income', direction: 'inflow', amount: dashboardData.totalIncome, notes: 'Operating earnings' },
          { flow_date: Date.now(), flow_type: 'Direct Expense', direction: 'outflow', amount: dashboardData.totalDirectExpenses, notes: 'Direct operating costs' },
          { flow_date: Date.now(), flow_type: 'Purchase Payments', direction: 'outflow', amount: dashboardData.totalPurchasePayments, notes: 'Settled vendor invoices' },
          { flow_date: Date.now(), flow_type: 'Money Given (Loans)', direction: 'outflow', amount: dashboardData.totalMoneyGiven, notes: 'Disbursements' },
          { flow_date: Date.now(), flow_type: 'Money Received', direction: 'inflow', amount: dashboardData.totalMoneyReceived, notes: 'Collections & repayments' },
        ],
      };
      const html = FinanceExportService.generateReportHtml(fakeReport);
      await FinanceExportService.exportPdfAndShare(html, 'Financial_Dashboard_Summary');
    } catch {
      Alert.alert(t('common.error', 'Error'), t('finance.reports.exportPdfError', 'Failed to export PDF.'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportDashboardCsv = async () => {
    if (!dashboardData) return;
    try {
      setIsExporting(true);
      const csv = FinanceExportService.generateDashboardSummaryCsv(dashboardData, dateLabel);
      await FinanceExportService.exportCsvAndShare(csv, 'Financial_Dashboard_Summary');
    } catch {
      Alert.alert(t('common.error', 'Error'), t('finance.reports.exportCsvError', 'Failed to export CSV.'));
    } finally {
      setIsExporting(false);
    }
  };

  const d = dashboardData || {
    currencyCode: selectedCurrency,
    totalIncome: 0,
    totalDirectExpenses: 0,
    totalPurchaseValue: 0,
    totalPurchasePayments: 0,
    totalMoneyGiven: 0,
    totalMoneyReceived: 0,
    totalReceivables: 0,
    totalPayables: 0,
    outstandingPurchases: 0,
    netCashFlow: 0,
    upcomingPayments: 0,
    overduePayments: 0,
    upcomingReceivables: 0,
    overdueReceivables: 0,
  };

  // Income vs Expense comparison ratio
  const totalFlow = d.totalIncome + d.totalDirectExpenses;
  const incomePercent = totalFlow > 0 ? Math.round((d.totalIncome / totalFlow) * 100) : 50;
  const expensePercent = totalFlow > 0 ? 100 - incomePercent : 50;

  const hasAnyData =
    currencyTransactions.length > 0 ||
    purchases.length > 0 ||
    reminders.length > 0 ||
    d.totalIncome > 0 ||
    d.totalDirectExpenses > 0 ||
    d.totalPurchaseValue > 0 ||
    d.totalReceivables > 0 ||
    d.totalPayables > 0;

  return (
    <View style={styles.container}>
      {/* Top Controls: Currency & Date Presets */}
      <View style={styles.controlSection}>
        <View style={styles.controlHeaderRow}>
          <Text
            style={[
              styles.controlLabel,
              { color: colors.textSecondary, fontFamily: typography.fontFamily.semiBold },
            ]}
          >
            {t('finance.dashboard.currency', 'Currency')}
          </Text>

          {/* Export Action Buttons */}
          <View style={styles.exportActionsRow}>
            <TouchableOpacity
              onPress={handleExportDashboardPdf}
              disabled={isExporting}
              hitSlop={6}
              style={[styles.smallExportBtn, { backgroundColor: '#EF444420' }]}
              accessibilityRole="button"
              accessibilityLabel="Export PDF"
            >
              <FileText size={13} color="#EF4444" />
              <Text style={[styles.smallExportBtnText, { color: '#EF4444', fontFamily: typography.fontFamily.semiBold }]}>
                PDF
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleExportDashboardCsv}
              disabled={isExporting}
              hitSlop={6}
              style={[styles.smallExportBtn, { backgroundColor: '#10B98120' }]}
              accessibilityRole="button"
              accessibilityLabel="Export CSV"
            >
              <FileDown size={13} color="#10B981" />
              <Text style={[styles.smallExportBtnText, { color: '#10B981', fontFamily: typography.fontFamily.semiBold }]}>
                CSV
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
          {SUPPORTED_CURRENCIES.map((cur) => {
            const isSelected = cur === selectedCurrency;
            return (
              <TouchableOpacity
                key={cur}
                onPress={() => setSelectedCurrency(cur)}
                style={[
                  styles.currencyPill,
                  {
                    backgroundColor: isSelected
                      ? colors.primary
                      : isDarkMode
                      ? '#132A3E'
                      : colors.surface,
                    borderColor: isSelected ? colors.primary : colors.borderSubtle,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Select currency ${cur}`}
              >
                <Text
                  style={[
                    styles.currencyPillText,
                    {
                      color: isSelected ? '#FFF' : colors.text,
                      fontFamily: isSelected
                        ? typography.fontFamily.bold
                        : typography.fontFamily.medium,
                    },
                  ]}
                >
                  {cur}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Date Range Selector */}
      <View style={[styles.controlSection, { marginTop: 10 }]}>
        <Text
          style={[
            styles.controlLabel,
            { color: colors.textSecondary, fontFamily: typography.fontFamily.semiBold },
          ]}
        >
          {t('finance.dashboard.period', 'Date Range')}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
          {DATE_PRESETS.map((p) => {
            const isSelected = selectedDateRange.preset === p.key;
            return (
              <TouchableOpacity
                key={p.key}
                onPress={() => setSelectedDateRange({ preset: p.key })}
                style={[
                  styles.presetPill,
                  {
                    backgroundColor: isSelected
                      ? colors.primary
                      : isDarkMode
                      ? '#132A3E'
                      : colors.surface,
                    borderColor: isSelected ? colors.primary : colors.borderSubtle,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Filter by ${p.fallback}`}
              >
                <Text
                  style={[
                    styles.presetPillText,
                    {
                      color: isSelected ? '#FFF' : colors.text,
                      fontFamily: isSelected
                        ? typography.fontFamily.bold
                        : typography.fontFamily.medium,
                    },
                  ]}
                >
                  {t(p.labelKey, p.fallback)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Error State Banner */}
      {error ? (
        <View
          style={[
            styles.errorBanner,
            { backgroundColor: '#EF444415', borderColor: '#EF444440' },
          ]}
        >
          <AlertCircle size={18} color="#EF4444" />
          <Text
            style={[
              styles.errorText,
              { color: '#EF4444', fontFamily: typography.fontFamily.medium },
            ]}
          >
            {error}
          </Text>
          <TouchableOpacity
            onPress={() => loadDashboardAndAnalytics(projectId, selectedCurrency, selectedDateRange)}
            style={styles.retryBtn}
            accessibilityRole="button"
            accessibilityLabel={t('common.retry', 'Retry')}
          >
            <RefreshCw size={14} color="#EF4444" />
            <Text style={[styles.retryText, { color: '#EF4444', fontFamily: typography.fontFamily.semiBold }]}>
              {t('common.retry', 'Retry')}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Loading Indicator */}
      {isLoading && !dashboardData ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text
            style={[
              styles.loadingText,
              { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
            ]}
          >
            {t('finance.dashboard.loading', 'Updating dashboard metrics...')}
          </Text>
        </View>
      ) : null}

      {/* Featured Net Cash Flow Card */}
      <View
        style={[
          styles.netCashFlowCard,
          {
            backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
            borderColor: d.netCashFlow >= 0 ? '#10B98140' : '#EF444440',
          },
        ]}
      >
        <View style={styles.netCashFlowHeader}>
          <Text style={[styles.netCashFlowLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
            {t('finance.dashboard.netCashFlow', 'Net Cash Flow')} · {dateLabel}
          </Text>
          <View style={[styles.netBadge, { backgroundColor: d.netCashFlow >= 0 ? '#10B98120' : '#EF444420' }]}>
            {d.netCashFlow >= 0 ? (
              <TrendingUp size={14} color="#10B981" />
            ) : (
              <TrendingDown size={14} color="#EF4444" />
            )}
            <Text
              style={[
                styles.netBadgeText,
                { color: d.netCashFlow >= 0 ? '#10B981' : '#EF4444', fontFamily: typography.fontFamily.bold },
              ]}
            >
              {d.netCashFlow >= 0 ? t('finance.dashboard.positive', 'Surplus') : t('finance.dashboard.deficit', 'Deficit')}
            </Text>
          </View>
        </View>

        <Text
          style={[
            styles.netCashFlowAmount,
            {
              color: d.netCashFlow >= 0 ? '#10B981' : '#EF4444',
              fontFamily: typography.fontFamily.bold,
            },
          ]}
        >
          {d.netCashFlow >= 0 ? '+' : ''}
          {formatCurrency(d.netCashFlow, d.currencyCode)}
        </Text>
      </View>

      {/* DAILY & MONTHLY PULSE CARDS */}
      <View style={styles.pulseCardsRow}>
        {/* Today's Pulse */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('transactions')}
          activeOpacity={0.7}
          style={[
            styles.pulseCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
            shadows.sm,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Today's financial summary"
        >
          <View style={styles.pulseCardHeader}>
            <View style={styles.pulseIconTitle}>
              <Calendar size={15} color={colors.primary} />
              <Text style={[styles.pulseTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                {t('finance.dashboard.today', "Today's Summary")}
              </Text>
            </View>
            <ChevronRight size={14} color={colors.textSecondary} />
          </View>
          <View style={styles.pulseStatsRow}>
            <View style={styles.pulseStatCol}>
              <Text style={[styles.pulseStatLabel, { color: colors.textSecondary }]}>
                {t('finance.dashboard.income', 'Income')}
              </Text>
              <Text style={[styles.pulseStatValue, { color: '#10B981', fontFamily: typography.fontFamily.bold }]}>
                +{formatCurrency(todayIncome, selectedCurrency)}
              </Text>
            </View>
            <View style={[styles.pulseDivider, { backgroundColor: colors.borderSubtle }]} />
            <View style={styles.pulseStatCol}>
              <Text style={[styles.pulseStatLabel, { color: colors.textSecondary }]}>
                {t('finance.dashboard.expense', 'Expense')}
              </Text>
              <Text style={[styles.pulseStatValue, { color: '#EF4444', fontFamily: typography.fontFamily.bold }]}>
                -{formatCurrency(todayExpenses, selectedCurrency)}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* This Month's Pulse */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('transactions')}
          activeOpacity={0.7}
          style={[
            styles.pulseCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
            shadows.sm,
          ]}
          accessibilityRole="button"
          accessibilityLabel="This month's financial summary"
        >
          <View style={styles.pulseCardHeader}>
            <View style={styles.pulseIconTitle}>
              <Wallet size={15} color="#8B5CF6" />
              <Text style={[styles.pulseTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                {t('finance.dashboard.thisMonth', 'This Month')}
              </Text>
            </View>
            <ChevronRight size={14} color={colors.textSecondary} />
          </View>
          <View style={styles.pulseStatsRow}>
            <View style={styles.pulseStatCol}>
              <Text style={[styles.pulseStatLabel, { color: colors.textSecondary }]}>
                {t('finance.dashboard.income', 'Income')}
              </Text>
              <Text style={[styles.pulseStatValue, { color: '#10B981', fontFamily: typography.fontFamily.bold }]}>
                +{formatCurrency(monthlyIncome, selectedCurrency)}
              </Text>
            </View>
            <View style={[styles.pulseDivider, { backgroundColor: colors.borderSubtle }]} />
            <View style={styles.pulseStatCol}>
              <Text style={[styles.pulseStatLabel, { color: colors.textSecondary }]}>
                {t('finance.dashboard.expense', 'Expense')}
              </Text>
              <Text style={[styles.pulseStatValue, { color: '#EF4444', fontFamily: typography.fontFamily.bold }]}>
                -{formatCurrency(monthlyExpenses, selectedCurrency)}
              </Text>
            </View>
          </View>
        </TouchableOpacity>
      </View>

      {/* CORE KPI GRID (All interactive navigation targets) */}
      <View style={styles.kpiGrid}>
        {/* 1. Total Purchases */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('purchases')}
          activeOpacity={0.7}
          style={[
            styles.kpiCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Total purchases"
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiTitle, { color: colors.textSecondary }]}>
              {t('finance.dashboard.purchaseValue', 'Total Purchases')}
            </Text>
            <ShoppingBag size={16} color="#8B5CF6" />
          </View>
          <Text style={[styles.kpiValue, { color: '#8B5CF6', fontFamily: typography.fontFamily.bold }]}>
            {formatCurrency(d.totalPurchaseValue, d.currencyCode)}
          </Text>
          <Text style={[styles.kpiSubText, { color: colors.textDisabled }]}>
            {t('finance.purchases.title', 'Purchases')} →
          </Text>
        </TouchableOpacity>

        {/* 2. Outstanding Payables */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('people')}
          activeOpacity={0.7}
          style={[
            styles.kpiCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Outstanding payables"
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiTitle, { color: colors.textSecondary }]}>
              {t('finance.dashboard.totalPayables', 'Outstanding Payables')}
            </Text>
            <ArrowDownLeft size={16} color="#EF4444" />
          </View>
          <Text style={[styles.kpiValue, { color: '#EF4444', fontFamily: typography.fontFamily.bold }]}>
            {formatCurrency(d.totalPayables, d.currencyCode)}
          </Text>
          <Text style={[styles.kpiSubText, { color: colors.textDisabled }]}>
            {t('finance.people.title', 'Contacts & Ledger')} →
          </Text>
        </TouchableOpacity>

        {/* 3. Outstanding Receivables */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('people')}
          activeOpacity={0.7}
          style={[
            styles.kpiCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Outstanding receivables"
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiTitle, { color: colors.textSecondary }]}>
              {t('finance.dashboard.totalReceivables', 'Outstanding Receivables')}
            </Text>
            <ArrowUpRight size={16} color="#00D09C" />
          </View>
          <Text style={[styles.kpiValue, { color: '#00D09C', fontFamily: typography.fontFamily.bold }]}>
            {formatCurrency(d.totalReceivables, d.currencyCode)}
          </Text>
          <Text style={[styles.kpiSubText, { color: colors.textDisabled }]}>
            {t('finance.people.title', 'Contacts & Ledger')} →
          </Text>
        </TouchableOpacity>

        {/* 4. Money Given */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('people')}
          activeOpacity={0.7}
          style={[
            styles.kpiCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Money given"
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiTitle, { color: colors.textSecondary }]}>
              {t('finance.dashboard.moneyGiven', 'Money Given')}
            </Text>
            <HandCoins size={16} color="#06B6D4" />
          </View>
          <Text style={[styles.kpiValue, { color: '#06B6D4', fontFamily: typography.fontFamily.bold }]}>
            {formatCurrency(d.totalMoneyGiven, d.currencyCode)}
          </Text>
          <Text style={[styles.kpiSubText, { color: colors.textDisabled }]}>
            {t('finance.people.title', 'Contacts & Ledger')} →
          </Text>
        </TouchableOpacity>

        {/* 5. Money Borrowed */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('people')}
          activeOpacity={0.7}
          style={[
            styles.kpiCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Money borrowed"
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiTitle, { color: colors.textSecondary }]}>
              {t('finance.people.borrowMoney', 'Money Borrowed')}
            </Text>
            <Users size={16} color="#F59E0B" />
          </View>
          <Text style={[styles.kpiValue, { color: '#F59E0B', fontFamily: typography.fontFamily.bold }]}>
            {formatCurrency(moneyBorrowed, d.currencyCode)}
          </Text>
          <Text style={[styles.kpiSubText, { color: colors.textDisabled }]}>
            {t('finance.people.title', 'Contacts & Ledger')} →
          </Text>
        </TouchableOpacity>

        {/* 6. Period Income */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('transactions')}
          activeOpacity={0.7}
          style={[
            styles.kpiCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Period income"
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiTitle, { color: colors.textSecondary }]}>
              {t('finance.dashboard.totalIncome', 'Period Income')}
            </Text>
            <TrendingUp size={16} color="#10B981" />
          </View>
          <Text style={[styles.kpiValue, { color: '#10B981', fontFamily: typography.fontFamily.bold }]}>
            {formatCurrency(d.totalIncome, d.currencyCode)}
          </Text>
          <Text style={[styles.kpiSubText, { color: colors.textDisabled }]}>
            {t('finance.transactions.title', 'Transactions')} →
          </Text>
        </TouchableOpacity>

        {/* 7. Period Expenses */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('transactions')}
          activeOpacity={0.7}
          style={[
            styles.kpiCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Period expenses"
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiTitle, { color: colors.textSecondary }]}>
              {t('finance.dashboard.totalDirectExpenses', 'Period Expenses')}
            </Text>
            <TrendingDown size={16} color="#EF4444" />
          </View>
          <Text style={[styles.kpiValue, { color: '#EF4444', fontFamily: typography.fontFamily.bold }]}>
            {formatCurrency(d.totalDirectExpenses, d.currencyCode)}
          </Text>
          <Text style={[styles.kpiSubText, { color: colors.textDisabled }]}>
            {t('finance.transactions.title', 'Transactions')} →
          </Text>
        </TouchableOpacity>

        {/* 8. Purchase Payments Settled */}
        <TouchableOpacity
          onPress={() => onNavigateToTab?.('purchases')}
          activeOpacity={0.7}
          style={[
            styles.kpiCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Purchase payments"
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiTitle, { color: colors.textSecondary }]}>
              {t('finance.dashboard.purchasePayments', 'Purchase Paid')}
            </Text>
            <CreditCard size={16} color="#3B82F6" />
          </View>
          <Text style={[styles.kpiValue, { color: '#3B82F6', fontFamily: typography.fontFamily.bold }]}>
            {formatCurrency(d.totalPurchasePayments, d.currencyCode)}
          </Text>
          <Text style={[styles.kpiSubText, { color: colors.textDisabled }]}>
            {t('finance.purchases.title', 'Purchases')} →
          </Text>
        </TouchableOpacity>
      </View>

      {/* UPCOMING REMINDERS SECTION */}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
        ]}
      >
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionHeaderLeft}>
            <Bell size={16} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
              {t('finance.reminders.upcomingReminders', 'Upcoming Reminders')}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => onNavigateToTab?.('reminders')}
            hitSlop={8}
            style={styles.sectionHeaderLink}
            accessibilityRole="button"
            accessibilityLabel="View all reminders"
          >
            <Text style={[styles.sectionLinkText, { color: colors.primary, fontFamily: typography.fontFamily.medium }]}>
              {t('common.viewAll', 'View All')} ({upcomingRemindersList.length}) →
            </Text>
          </TouchableOpacity>
        </View>

        {upcomingRemindersList.length === 0 ? (
          <View style={styles.emptyInlineBox}>
            <CheckCircle size={20} color={colors.textDisabled} />
            <Text style={[styles.emptyInlineText, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
              {t('finance.reminders.noUpcomingReminders', 'No upcoming reminders for this currency.')}
            </Text>
          </View>
        ) : (
          <View style={styles.remindersList}>
            {upcomingRemindersList.map((rem) => {
              const isPast = rem.dueDate < currentTimestamp;
              return (
                <TouchableOpacity
                  key={rem.id}
                  onPress={() => onNavigateToTab?.('reminders')}
                  style={[
                    styles.reminderRow,
                    { borderBottomColor: colors.borderSubtle },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Reminder: ${rem.title}`}
                >
                  <View style={styles.reminderRowLeft}>
                    <Text
                      style={[
                        styles.reminderTitle,
                        { color: colors.text, fontFamily: typography.fontFamily.medium },
                      ]}
                      numberOfLines={1}
                    >
                      {rem.title}
                    </Text>
                    <View style={styles.reminderMetaRow}>
                      <Clock size={12} color={isPast ? '#EF4444' : colors.textSecondary} />
                      <Text
                        style={[
                          styles.reminderDate,
                          { color: isPast ? '#EF4444' : colors.textSecondary },
                        ]}
                      >
                        {new Date(rem.dueDate).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </Text>
                      {isPast ? (
                        <View style={[styles.overdueBadge, { backgroundColor: '#EF444420' }]}>
                          <Text style={styles.overdueBadgeText}>
                            {t('finance.reminders.overdue', 'OVERDUE')}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  {rem.amount ? (
                    <Text
                      style={[
                        styles.reminderAmount,
                        { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                      ]}
                    >
                      {formatCurrency(rem.amount, rem.currencyCode)}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* RECENT TRANSACTIONS SECTION */}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
        ]}
      >
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionHeaderLeft}>
            <Clock size={16} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
              {t('finance.transactions.recentTransactions', 'Recent Transactions')}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => onNavigateToTab?.('transactions')}
            hitSlop={8}
            style={styles.sectionHeaderLink}
            accessibilityRole="button"
            accessibilityLabel="View all transactions"
          >
            <Text style={[styles.sectionLinkText, { color: colors.primary, fontFamily: typography.fontFamily.medium }]}>
              {t('common.viewAll', 'View All')} ({currencyTransactions.length}) →
            </Text>
          </TouchableOpacity>
        </View>

        {recentTransactionsList.length === 0 ? (
          <View style={styles.emptyInlineBox}>
            <Wallet size={20} color={colors.textDisabled} />
            <Text style={[styles.emptyInlineText, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
              {t('finance.transactions.noTransactions', 'No transactions recorded yet in this currency.')}
            </Text>
          </View>
        ) : (
          <View style={styles.transactionsList}>
            {recentTransactionsList.map((tx) => {
              const isIncome = tx.type === 'income' || tx.type === 'money_received';
              const amtColor = isIncome ? '#10B981' : '#EF4444';
              const amtPrefix = isIncome ? '+' : '-';

              return (
                <TouchableOpacity
                  key={tx.id}
                  onPress={() => {
                    if (onSelectTransaction) {
                      onSelectTransaction(tx);
                    } else {
                      onNavigateToTab?.('transactions');
                    }
                  }}
                  style={[
                    styles.txRow,
                    { borderBottomColor: colors.borderSubtle },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Transaction: ${tx.title || tx.type}`}
                >
                  <View style={styles.txIconBox}>
                    {isIncome ? (
                      <ArrowUpRight size={18} color="#10B981" />
                    ) : (
                      <ArrowDownLeft size={18} color="#EF4444" />
                    )}
                  </View>
                  <View style={styles.txInfo}>
                    <Text
                      style={[
                        styles.txTitle,
                        { color: colors.text, fontFamily: typography.fontFamily.medium },
                      ]}
                      numberOfLines={1}
                    >
                      {tx.title || tx.type.replace(/_/g, ' ')}
                    </Text>
                    <View style={styles.txMetaRow}>
                      <Text style={[styles.txDate, { color: colors.textSecondary }]}>
                        {new Date(tx.transactionDate).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                        {tx.paymentMethod ? ` · ${tx.paymentMethod.toUpperCase()}` : ''}
                      </Text>
                      {tx.receiptUri ? (
                        <View style={styles.txReceiptChip}>
                          <Paperclip size={10} color={colors.primary} />
                          <Text style={[styles.txReceiptChipText, { color: colors.primary }]}>
                            Receipt
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.txAmount,
                      { color: amtColor, fontFamily: typography.fontFamily.semiBold },
                    ]}
                  >
                    {amtPrefix}{formatCurrency(tx.amount, tx.currencyCode)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* Visual Analytics 1: Income vs Direct Expense Comparison */}
      <View
        style={[
          styles.chartCard,
          { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
        ]}
      >
        <Text
          style={[
            styles.chartCardTitle,
            { color: colors.text, fontFamily: typography.fontFamily.semiBold },
          ]}
        >
          {t('finance.analytics.incomeVsExpense', 'Income vs Direct Expense')}
        </Text>

        <View style={styles.comparisonBarTrack}>
          <View style={[styles.comparisonBarFill, { flex: Math.max(0.01, incomePercent), backgroundColor: '#10B981' }]} />
          <View style={[styles.comparisonBarFill, { flex: Math.max(0.01, expensePercent), backgroundColor: '#EF4444' }]} />
        </View>

        <View style={styles.comparisonLegendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#10B981' }]} />
            <Text style={[styles.legendText, { color: colors.textSecondary }]}>
              {t('finance.dashboard.income', 'Income')}: {incomePercent}% ({formatCurrency(d.totalIncome, d.currencyCode)})
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#EF4444' }]} />
            <Text style={[styles.legendText, { color: colors.textSecondary }]}>
              {t('finance.dashboard.expense', 'Expense')}: {expensePercent}% ({formatCurrency(d.totalDirectExpenses, d.currencyCode)})
            </Text>
          </View>
        </View>
      </View>

      {/* Visual Analytics 2: 6-Month Monthly Trend */}
      {analyticsData && analyticsData.monthlyTrend && analyticsData.monthlyTrend.length > 0 && (
        <View
          style={[
            styles.chartCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text
            style={[
              styles.chartCardTitle,
              { color: colors.text, fontFamily: typography.fontFamily.semiBold },
            ]}
          >
            {t('finance.analytics.monthlyTrend', 'Monthly Cash Flow (6 Months)')}
          </Text>

          <View style={styles.monthlyList}>
            {analyticsData.monthlyTrend.map((m) => (
              <View key={m.monthKey} style={styles.monthlyRow}>
                <Text style={[styles.monthlyMonthText, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                  {m.monthLabel}
                </Text>
                <View style={styles.monthlyFiguresWrap}>
                  <Text style={[styles.monthlySubFigure, { color: '#10B981' }]}>
                    +{formatCurrency(m.inflow, d.currencyCode)}
                  </Text>
                  <Text style={[styles.monthlySubFigure, { color: '#EF4444' }]}>
                    -{formatCurrency(m.outflow, d.currencyCode)}
                  </Text>
                  <Text
                    style={[
                      styles.monthlyNetFigure,
                      { color: m.net >= 0 ? '#10B981' : '#EF4444', fontFamily: typography.fontFamily.bold },
                    ]}
                  >
                    {m.net >= 0 ? '+' : ''}{formatCurrency(m.net, d.currencyCode)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Visual Analytics 3: Top Expense Categories */}
      {analyticsData && analyticsData.expenseCategories && analyticsData.expenseCategories.length > 0 && (
        <View
          style={[
            styles.chartCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text
            style={[
              styles.chartCardTitle,
              { color: colors.text, fontFamily: typography.fontFamily.semiBold },
            ]}
          >
            {t('finance.analytics.topExpenseCategories', 'Category-wise Expense Breakdown')}
          </Text>

          <View style={styles.categoryBreakdownList}>
            {analyticsData.expenseCategories.slice(0, 5).map((cat, idx) => (
              <View key={`${cat.categoryName}_${idx}`} style={styles.categoryItem}>
                <View style={styles.categoryItemHeader}>
                  <Text style={[styles.categoryName, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                    {cat.categoryName} ({cat.count})
                  </Text>
                  <Text style={[styles.categoryAmount, { color: '#EF4444', fontFamily: typography.fontFamily.bold }]}>
                    {formatCurrency(cat.amount, d.currencyCode)} ({cat.percentage.toFixed(1)}%)
                  </Text>
                </View>
                <View style={styles.catBarTrack}>
                  <View
                    style={[
                      styles.catBarFill,
                      { width: `${Math.min(100, Math.max(2, cat.percentage))}%`, backgroundColor: '#F59E0B' },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Visual Analytics 4: Top Debtors and Creditors */}
      {analyticsData && (analyticsData.topDebtors.length > 0 || analyticsData.topCreditors.length > 0) && (
        <View
          style={[
            styles.chartCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text
            style={[
              styles.chartCardTitle,
              { color: colors.text, fontFamily: typography.fontFamily.semiBold },
            ]}
          >
            {t('finance.analytics.debtorsAndCreditors', 'Debtors & Creditors')}
          </Text>

          {analyticsData.topDebtors.length > 0 && (
            <View style={styles.entitySection}>
              <Text style={[styles.entitySubHeader, { color: '#10B981', fontFamily: typography.fontFamily.semiBold }]}>
                {t('finance.analytics.topDebtors', 'People Who Owe You (Receivable)')}
              </Text>
              {analyticsData.topDebtors.slice(0, 3).map((item, i) => (
                <View key={`debtor_${i}`} style={styles.entityRow}>
                  <Text style={[styles.entityName, { color: colors.text }]}>{item.name}</Text>
                  <Text style={[styles.entityAmount, { color: '#10B981', fontFamily: typography.fontFamily.bold }]}>
                    {formatCurrency(item.amount, d.currencyCode)}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {analyticsData.topCreditors.length > 0 && (
            <View style={[styles.entitySection, { marginTop: 10 }]}>
              <Text style={[styles.entitySubHeader, { color: '#EF4444', fontFamily: typography.fontFamily.semiBold }]}>
                {t('finance.analytics.topCreditors', 'People You Owe (Payable)')}
              </Text>
              {analyticsData.topCreditors.slice(0, 3).map((item, i) => (
                <View key={`creditor_${i}`} style={styles.entityRow}>
                  <Text style={[styles.entityName, { color: colors.text }]}>{item.name}</Text>
                  <Text style={[styles.entityAmount, { color: '#EF4444', fontFamily: typography.fontFamily.bold }]}>
                    {formatCurrency(item.amount, d.currencyCode)}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {/* Global Empty State Banner */}
      {!hasAnyData && (
        <View
          style={[
            styles.globalEmptyCard,
            { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <Wallet size={36} color={colors.primary} />
          <Text style={[styles.globalEmptyTitle, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
            {t('finance.dashboard.noFinanceData', 'No Financial Records Found')}
          </Text>
          <Text style={[styles.globalEmptyDesc, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
            {t('finance.dashboard.getStarted', 'Start tracking income, expenses, vendor purchases, and loans with actual figures in real time.')}
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingBottom: 8,
  },
  controlSection: {
    marginBottom: 6,
  },
  controlHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  controlLabel: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  exportActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallExportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  smallExportBtnText: {
    fontSize: 11,
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  currencyPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  currencyPillText: {
    fontSize: 12,
  },
  presetPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  presetPillText: {
    fontSize: 12,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 8,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  retryText: {
    fontSize: 12,
  },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  loadingText: {
    fontSize: 12,
  },
  netCashFlowCard: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    marginTop: 12,
    marginBottom: 12,
  },
  netCashFlowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  netCashFlowLabel: {
    fontSize: 13,
  },
  netBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  netBadgeText: {
    fontSize: 11,
  },
  netCashFlowAmount: {
    fontSize: 26,
  },
  pulseCardsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  pulseCard: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  pulseCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  pulseIconTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pulseTitle: {
    fontSize: 13,
  },
  pulseStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pulseStatCol: {
    flex: 1,
  },
  pulseStatLabel: {
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  pulseStatValue: {
    fontSize: 13,
  },
  pulseDivider: {
    width: 1,
    height: 24,
    marginHorizontal: 6,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  kpiCard: {
    flex: 1,
    minWidth: '47%',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  kpiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  kpiTitle: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  kpiValue: {
    fontSize: 15,
  },
  kpiSubText: {
    fontSize: 11,
    marginTop: 4,
  },
  sectionCard: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
  },
  sectionHeaderLink: {
    paddingVertical: 2,
  },
  sectionLinkText: {
    fontSize: 12,
  },
  emptyInlineBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  emptyInlineText: {
    fontSize: 12,
  },
  remindersList: {
    gap: 8,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  reminderRowLeft: {
    flex: 1,
    marginRight: 10,
  },
  reminderTitle: {
    fontSize: 13,
    marginBottom: 2,
  },
  reminderMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reminderDate: {
    fontSize: 11,
  },
  overdueBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  overdueBadgeText: {
    fontSize: 9,
    color: '#EF4444',
    fontWeight: '700',
  },
  reminderAmount: {
    fontSize: 13,
  },
  transactionsList: {
    gap: 6,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  txIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  txInfo: {
    flex: 1,
  },
  txTitle: {
    fontSize: 13,
    marginBottom: 2,
  },
  txDate: {
    fontSize: 11,
  },
  txMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  txReceiptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#3B82F618',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  txReceiptChipText: {
    fontSize: 10,
    fontWeight: '600',
  },
  txAmount: {
    fontSize: 13,
  },
  chartCard: {
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  chartCardTitle: {
    fontSize: 14,
    marginBottom: 10,
  },
  comparisonBarTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    backgroundColor: '#64748B30',
    marginBottom: 10,
  },
  comparisonBarFill: {
    height: '100%',
  },
  comparisonLegendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
  },
  monthlyList: {
    gap: 8,
  },
  monthlyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#64748B20',
  },
  monthlyMonthText: {
    fontSize: 13,
    minWidth: 50,
  },
  monthlyFiguresWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  monthlySubFigure: {
    fontSize: 11,
  },
  monthlyNetFigure: {
    fontSize: 13,
    minWidth: 60,
    textAlign: 'right',
  },
  categoryBreakdownList: {
    gap: 8,
  },
  categoryItem: {
    gap: 4,
  },
  categoryItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  categoryName: {
    fontSize: 12,
  },
  categoryAmount: {
    fontSize: 12,
  },
  catBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#64748B20',
    overflow: 'hidden',
  },
  catBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  entitySection: {
    gap: 6,
  },
  entitySubHeader: {
    fontSize: 12,
    marginBottom: 2,
  },
  entityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
  },
  entityName: {
    fontSize: 13,
  },
  entityAmount: {
    fontSize: 13,
  },
  globalEmptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 10,
    marginBottom: 20,
    gap: 10,
  },
  globalEmptyTitle: {
    fontSize: 16,
    textAlign: 'center',
  },
  globalEmptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
