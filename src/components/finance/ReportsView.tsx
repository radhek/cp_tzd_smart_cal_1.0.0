import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useFinanceStore } from '../../store/useFinanceStore';
import {
  CurrencyCode,
  FinanceReportType,
  FinanceReportResult,
} from '../../types/finance';
import { DateRangePreset, getDateRangeTimestamps } from '../../utils/dateFilterUtils';
import { ReportDetailsModal } from './ReportDetailsModal';
import {
  TrendingUp,
  TrendingDown,
  ShoppingBag,
  CreditCard,
  AlertCircle,
  Users,
  Store,
  Layers,
  ArrowRight,
  PieChart,
} from 'lucide-react-native';

const SUPPORTED_CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'CAD', 'EUR', 'GBP', 'AUD'];

const DATE_PRESETS: { key: DateRangePreset; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'This Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'this_year', label: 'This Year' },
];

export interface ReportsViewProps {
  projectId?: string | null;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ projectId }) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();

  const {
    selectedCurrency,
    selectedDateRange,
    setSelectedCurrency,
    setSelectedDateRange,
    generateReport,
    isGeneratingReport,
  } = useFinanceStore();

  const [activeReportModal, setActiveReportModal] = useState<FinanceReportResult | null>(null);

  const reportItems: {
    type: FinanceReportType;
    title: string;
    description: string;
    icon: React.ReactNode;
    color: string;
  }[] = [
    {
      type: 'income',
      title: t('finance.reports.catalog.incomeTitle', 'Income Report'),
      description: t('finance.reports.catalog.incomeDesc', 'Earnings, salary, and revenue breakdown by category'),
      icon: <TrendingUp size={20} color="#10B981" />,
      color: '#10B981',
    },
    {
      type: 'expense',
      title: t('finance.reports.catalog.expenseTitle', 'Expense Report'),
      description: t('finance.reports.catalog.expenseDesc', 'Operating, daily, and recurring expenditures'),
      icon: <TrendingDown size={20} color="#EF4444" />,
      color: '#EF4444',
    },
    {
      type: 'purchase',
      title: t('finance.reports.catalog.purchaseTitle', 'Purchase Invoices'),
      description: t('finance.reports.catalog.purchaseDesc', 'Orders, vendor invoices, tax, discounts and settlements'),
      icon: <ShoppingBag size={20} color="#8B5CF6" />,
      color: '#8B5CF6',
    },
    {
      type: 'payment',
      title: t('finance.reports.catalog.paymentTitle', 'Payment Transactions'),
      description: t('finance.reports.catalog.paymentDesc', 'Complete cash outflows, settlements and refunds'),
      icon: <CreditCard size={20} color="#3B82F6" />,
      color: '#3B82F6',
    },
    {
      type: 'outstanding_payables',
      title: t('finance.reports.catalog.payablesTitle', 'Outstanding Payables'),
      description: t('finance.reports.catalog.payablesDesc', 'Unsettled bills, vendor dues and money to pay'),
      icon: <AlertCircle size={20} color="#F59E0B" />,
      color: '#F59E0B',
    },
    {
      type: 'outstanding_receivables',
      title: t('finance.reports.catalog.receivablesTitle', 'Outstanding Receivables'),
      description: t('finance.reports.catalog.receivablesDesc', 'Pending collections, debtor balances and money to receive'),
      icon: <TrendingUp size={20} color="#14B8A6" />,
      color: '#14B8A6',
    },
    {
      type: 'person_ledger',
      title: t('finance.reports.catalog.personLedgerTitle', 'Person-wise Ledger'),
      description: t('finance.reports.catalog.personLedgerDesc', 'Balances, borrowings, and historical statements per contact'),
      icon: <Users size={20} color="#06B6D4" />,
      color: '#06B6D4',
    },
    {
      type: 'vendor_purchases',
      title: t('finance.reports.catalog.vendorPurchasesTitle', 'Vendor-wise Purchases'),
      description: t('finance.reports.catalog.vendorPurchasesDesc', 'Purchase history, total billed, paid, and outstanding by vendor'),
      icon: <Store size={20} color="#EC4899" />,
      color: '#EC4899',
    },
    {
      type: 'cash_flow',
      title: t('finance.reports.catalog.cashFlowTitle', 'Cash Flow Statement'),
      description: t('finance.reports.catalog.cashFlowDesc', 'Reconciled inflows, outflows and net position over time'),
      icon: <Layers size={20} color="#6366F1" />,
      color: '#6366F1',
    },
    {
      type: 'category_expenses',
      title: t('finance.reports.catalog.categoryExpenseTitle', 'Category-wise Expenses'),
      description: t('finance.reports.catalog.categoryExpenseDesc', 'Expense distribution and percentage share by category'),
      icon: <PieChart size={20} color="#F97316" />,
      color: '#F97316',
    },
  ];

  const handleSelectReport = async (type: FinanceReportType) => {
    try {
      const { start, end } = getDateRangeTimestamps(
        selectedDateRange.preset,
        selectedDateRange.startDate,
        selectedDateRange.endDate
      );
      const res = await generateReport(type, {
        projectId,
        currencyCode: selectedCurrency,
        startDate: start,
        endDate: end,
      });
      setActiveReportModal(res);
    } catch {
      Alert.alert(
        t('common.error', 'Error'),
        t('finance.reports.generateError', 'Failed to generate report.')
      );
    }
  };

  return (
    <View style={styles.container}>
      {/* Currency Selector Bar */}
      <View style={styles.filterSection}>
        <Text
          style={[
            styles.filterLabel,
            { color: colors.textSecondary, fontFamily: typography.fontFamily.semiBold },
          ]}
        >
          {t('finance.dashboard.currency', 'Currency')}
        </Text>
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

      {/* Date Range Selector Bar */}
      <View style={styles.filterSection}>
        <Text
          style={[
            styles.filterLabel,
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
                  {p.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Reports Catalog Grid */}
      <View style={styles.catalogContainer}>
        {reportItems.map((item) => (
          <TouchableOpacity
            key={item.type}
            onPress={() => handleSelectReport(item.type)}
            disabled={isGeneratingReport}
            activeOpacity={0.7}
            style={[
              styles.reportCard,
              {
                backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <View style={[styles.iconWrap, { backgroundColor: item.color + '18' }]}>
              {item.icon}
            </View>

            <View style={styles.reportTextWrap}>
              <Text
                style={[
                  styles.reportTitle,
                  { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                ]}
              >
                {item.title}
              </Text>
              <Text
                style={[
                  styles.reportDesc,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                ]}
                numberOfLines={2}
              >
                {item.description}
              </Text>
            </View>

            <View style={styles.arrowWrap}>
              <ArrowRight size={18} color={colors.textSecondary} />
            </View>
          </TouchableOpacity>
        ))}
      </View>

      {/* Loading Overlay */}
      {isGeneratingReport && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text
            style={[
              styles.loadingText,
              { color: colors.text, fontFamily: typography.fontFamily.medium },
            ]}
          >
            {t('finance.reports.generating', 'Compiling report data...')}
          </Text>
        </View>
      )}

      {/* Details / Export Modal */}
      <ReportDetailsModal
        visible={!!activeReportModal}
        onClose={() => setActiveReportModal(null)}
        report={activeReportModal}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingBottom: 24,
  },
  filterSection: {
    marginBottom: 12,
  },
  filterLabel: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  currencyPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  currencyPillText: {
    fontSize: 12,
  },
  presetPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  presetPillText: {
    fontSize: 12,
  },
  catalogContainer: {
    marginTop: 8,
    gap: 10,
  },
  reportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    gap: 12,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportTextWrap: {
    flex: 1,
  },
  reportTitle: {
    fontSize: 15,
    marginBottom: 2,
  },
  reportDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  arrowWrap: {
    paddingLeft: 4,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#00000060',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
  },
});
