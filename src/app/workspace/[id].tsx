import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { WorkspaceItem, WorkspaceItemHistory } from '../../types/workspace';
import { getCalculator, getAllCalculators } from '../../calculators/registry';
import { WorkspaceRepository } from '../../services/workspace/workspaceRepository';
import { WorkspaceExportService } from '../../services/workspace/workspaceExportService';
import { CategoryIcon, getCategoryColor } from '../../components/common/CategoryIcon';
import {
  ArrowLeft,
  Share2,
  Plus,
  Trash2,
  History as HistoryIcon,
  Edit3,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  FileText,
  Sparkles,
  RotateCcw,
  Check,
  X,
  FileDown,
  Copy,
  Eye,
  Search,
  TrendingDown,
  TrendingUp,
  ShoppingBag,
  CreditCard,
  ArrowDownRight,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
  UserPlus,
  Ban,
  Bell,
  Paperclip,
} from 'lucide-react-native';
import { useFinanceStore } from '../../store/useFinanceStore';
import { QuickActionModal } from '../../components/finance/QuickActionModal';
import { PurchaseDetailsModal } from '../../components/finance/PurchaseDetailsModal';
import { TransactionDetailsModal } from '../../components/finance/TransactionDetailsModal';
import { AddEditPersonModal } from '../../components/finance/AddEditPersonModal';
import { GiveReceiveMoneyModal, MoneyActionType } from '../../components/finance/GiveReceiveMoneyModal';
import { PersonLedgerModal } from '../../components/finance/PersonLedgerModal';
import { AddEditReminderModal } from '../../components/finance/AddEditReminderModal';
import { ReminderDetailsModal } from '../../components/finance/ReminderDetailsModal';
import { ReminderCard } from '../../components/finance/ReminderCard';
import { FinancialDashboardView } from '../../components/finance/FinancialDashboardView';
import { ReportsView } from '../../components/finance/ReportsView';
import { formatCurrency } from '../../utils/currencyUtils';
import { FinancePurchase, FinancePerson, FinanceReminder, FinanceTransaction } from '../../types/finance';
import { AttachmentService } from '../../services/storage/attachmentService';
import {
  getEffectiveReminderStatus,
  sortReminders,
} from '../../utils/reminderDateUtils';

const CATEGORY_TABS = [
  { id: 'all', labelKey: 'common.all' },
  { id: 'finance', labelKey: 'categories.finance' },
  { id: 'business', labelKey: 'categories.business' },
  { id: 'dailyLife', labelKey: 'categories.dailyLife' },
  { id: 'dateTime', labelKey: 'categories.dateTime' },
  { id: 'health', labelKey: 'categories.health' },
  { id: 'converters', labelKey: 'categories.converters' },
];

export default function WorkspaceProjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, typography, shadows, isDarkMode } = useAppTheme();
  const { t, i18n } = useTranslation();

  const {
    currentProject,
    currentItems,
    selectProject,
    updateProject,
    deleteItem,
    addItem,
    reorderItems,
  } = useWorkspaceStore();

  const isGeneral = id === 'general';
  const targetProjectId = isGeneral ? null : (id || null);

  const {
    transactions,
    purchases,
    payments,
    people,
    peopleSummaries,
    reminders,
    loadProjectFinance,
    voidTransaction,
    completeReminder,
  } = useFinanceStore();

  const [activeTab, setActiveTab] = useState<'overview' | 'transactions' | 'purchases' | 'people' | 'reminders' | 'reports' | 'calculations'>(
    isGeneral ? 'overview' : 'calculations'
  );

  const [isQuickActionVisible, setIsQuickActionVisible] = useState(false);
  const [quickActionMode, setQuickActionMode] = useState<'expense' | 'income' | 'purchase' | 'payment'>('expense');
  const [selectedPurchaseForPayment, setSelectedPurchaseForPayment] = useState<FinancePurchase | null>(null);

  const [viewingPurchase, setViewingPurchase] = useState<FinancePurchase | null>(null);
  const [isPurchaseDetailsVisible, setIsPurchaseDetailsVisible] = useState(false);

  // Transaction details & edit modal state
  const [viewingTransaction, setViewingTransaction] = useState<FinanceTransaction | null>(null);
  const [isTransactionDetailsVisible, setIsTransactionDetailsVisible] = useState(false);
  const [transactionDetailsMode, setTransactionDetailsMode] = useState<'view' | 'edit'>('view');

  // People & Ledger state
  const [peopleSearchQuery, setPeopleSearchQuery] = useState('');
  const [selectedPersonRole, setSelectedPersonRole] = useState<string>('all');
  const [viewingPersonForLedger, setViewingPersonForLedger] = useState<FinancePerson | null>(null);
  const [isPersonLedgerVisible, setIsPersonLedgerVisible] = useState(false);
  const [isAddEditPersonVisible, setIsAddEditPersonVisible] = useState(false);
  const [personToEdit, setPersonToEdit] = useState<FinancePerson | null>(null);
  const [isGiveReceiveMoneyVisible, setIsGiveReceiveMoneyVisible] = useState(false);
  const [giveReceiveDefaultPersonId, setGiveReceiveDefaultPersonId] = useState<string | null>(null);
  const [giveReceiveDefaultMode, setGiveReceiveDefaultMode] = useState<MoneyActionType>('give');

  // Reminders state
  const [reminderFilter, setReminderFilter] = useState<'all' | 'upcoming' | 'overdue' | 'snoozed' | 'completed'>('all');
  const [isAddEditReminderVisible, setIsAddEditReminderVisible] = useState(false);
  const [reminderToEdit, setReminderToEdit] = useState<FinanceReminder | null>(null);
  const [viewingReminder, setViewingReminder] = useState<FinanceReminder | null>(null);
  const [isReminderDetailsVisible, setIsReminderDetailsVisible] = useState(false);

  const [projectNotes, setProjectNotes] = useState('');
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [selectedItemForHistory, setSelectedItemForHistory] = useState<WorkspaceItem | null>(null);
  const [historyList, setHistoryList] = useState<WorkspaceItemHistory[]>([]);
  const [isHistoryModalVisible, setIsHistoryModalVisible] = useState(false);

  // View item details modal state
  const [viewingItem, setViewingItem] = useState<WorkspaceItem | null>(null);

  // Add Item Modal & Search/Filter states
  const [isAddModalVisible, setIsAddModalVisible] = useState(false);
  const [calcSearchQuery, setCalcSearchQuery] = useState('');
  const [calcSelectedCategory, setCalcSelectedCategory] = useState('all');

  const [isExportModalVisible, setIsExportModalVisible] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (id && !isGeneral) {
      selectProject(id);
    }
    loadProjectFinance(targetProjectId);
  }, [id, isGeneral, selectProject, loadProjectFinance, targetProjectId]);

  const allCalculatorsList = useMemo(() => getAllCalculators(), []);

  // Filter 45 calculators dynamically based on category and search query
  const filteredCalculators = useMemo(() => {
    let list = allCalculatorsList;
    if (calcSelectedCategory !== 'all') {
      list = list.filter((c) => c.definition.category === calcSelectedCategory);
    }
    if (calcSearchQuery.trim()) {
      const q = calcSearchQuery.trim().toLowerCase();
      list = list.filter((c) => {
        const title = t(c.definition.titleKey).toLowerCase();
        const desc = t(c.definition.descriptionKey).toLowerCase();
        const calcId = c.definition.id.toLowerCase();
        return title.includes(q) || desc.includes(q) || calcId.includes(q);
      });
    }
    return list;
  }, [allCalculatorsList, calcSelectedCategory, calcSearchQuery, t]);

  // Filter people based on search and role
  const filteredPeople = useMemo(() => {
    let list = people;
    if (selectedPersonRole !== 'all') {
      list = list.filter((p) => p.role === selectedPersonRole);
    }
    if (peopleSearchQuery.trim()) {
      const q = peopleSearchQuery.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.phone && p.phone.toLowerCase().includes(q)) ||
          (p.email && p.email.toLowerCase().includes(q))
      );
    }
    return list;
  }, [people, selectedPersonRole, peopleSearchQuery]);

  // Aggregate total receivables and payables across all people
  const peopleTotals = useMemo(() => {
    let totalReceivables = 0;
    let totalPayables = 0;
    Object.values(peopleSummaries).forEach((s) => {
      totalReceivables += s.totalReceivable;
      totalPayables += s.totalPayable;
    });
    return {
      totalReceivables,
      totalPayables,
      net: totalReceivables - totalPayables,
    };
  }, [peopleSummaries]);

  const [referenceTime] = useState(() => Date.now());

  // Aggregate reminders and filter counts dynamically
  const { filteredReminders, upcomingCount, overdueCount, snoozedCount, completedCount } = useMemo(() => {
    const now = referenceTime;
    let upcoming = 0;
    let overdue = 0;
    let snoozed = 0;
    let completed = 0;

    const list = reminders.filter((rem) => {
      const status = getEffectiveReminderStatus(rem, now);
      if (status === 'upcoming') upcoming++;
      else if (status === 'overdue') overdue++;
      else if (status === 'snoozed') snoozed++;
      else if (status === 'completed') completed++;

      if (reminderFilter === 'all') return true;
      if (reminderFilter === 'upcoming') return status === 'upcoming';
      if (reminderFilter === 'overdue') return status === 'overdue';
      if (reminderFilter === 'snoozed') return status === 'snoozed';
      if (reminderFilter === 'completed') return status === 'completed';
      return true;
    });

    const sortedList = sortReminders(list, reminderFilter);

    return {
      filteredReminders: sortedList,
      upcomingCount: upcoming,
      overdueCount: overdue,
      snoozedCount: snoozed,
      completedCount: completed,
    };
  }, [reminders, reminderFilter, referenceTime]);

  const handleToggleEditNotes = () => {
    if (!isEditingNotes) {
      setProjectNotes(currentProject?.description || '');
    }
    setIsEditingNotes(!isEditingNotes);
  };

  const handleSaveProjectNotes = async () => {
    if (!currentProject) return;
    await updateProject(currentProject.id, { description: projectNotes });
    setIsEditingNotes(false);
  };

  const handleOpenHistory = async (item: WorkspaceItem) => {
    setSelectedItemForHistory(item);
    const history = await WorkspaceRepository.getItemHistory(item.id);
    setHistoryList(history);
    setIsHistoryModalVisible(true);
  };

  const handleRestoreSnapshot = async (historyId: string) => {
    if (!selectedItemForHistory) return;
    const restored = await WorkspaceRepository.restoreSnapshot(selectedItemForHistory.id, historyId);
    if (restored) {
      if (id) await selectProject(id);
      setIsHistoryModalVisible(false);
      Alert.alert(t('common.success', 'Success'), t('workspace.restoredSnapshot', 'Restored previous calculation version'));
    }
  };

  // Universal Edit: opens real calculator screen with prefilled inputs & targetProjectId
  const handleStartEditItem = (item: WorkspaceItem) => {
    if (!item.calculatorId || !currentProject) return;
    setViewingItem(null);
    router.push({
      pathname: `/calculator/${item.calculatorId}`,
      params: {
        ...(item.inputs || {}),
        editWorkspaceItemId: item.id,
        targetProjectId: currentProject.id,
        initialTitle: item.title,
        initialNotes: item.notes || '',
      },
    } as any);
  };

  // Duplicate calculation item
  const handleDuplicateItem = async (item: WorkspaceItem) => {
    if (!currentProject) return;
    try {
      await addItem({
        projectId: currentProject.id,
        itemType: item.itemType,
        calculatorId: item.calculatorId,
        title: `${item.title} (${t('common.copy', 'Copy')})`,
        inputs: item.inputs ? { ...item.inputs } : undefined,
        results: item.results ? { ...item.results } : undefined,
        notes: item.notes,
      });
    } catch {
      Alert.alert(t('common.error', 'Error'), t('workspace.duplicateError', 'Could not duplicate calculation.'));
    }
  };

  const handleDeleteItem = (item: WorkspaceItem) => {
    Alert.alert(
      t('workspace.deleteItemTitle', 'Remove Item?'),
      t('workspace.deleteItemDesc', `Remove "${item.title}" from this project?`),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.delete', 'Remove'),
          style: 'destructive',
          onPress: () => {
            if (viewingItem?.id === item.id) setViewingItem(null);
            deleteItem(item.id);
          },
        },
      ]
    );
  };

  const handleMoveItem = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= currentItems.length) return;

    const newIds = currentItems.map((item) => item.id);
    const temp = newIds[index];
    newIds[index] = newIds[targetIndex];
    newIds[targetIndex] = temp;

    await reorderItems(newIds);
  };

  const handleSelectCalculator = (calcId: string) => {
    if (!currentProject) return;
    setIsAddModalVisible(false);
    setCalcSearchQuery('');
    setCalcSelectedCategory('all');
    router.push(`/calculator/${calcId}?targetProjectId=${currentProject.id}` as any);
  };

  // Export handlers
  const handleExportPdf = async () => {
    if (!currentProject) return;
    setIsExporting(true);
    try {
      await WorkspaceExportService.exportPdfAndShare(currentProject, currentItems);
      setIsExportModalVisible(false);
    } catch {
      Alert.alert('Export Failed', 'Could not generate PDF');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareText = async () => {
    if (!currentProject) return;
    setIsExportModalVisible(false);
    await WorkspaceExportService.shareTextSummary(currentProject, currentItems);
  };

  const handleExportJson = async () => {
    if (!currentProject) return;
    setIsExportModalVisible(false);
    await WorkspaceExportService.exportJsonBackup(currentProject, currentItems);
  };

  const formatDate = (timestamp: number) => {
    return new Intl.DateTimeFormat(i18n.language, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  };

  const displayProject = isGeneral
    ? {
        id: 'general',
        title: t('finance.everydayFinance', 'Everyday Personal Finance'),
        description: t('finance.everydayFinanceDesc', 'Daily expenses, purchases, and personal ledger'),
        category: 'finance',
        isPinned: true,
        isArchived: false,
        createdAt: 0,
        updatedAt: 0,
      }
    : currentProject;

  if (!displayProject) {
    return (
      <View style={[styles.container, { backgroundColor: isDarkMode ? '#0A1826' : colors.background }]}>
        <Stack.Screen
          options={{
            title: t('workspace.title', 'Smart Workspace'),
            headerShown: true,
            headerStyle: {
              backgroundColor: isDarkMode ? '#0A2031' : colors.surface,
            },
            headerTintColor: colors.text,
            headerTitleStyle: {
              fontFamily: typography.fontFamily.semiBold,
              fontSize: 18,
            },
            headerShadowVisible: false,
            headerLeft: () => (
              <TouchableOpacity
                onPress={() => router.back()}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.headerBackBtn}
                accessibilityRole="button"
                accessibilityLabel={t('common.back', 'Back')}
              >
                <ArrowLeft size={22} color={colors.text} />
              </TouchableOpacity>
            ),
          }}
        />
        <View style={styles.loadingContainer}>
          <Text style={{ color: colors.textSecondary }}>{t('workspace.loading', 'Loading workspace...')}</Text>
        </View>
      </View>
    );
  }

  const subtitleText = isGeneral
    ? `${t(transactions.length === 1 ? 'workspace.transactionCount_one' : 'workspace.transactionCount_other', { count: transactions.length, defaultValue: `${transactions.length} ${transactions.length === 1 ? 'transaction' : 'transactions'}` })} · ${t(purchases.length === 1 ? 'workspace.purchaseCount_one' : 'workspace.purchaseCount_other', { count: purchases.length, defaultValue: `${purchases.length} ${purchases.length === 1 ? 'purchase' : 'purchases'}` })} · ${t(people.length === 1 ? 'workspace.contactCount_one' : 'workspace.contactCount_other', { count: people.length, defaultValue: `${people.length} ${people.length === 1 ? 'contact' : 'contacts'}` })}`
    : `${t(currentItems.length === 1 ? 'workspace.calculationCount_one' : 'workspace.calculationCount_other', { count: currentItems.length, defaultValue: `${currentItems.length} ${currentItems.length === 1 ? 'calculation' : 'calculations'}` })} · ${t(people.length === 1 ? 'workspace.contactCount_one' : 'workspace.contactCount_other', { count: people.length, defaultValue: `${people.length} ${people.length === 1 ? 'contact' : 'contacts'}` })}`;

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#0A1826' : colors.background }]}>
      {/* Top Navigation Bar */}
      <Stack.Screen
        options={{
          title: t('workspace.title', 'Smart Workspace'),
          headerShown: true,
          headerStyle: {
            backgroundColor: isDarkMode ? '#0A2031' : colors.surface,
          },
          headerTintColor: colors.text,
          headerTitleStyle: {
            fontFamily: typography.fontFamily.semiBold,
            fontSize: 18,
          },
          headerShadowVisible: false,
          headerLeft: () => (
            <TouchableOpacity
              onPress={() => router.back()}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.headerBackBtn}
              accessibilityRole="button"
              accessibilityLabel={t('common.back', 'Back')}
            >
              <ArrowLeft size={22} color={colors.text} />
            </TouchableOpacity>
          ),
        }}
      />

      {/* Project Information Section */}
      <View
        style={[
          styles.projectInfoSection,
          {
            backgroundColor: isDarkMode ? '#0A2031' : colors.surface,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <View style={styles.titleWrap}>
          <Text
            style={[styles.headerTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}
            numberOfLines={1}
          >
            {displayProject.title}
          </Text>
          <Text
            style={[styles.headerSubtitle, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}
          >
            {subtitleText}
          </Text>
        </View>
        {!isGeneral && (
          <TouchableOpacity
            onPress={() => setIsExportModalVisible(true)}
            hitSlop={8}
            style={styles.headerActionBtn}
            accessibilityRole="button"
            accessibilityLabel={t('workspace.exportReport', 'Export Report')}
          >
            <Share2 size={20} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Top Module Tabs */}
      <View
        style={{
          backgroundColor: isDarkMode ? '#0A2031' : colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: colors.borderSubtle,
        }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.moduleTabsRow}
        >
          <TouchableOpacity
            onPress={() => setActiveTab('overview')}
            style={[styles.moduleTab, activeTab === 'overview' && { borderBottomColor: colors.primary, borderBottomWidth: 2 }]}
          >
            <Text
              style={[
                styles.moduleTabText,
                {
                  color: activeTab === 'overview' ? colors.primary : colors.textSecondary,
                  fontFamily: activeTab === 'overview' ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                },
              ]}
            >
              {t('finance.modules.overview', 'Overview')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('transactions')}
            style={[styles.moduleTab, activeTab === 'transactions' && { borderBottomColor: colors.primary, borderBottomWidth: 2 }]}
          >
            <Text
              style={[
                styles.moduleTabText,
                {
                  color: activeTab === 'transactions' ? colors.primary : colors.textSecondary,
                  fontFamily: activeTab === 'transactions' ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                },
              ]}
            >
              {t('finance.modules.transactions', 'Transactions')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('purchases')}
            style={[styles.moduleTab, activeTab === 'purchases' && { borderBottomColor: colors.primary, borderBottomWidth: 2 }]}
          >
            <Text
              style={[
                styles.moduleTabText,
                {
                  color: activeTab === 'purchases' ? colors.primary : colors.textSecondary,
                  fontFamily: activeTab === 'purchases' ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                },
              ]}
            >
              {t('finance.modules.purchases', 'Purchases')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('people')}
            style={[styles.moduleTab, activeTab === 'people' && { borderBottomColor: colors.primary, borderBottomWidth: 2 }]}
          >
            <Text
              style={[
                styles.moduleTabText,
                {
                  color: activeTab === 'people' ? colors.primary : colors.textSecondary,
                  fontFamily: activeTab === 'people' ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                },
              ]}
            >
              {t('finance.people.title', 'People')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('reminders')}
            style={[styles.moduleTab, activeTab === 'reminders' && { borderBottomColor: colors.primary, borderBottomWidth: 2 }]}
          >
            <Text
              style={[
                styles.moduleTabText,
                {
                  color: activeTab === 'reminders' ? colors.primary : colors.textSecondary,
                  fontFamily: activeTab === 'reminders' ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                },
              ]}
            >
              {t('finance.reminders.tabTitle', 'Reminders')} {overdueCount > 0 ? `(${overdueCount})` : ''}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('reports')}
            style={[styles.moduleTab, activeTab === 'reports' && { borderBottomColor: colors.primary, borderBottomWidth: 2 }]}
          >
            <Text
              style={[
                styles.moduleTabText,
                {
                  color: activeTab === 'reports' ? colors.primary : colors.textSecondary,
                  fontFamily: activeTab === 'reports' ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                },
              ]}
            >
              {t('finance.reports.tabTitle', 'Reports')}
            </Text>
          </TouchableOpacity>

          {!isGeneral && (
            <TouchableOpacity
              onPress={() => setActiveTab('calculations')}
              style={[styles.moduleTab, activeTab === 'calculations' && { borderBottomColor: colors.primary, borderBottomWidth: 2 }]}
            >
              <Text
                style={[
                  styles.moduleTabText,
                  {
                    color: activeTab === 'calculations' ? colors.primary : colors.textSecondary,
                    fontFamily: activeTab === 'calculations' ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                  },
                ]}
              >
                {t('finance.modules.calculations', 'Calculations')}
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
      >
        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <View style={styles.tabContentContainer}>
            {/* Comprehensive Financial Dashboard View */}
            <FinancialDashboardView
              projectId={targetProjectId}
              onNavigateToTab={(tab) => setActiveTab(tab)}
              onSelectTransaction={(tx) => {
                setViewingTransaction(tx);
                setTransactionDetailsMode('view');
                setIsTransactionDetailsVisible(true);
              }}
            />

            {/* Quick Action Row */}
            <View style={styles.overviewActionRow}>
              <TouchableOpacity
                onPress={() => {
                  setQuickActionMode('expense');
                  setSelectedPurchaseForPayment(null);
                  setIsQuickActionVisible(true);
                }}
                style={[styles.actionBtn, { backgroundColor: '#EF4444' }]}
              >
                <ArrowDownRight size={16} color="#FFF" />
                <Text style={styles.actionBtnText}>{t('finance.quickActions.addExpense', '+ Expense')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setQuickActionMode('purchase');
                  setSelectedPurchaseForPayment(null);
                  setIsQuickActionVisible(true);
                }}
                style={[styles.actionBtn, { backgroundColor: colors.primary }]}
              >
                <ShoppingBag size={16} color="#FFF" />
                <Text style={styles.actionBtnText}>{t('finance.quickActions.addPurchase', '+ Purchase')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setQuickActionMode('income');
                  setSelectedPurchaseForPayment(null);
                  setIsQuickActionVisible(true);
                }}
                style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
              >
                <ArrowUpRight size={16} color="#FFF" />
                <Text style={styles.actionBtnText}>{t('finance.quickActions.addIncome', '+ Income')}</Text>
              </TouchableOpacity>
            </View>

            {/* Recent Transactions List */}
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                {t('finance.transactions.title', 'Recent Transactions')}
              </Text>
              <TouchableOpacity onPress={() => setActiveTab('transactions')}>
                <Text style={[styles.viewAllText, { color: colors.primary }]}>View All ({transactions.length})</Text>
              </TouchableOpacity>
            </View>

            {transactions.slice(0, 3).map((tx) => (
              <View
                key={tx.id}
                style={[
                  styles.overviewTxItem,
                  { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={styles.txIconWrap}>
                  {tx.type === 'income' ? (
                    <TrendingUp size={18} color="#10B981" />
                  ) : (
                    <TrendingDown size={18} color="#EF4444" />
                  )}
                </View>
                <View style={styles.txTextWrap}>
                  <Text style={[styles.txTitle, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                    {tx.title}
                  </Text>
                  <Text style={[styles.txDate, { color: colors.textSecondary }]}>
                    {formatDate(tx.transactionDate)} · {tx.paymentMethod.toUpperCase()}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.txAmount,
                    {
                      color: tx.type === 'income' ? '#10B981' : '#EF4444',
                      fontFamily: typography.fontFamily.bold,
                    },
                  ]}
                >
                  {tx.type === 'income' ? '+' : '-'}
                  {formatCurrency(tx.amount, tx.currencyCode)}
                </Text>
              </View>
            ))}

            {/* Recent Purchases List */}
            <View style={[styles.sectionTitleRow, { marginTop: 16 }]}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                {t('finance.purchases.title', 'Recent Purchases')}
              </Text>
              <TouchableOpacity onPress={() => setActiveTab('purchases')}>
                <Text style={[styles.viewAllText, { color: colors.primary }]}>View All ({purchases.length})</Text>
              </TouchableOpacity>
            </View>

            {purchases.slice(0, 3).map((p) => {
              const validPaid = payments
                .filter((pay) => pay.purchaseId === p.id && pay.status === 'valid' && pay.direction === 'outgoing')
                .reduce((sum, pay) => sum + pay.amount, 0);
              const creditAdj = p.creditAdjustmentAmount ?? p.refundAmount ?? 0;
              const adjustedPayable = Math.max(0, p.finalPayableAmount - creditAdj);
              const outstanding = Math.max(0, adjustedPayable - validPaid);

              return (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => {
                    setViewingPurchase(p);
                    setIsPurchaseDetailsVisible(true);
                  }}
                  activeOpacity={0.7}
                  style={[
                    styles.overviewTxItem,
                    { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <View style={[styles.txIconWrap, { backgroundColor: colors.primary + '18' }]}>
                    <ShoppingBag size={18} color={colors.primary} />
                  </View>
                  <View style={styles.txTextWrap}>
                    <Text style={[styles.txTitle, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                      {p.title}
                    </Text>
                    <Text style={[styles.txDate, { color: colors.textSecondary }]}>
                      Status: {p.status.toUpperCase()} · Pending: {formatCurrency(outstanding, p.currencyCode)}
                    </Text>
                  </View>
                  <Text style={[styles.txAmount, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
                    {formatCurrency(p.finalPayableAmount, p.currencyCode)}
                  </Text>
                </TouchableOpacity>
              );
            })}

            {/* UPCOMING REMINDERS & DUE DATES */}
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeading, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
                {t('finance.reminders.title', 'Due Dates & Reminders')}
              </Text>
              <TouchableOpacity onPress={() => setActiveTab('reminders')}>
                <Text style={[styles.viewAllText, { color: colors.primary }]}>View All ({reminders.length})</Text>
              </TouchableOpacity>
            </View>

            {reminders.filter((r) => !r.isCompleted && r.status !== 'cancelled').length === 0 ? (
              <View
                style={[
                  styles.overviewTxItem,
                  {
                    backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                    borderColor: colors.borderSubtle,
                    justifyContent: 'center',
                    paddingVertical: 14,
                  },
                ]}
              >
                <Text style={[styles.emptyItemsText, { color: colors.textSecondary }]}>
                  {t('finance.reminders.noReminders', 'No active reminders.')}
                </Text>
              </View>
            ) : (
              sortReminders(reminders.filter((r) => !r.isCompleted && r.status !== 'cancelled'))
                .slice(0, 3)
                .map((r) => {
                  const linkedPerson = r.personId
                    ? people.find((p) => p.id === r.personId)
                    : null;
                  const linkedPurchase = r.purchaseId
                    ? purchases.find((pur) => pur.id === r.purchaseId)
                    : null;

                  return (
                    <ReminderCard
                      key={r.id}
                      reminder={r}
                      linkedPerson={linkedPerson}
                      linkedPurchase={linkedPurchase}
                      referenceTime={referenceTime}
                      onPress={(rem) => {
                        setViewingReminder(rem);
                        setIsReminderDetailsVisible(true);
                      }}
                      onComplete={async (rem) => {
                        await completeReminder(rem.id);
                      }}
                    />
                  );
                })
            )}
          </View>
        )}

        {/* TRANSACTIONS TAB */}
        {activeTab === 'transactions' && (
          <View style={styles.tabContentContainer}>
            <View style={styles.tabHeaderRow}>
              <Text style={[styles.sectionHeading, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
                {t('finance.transactions.title', 'Transactions')} ({transactions.length})
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setQuickActionMode('expense');
                  setSelectedPurchaseForPayment(null);
                  setIsQuickActionVisible(true);
                }}
                style={[styles.addItemHeaderBtn, { backgroundColor: colors.primary }]}
              >
                <Plus size={14} color="#FFF" />
                <Text style={styles.addItemHeaderBtnText}>Add Entry</Text>
              </TouchableOpacity>
            </View>

            {transactions.length === 0 ? (
              <View style={styles.emptyItemsBox}>
                <Text style={[styles.emptyItemsText, { color: colors.textSecondary }]}>
                  {t('finance.transactions.noTransactions', 'No transactions recorded yet.')}
                </Text>
              </View>
            ) : (
              transactions.map((tx) => (
                <TouchableOpacity
                  key={tx.id}
                  activeOpacity={0.7}
                  onPress={() => {
                    setViewingTransaction(tx);
                    setTransactionDetailsMode('view');
                    setIsTransactionDetailsVisible(true);
                  }}
                  style={[
                    styles.txCard,
                    { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
                    tx.isVoid && { opacity: 0.5 },
                  ]}
                >
                  <View style={styles.txCardTopRow}>
                    <View style={styles.txLeftGroup}>
                      <View
                        style={[
                          styles.txIconBubble,
                          { backgroundColor: tx.type === 'income' ? '#10B98118' : '#EF444418' },
                        ]}
                      >
                        {tx.type === 'income' ? (
                          <TrendingUp size={16} color="#10B981" />
                        ) : (
                          <TrendingDown size={16} color="#EF4444" />
                        )}
                      </View>
                      <View>
                        <Text style={[styles.txCardTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                          {tx.title}
                        </Text>
                        <View style={styles.txMetaLine}>
                          <Text style={[styles.txCardMeta, { color: colors.textSecondary }]}>
                            {formatDate(tx.transactionDate)} · {tx.paymentMethod.toUpperCase()}
                          </Text>
                          {tx.receiptUri ? (
                            <TouchableOpacity
                              onPress={(e) => {
                                e.stopPropagation();
                                AttachmentService.viewOrShareAttachment(tx.receiptUri!, tx.title);
                              }}
                              style={styles.txReceiptBadge}
                            >
                              <Paperclip size={11} color={colors.primary} />
                              <Text style={[styles.txReceiptBadgeText, { color: colors.primary }]}>
                                Receipt
                              </Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    </View>

                    <View style={styles.txRightGroup}>
                      <Text
                        style={[
                          styles.txCardAmount,
                          {
                            color: tx.type === 'income' ? '#10B981' : '#EF4444',
                            fontFamily: typography.fontFamily.bold,
                          },
                        ]}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatCurrency(tx.amount, tx.currencyCode)}
                      </Text>
                      {!tx.isVoid && (
                        <TouchableOpacity
                          onPress={(e) => {
                            e.stopPropagation();
                            setViewingTransaction(tx);
                            setTransactionDetailsMode('edit');
                            setIsTransactionDetailsVisible(true);
                          }}
                          hitSlop={8}
                          style={styles.txEditBtn}
                          accessibilityLabel="Edit transaction"
                        >
                          <Edit3 size={14} color={colors.primary} />
                        </TouchableOpacity>
                      )}
                      {!tx.isVoid && (
                        <TouchableOpacity
                          onPress={(e) => {
                            e.stopPropagation();
                            Alert.alert('Void Transaction', `Are you sure you want to void "${tx.title}"?`, [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Void',
                                style: 'destructive',
                                onPress: async () => {
                                  await voidTransaction(tx.id);
                                },
                              },
                            ]);
                          }}
                          hitSlop={8}
                          style={styles.voidBtn}
                        >
                          <Ban size={14} color={colors.textSecondary} />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>

                  {tx.notes ? (
                    <Text style={[styles.txNotes, { color: colors.textSecondary }]}>
                      {`"${tx.notes}"`}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {/* PURCHASES TAB */}
        {activeTab === 'purchases' && (
          <View style={styles.tabContentContainer}>
            <View style={styles.tabHeaderRow}>
              <Text style={[styles.sectionHeading, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
                {t('finance.purchases.title', 'Purchases')} ({purchases.length})
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setQuickActionMode('purchase');
                  setSelectedPurchaseForPayment(null);
                  setIsQuickActionVisible(true);
                }}
                style={[styles.addItemHeaderBtn, { backgroundColor: colors.primary }]}
              >
                <Plus size={14} color="#FFF" />
                <Text style={styles.addItemHeaderBtnText}>{t('finance.purchases.newPurchase', 'New Purchase')}</Text>
              </TouchableOpacity>
            </View>

            {purchases.length === 0 ? (
              <View style={styles.emptyItemsBox}>
                <Text style={[styles.emptyItemsText, { color: colors.textSecondary }]}>
                  {t('finance.purchases.noPurchases', 'No purchases recorded yet.')}
                </Text>
              </View>
            ) : (
              purchases.map((p) => {
                const validPaid = payments
                  .filter((pay) => pay.purchaseId === p.id && pay.status === 'valid' && pay.direction === 'outgoing')
                  .reduce((sum, pay) => sum + pay.amount, 0);
                const incomingRefunds = payments
                  .filter((pay) => pay.purchaseId === p.id && pay.status === 'valid' && pay.direction === 'incoming')
                  .reduce((sum, pay) => sum + pay.amount, 0);
                const creditAdj = p.creditAdjustmentAmount ?? p.refundAmount ?? 0;
                const adjustedPayable = Math.max(0, p.finalPayableAmount - creditAdj);
                const outstanding = Math.max(0, adjustedPayable - validPaid);

                const statusColor =
                  p.status === 'paid' ? '#10B981' :
                  p.status === 'partially_paid' ? '#3B82F6' :
                  p.status === 'overpaid' ? '#8B5CF6' :
                  p.status === 'refunded' ? '#EC4899' :
                  p.status === 'overdue' ? '#EF4444' : '#F59E0B';

                return (
                  <View
                    key={p.id}
                    style={[
                      styles.purchaseCard,
                      { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
                      shadows.sm,
                    ]}
                  >
                    <TouchableOpacity
                      onPress={() => {
                        setViewingPurchase(p);
                        setIsPurchaseDetailsVisible(true);
                      }}
                      activeOpacity={0.8}
                    >
                      <View style={styles.purchaseTopRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.purchaseTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                            {p.title}
                          </Text>
                          <Text style={[styles.purchaseDate, { color: colors.textSecondary }]}>
                            {formatDate(p.purchaseDate)}
                          </Text>
                        </View>
                        <View style={[styles.statusBadge, { backgroundColor: statusColor + '20' }]}>
                          <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                            {p.status.toUpperCase()}
                          </Text>
                        </View>
                      </View>

                      {/* Financial Breakdown */}
                      <View style={styles.purchaseAmountsRow}>
                        <View>
                          <Text style={[styles.amtLabel, { color: colors.textSecondary }]}>Total</Text>
                          <Text style={[styles.amtVal, { color: colors.text }]}>
                            {formatCurrency(p.finalPayableAmount, p.currencyCode)}
                          </Text>
                        </View>

                        <View>
                          <Text style={[styles.amtLabel, { color: colors.textSecondary }]}>Paid</Text>
                          <Text style={[styles.amtVal, { color: '#10B981' }]}>
                            {formatCurrency(validPaid, p.currencyCode)}
                          </Text>
                        </View>

                        <View>
                          <Text style={[styles.amtLabel, { color: colors.textSecondary }]}>Outstanding</Text>
                          <Text
                            style={[
                              styles.amtVal,
                              { color: outstanding > 0 ? '#EF4444' : '#10B981' },
                            ]}
                          >
                            {formatCurrency(outstanding, p.currencyCode)}
                          </Text>
                        </View>

                        {incomingRefunds > 0 && (
                          <View>
                            <Text style={[styles.amtLabel, { color: colors.textSecondary }]}>Cash Refund</Text>
                            <Text style={[styles.amtVal, { color: '#3B82F6' }]}>
                              {formatCurrency(incomingRefunds, p.currencyCode)}
                            </Text>
                          </View>
                        )}

                        {creditAdj > 0 && (
                          <View>
                            <Text style={[styles.amtLabel, { color: colors.textSecondary }]}>Credit Adj</Text>
                            <Text style={[styles.amtVal, { color: '#EC4899' }]}>
                              {formatCurrency(creditAdj, p.currencyCode)}
                            </Text>
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>

                    {/* Action buttons */}
                    <View style={styles.purchaseActionRow}>
                      <TouchableOpacity
                        onPress={() => {
                          setViewingPurchase(p);
                          setIsPurchaseDetailsVisible(true);
                        }}
                        style={[styles.viewDetailsBtn, { borderColor: colors.borderSubtle }]}
                      >
                        <Eye size={13} color={colors.textSecondary} />
                        <Text style={[styles.viewDetailsBtnText, { color: colors.text }]}>
                          {t('finance.purchases.viewDetails', 'Details & History')}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => {
                          setSelectedPurchaseForPayment(p);
                          setQuickActionMode('payment');
                          setIsQuickActionVisible(true);
                        }}
                        style={[styles.recordPayBtn, { backgroundColor: colors.primary }]}
                      >
                        <CreditCard size={14} color="#FFF" />
                        <Text style={styles.recordPayBtnText}>{t('finance.purchases.addPayment', 'Add Payment')}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* PEOPLE & LEDGER TAB */}
        {activeTab === 'people' && (
          <View style={styles.tabContentContainer}>
            {/* Header: Overview Banner & Add Button */}
            <View
              style={[
                styles.peopleBanner,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                  borderColor: colors.borderSubtle,
                },
                shadows.sm,
              ]}
            >
              <View style={styles.peopleBannerStats}>
                <View style={styles.peopleBannerCol}>
                  <Text style={[styles.peopleBannerLabel, { color: colors.textSecondary }]}>
                    {t('finance.kpis.receivables', 'To Receive')}
                  </Text>
                  <Text style={[styles.peopleBannerVal, { color: '#00D09C', fontFamily: typography.fontFamily.bold }]}>
                    {formatCurrency(peopleTotals.totalReceivables, 'INR')}
                  </Text>
                </View>
                <View style={[styles.peopleBannerDivider, { backgroundColor: colors.borderSubtle }]} />
                <View style={styles.peopleBannerCol}>
                  <Text style={[styles.peopleBannerLabel, { color: colors.textSecondary }]}>
                    {t('finance.kpis.payables', 'To Pay')}
                  </Text>
                  <Text style={[styles.peopleBannerVal, { color: '#FF6B6B', fontFamily: typography.fontFamily.bold }]}>
                    {formatCurrency(peopleTotals.totalPayables, 'INR')}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                onPress={() => {
                  setPersonToEdit(null);
                  setIsAddEditPersonVisible(true);
                }}
                style={[styles.addPersonBannerBtn, { backgroundColor: colors.primary }]}
              >
                <UserPlus size={16} color="#FFFFFF" />
                <Text style={[styles.addPersonBannerBtnText, { fontFamily: typography.fontFamily.semiBold }]}>
                  {t('finance.people.addPerson', '+ Add Person')}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Search Bar & Role Filter Pills */}
            <View style={styles.peopleSearchWrap}>
              <View
                style={[
                  styles.peopleSearchBar,
                  {
                    backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                    borderColor: colors.borderSubtle,
                  },
                ]}
              >
                <Search size={16} color={colors.textSecondary} />
                <TextInput
                  style={[styles.peopleSearchInput, { color: colors.text }]}
                  placeholder={t('finance.people.searchPlaceholder', 'Search by name or phone...')}
                  placeholderTextColor={colors.textDisabled}
                  value={peopleSearchQuery}
                  onChangeText={setPeopleSearchQuery}
                />
                {peopleSearchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setPeopleSearchQuery('')} hitSlop={6}>
                    <X size={16} color={colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Horizontal Role Filter Scroll */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.roleFilterScroll}>
                <View style={styles.roleFilterRow}>
                  {[
                    { id: 'all', label: t('common.all', 'All') },
                    { id: 'friend', label: t('finance.people.roles.friend', 'Friends') },
                    { id: 'family', label: t('finance.people.roles.family', 'Family') },
                    { id: 'customer', label: t('finance.people.roles.customer', 'Customers') },
                    { id: 'vendor', label: t('finance.people.roles.vendor', 'Vendors') },
                    { id: 'supplier', label: t('finance.people.roles.supplier', 'Suppliers') },
                    { id: 'business_contact', label: t('finance.people.roles.business_contact', 'Business') },
                  ].map((tab) => {
                    const isSelected = selectedPersonRole === tab.id;
                    return (
                      <TouchableOpacity
                        key={tab.id}
                        onPress={() => setSelectedPersonRole(tab.id)}
                        style={[
                          styles.roleFilterPill,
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
                            styles.roleFilterPillText,
                            {
                              color: isSelected ? '#FFFFFF' : colors.textSecondary,
                              fontFamily: isSelected
                                ? typography.fontFamily.semiBold
                                : typography.fontFamily.regular,
                            },
                          ]}
                        >
                          {tab.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            </View>

            {/* People List */}
            {filteredPeople.length === 0 ? (
              <View style={styles.emptyItemsBox}>
                <Users size={36} color={colors.textSecondary} style={{ marginBottom: 8 }} />
                <Text style={[styles.emptyItemsText, { color: colors.textSecondary }]}>
                  {t('finance.people.noPeople', 'No contacts added yet.')}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setPersonToEdit(null);
                    setIsAddEditPersonVisible(true);
                  }}
                  style={[styles.addPersonBannerBtn, { backgroundColor: colors.primary, marginTop: 12 }]}
                >
                  <UserPlus size={16} color="#FFFFFF" />
                  <Text style={[styles.addPersonBannerBtnText, { fontFamily: typography.fontFamily.semiBold }]}>
                    {t('finance.people.addPerson', '+ Add First Contact')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.peopleListWrap}>
                {filteredPeople.map((person) => {
                  const summary = peopleSummaries[person.id];
                  const netBalance = summary ? summary.netBalance : 0;
                  const isReceivable = netBalance > 0;
                  const isPayable = netBalance < 0;

                  const statusColor = isReceivable
                    ? '#00D09C'
                    : isPayable
                    ? '#FF6B6B'
                    : colors.textSecondary;

                  return (
                    <TouchableOpacity
                      key={person.id}
                      activeOpacity={0.8}
                      onPress={() => {
                        setViewingPersonForLedger(person);
                        setIsPersonLedgerVisible(true);
                      }}
                      style={[
                        styles.personItemCard,
                        {
                          backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                          borderColor: colors.borderSubtle,
                        },
                        shadows.sm,
                      ]}
                    >
                      <View style={styles.personCardTopRow}>
                        <View style={styles.personMainInfo}>
                          <View style={styles.personNameRow}>
                            <Text
                              style={[
                                styles.personItemName,
                                { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                              ]}
                              numberOfLines={1}
                            >
                              {person.name}
                            </Text>
                            <View
                              style={[
                                styles.personRoleTag,
                                {
                                  backgroundColor: isDarkMode ? '#1E3A5F' : '#EBF4FF',
                                  borderColor: colors.primary,
                                },
                              ]}
                            >
                              <Text style={[styles.personRoleTagText, { color: colors.primary }]}>
                                {person.role.replace(/_/g, ' ')}
                              </Text>
                            </View>
                            {!person.isActive && (
                              <View style={[styles.inactiveTag, { backgroundColor: '#FF6B6B20' }]}>
                                <Text style={{ color: '#FF6B6B', fontSize: 9, fontWeight: '700' }}>ARCHIVED</Text>
                              </View>
                            )}
                          </View>

                          {person.phone && (
                            <Text style={[styles.personPhoneText, { color: colors.textSecondary }]}>
                              {person.phone}
                            </Text>
                          )}
                        </View>

                        {/* Balance Chip */}
                        <View
                          style={[
                            styles.balanceChip,
                            {
                              backgroundColor: isReceivable
                                ? '#00D09C15'
                                : isPayable
                                ? '#FF6B6B15'
                                : isDarkMode
                                ? '#0A2031'
                                : colors.surfaceElevated,
                              borderColor: statusColor,
                            },
                          ]}
                        >
                          <Text style={[styles.balanceChipLabel, { color: statusColor }]}>
                            {isReceivable
                              ? t('finance.people.owesYou', 'Owes you')
                              : isPayable
                              ? t('finance.people.youOwe', 'You owe')
                              : t('finance.people.settled', 'Settled')}
                          </Text>
                          <Text
                            style={[
                              styles.balanceChipAmount,
                              { color: statusColor, fontFamily: typography.fontFamily.bold },
                            ]}
                          >
                            {formatCurrency(Math.abs(netBalance), person.currencyPreference || 'INR')}
                          </Text>
                        </View>
                      </View>

                      {/* Card Action Buttons */}
                      <View style={[styles.personCardActions, { borderTopColor: colors.borderSubtle }]}>
                        <TouchableOpacity
                          onPress={() => {
                            setGiveReceiveDefaultPersonId(person.id);
                            setGiveReceiveDefaultMode('give');
                            setIsGiveReceiveMoneyVisible(true);
                          }}
                          style={[styles.personActionBtn, { backgroundColor: '#00D09C15', borderColor: '#00D09C' }]}
                        >
                          <ArrowUpRight size={13} color="#00D09C" />
                          <Text style={[styles.personActionBtnText, { color: '#00D09C' }]}>
                            {t('finance.people.giveMoney', 'Give')}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => {
                            setGiveReceiveDefaultPersonId(person.id);
                            setGiveReceiveDefaultMode('receive');
                            setIsGiveReceiveMoneyVisible(true);
                          }}
                          style={[styles.personActionBtn, { backgroundColor: '#2563EB15', borderColor: '#2563EB' }]}
                        >
                          <ArrowDownLeft size={13} color="#2563EB" />
                          <Text style={[styles.personActionBtnText, { color: '#2563EB' }]}>
                            {t('finance.people.receiveMoney', 'Receive')}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => {
                            setViewingPersonForLedger(person);
                            setIsPersonLedgerVisible(true);
                          }}
                          style={[styles.personActionBtn, { backgroundColor: isDarkMode ? '#1E3A5F' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                        >
                          <Eye size={13} color={colors.text} />
                          <Text style={[styles.personActionBtnText, { color: colors.text }]}>
                            {t('finance.people.viewLedger', 'Ledger')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* REMINDERS TAB */}
        {activeTab === 'reminders' && (
          <View style={styles.tabContentContainer}>
            {/* Header: Overview Banner & Add Button */}
            <View
              style={[
                styles.peopleBanner,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                  borderColor: colors.borderSubtle,
                },
                shadows.sm,
              ]}
            >
              <View style={styles.peopleBannerStats}>
                <View style={styles.peopleBannerCol}>
                  <Text style={[styles.peopleBannerLabel, { color: colors.textSecondary }]}>
                    {t('finance.reminders.overdue', 'Overdue')}
                  </Text>
                  <Text style={[styles.peopleBannerVal, { color: '#EF4444', fontFamily: typography.fontFamily.bold }]}>
                    {overdueCount}
                  </Text>
                </View>
                <View style={[styles.peopleBannerDivider, { backgroundColor: colors.borderSubtle }]} />
                <View style={styles.peopleBannerCol}>
                  <Text style={[styles.peopleBannerLabel, { color: colors.textSecondary }]}>
                    {t('finance.reminders.upcoming', 'Upcoming')}
                  </Text>
                  <Text style={[styles.peopleBannerVal, { color: colors.primary, fontFamily: typography.fontFamily.bold }]}>
                    {upcomingCount}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                onPress={() => {
                  setReminderToEdit(null);
                  setIsAddEditReminderVisible(true);
                }}
                style={[styles.addPersonBannerBtn, { backgroundColor: colors.primary }]}
              >
                <Plus size={16} color="#FFFFFF" />
                <Text style={[styles.addPersonBannerBtnText, { fontFamily: typography.fontFamily.semiBold }]}>
                  {t('finance.reminders.addReminder', '+ Add Reminder')}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Filter Pills */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.roleFilterScroll}>
              <View style={styles.roleFilterRow}>
                {[
                  { id: 'all', label: `${t('common.all', 'All')} (${reminders.length})` },
                  { id: 'upcoming', label: `${t('finance.reminders.upcoming', 'Upcoming')} (${upcomingCount})` },
                  { id: 'overdue', label: `${t('finance.reminders.overdue', 'Overdue')} (${overdueCount})` },
                  { id: 'snoozed', label: `${t('finance.reminders.snoozed', 'Snoozed')} (${snoozedCount})` },
                  { id: 'completed', label: `${t('finance.reminders.completed', 'Completed')} (${completedCount})` },
                ].map((tab) => {
                  const isSelected = reminderFilter === tab.id;
                  return (
                    <TouchableOpacity
                      key={tab.id}
                      onPress={() => setReminderFilter(tab.id as any)}
                      style={[
                        styles.roleFilterPill,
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
                          styles.roleFilterPillText,
                          {
                            color: isSelected ? '#FFFFFF' : colors.textSecondary,
                            fontFamily: isSelected
                              ? typography.fontFamily.semiBold
                              : typography.fontFamily.regular,
                          },
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {/* Reminders List */}
            {filteredReminders.length === 0 ? (
              <View style={styles.emptyItemsBox}>
                <Bell size={36} color={colors.textSecondary} style={{ marginBottom: 8 }} />
                <Text style={[styles.emptyItemsText, { color: colors.textSecondary }]}>
                  {t('finance.reminders.noReminders', 'No reminders found.')}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setReminderToEdit(null);
                    setIsAddEditReminderVisible(true);
                  }}
                  style={[styles.addPersonBannerBtn, { backgroundColor: colors.primary, marginTop: 12 }]}
                >
                  <Plus size={16} color="#FFFFFF" />
                  <Text style={[styles.addPersonBannerBtnText, { fontFamily: typography.fontFamily.semiBold }]}>
                    {t('finance.reminders.addReminder', '+ Add Reminder')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              filteredReminders.map((rem) => {
                const linkedPerson = rem.personId
                  ? people.find((p) => p.id === rem.personId)
                  : null;
                const linkedPurchase = rem.purchaseId
                  ? purchases.find((pur) => pur.id === rem.purchaseId)
                  : null;

                return (
                  <ReminderCard
                    key={rem.id}
                    reminder={rem}
                    linkedPerson={linkedPerson}
                    linkedPurchase={linkedPurchase}
                    referenceTime={referenceTime}
                    onPress={(r) => {
                      setViewingReminder(r);
                      setIsReminderDetailsVisible(true);
                    }}
                    onComplete={async (r) => {
                      await completeReminder(r.id);
                    }}
                  />
                );
              })
            )}
          </View>
        )}

        {/* REPORTS TAB */}
        {activeTab === 'reports' && (
          <View style={styles.tabContentContainer}>
            <ReportsView projectId={targetProjectId} />
          </View>
        )}

        {/* CALCULATIONS TAB */}
        {activeTab === 'calculations' && (
          <View style={styles.tabContentContainer}>
        {/* Project Notes Card */}
        <View
          style={[
            styles.notesCard,
            {
              backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
              borderColor: colors.borderSubtle,
            },
            shadows.sm,
          ]}
        >
          <View style={styles.notesHeader}>
            <View style={styles.notesTitleRow}>
              <FileText size={16} color={colors.primary} />
              <Text style={[styles.notesHeading, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                {t('workspace.projectNotes', 'Project Notes & Goals')}
              </Text>
            </View>
            <TouchableOpacity onPress={handleToggleEditNotes} hitSlop={8}>
              <Text
                style={[styles.editNotesBtnText, { color: colors.primary, fontFamily: typography.fontFamily.medium }]}
              >
                {isEditingNotes ? t('common.done', 'Done') : t('common.edit', 'Edit')}
              </Text>
            </TouchableOpacity>
          </View>

          {isEditingNotes ? (
            <View style={styles.notesEditorWrap}>
              <TextInput
                style={[
                  styles.notesInput,
                  {
                    backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                    color: colors.text,
                    borderColor: colors.borderSubtle,
                    fontFamily: typography.fontFamily.regular,
                  },
                ]}
                value={projectNotes}
                onChangeText={setProjectNotes}
                placeholder="Write goals, contractor estimates, or target dates..."
                placeholderTextColor={colors.textDisabled}
                multiline
                numberOfLines={3}
              />
              <TouchableOpacity
                onPress={handleSaveProjectNotes}
                style={[styles.saveNotesBtn, { backgroundColor: colors.primary }]}
              >
                <Check size={14} color={colors.white} />
                <Text
                  style={[
                    styles.saveNotesBtnText,
                    { color: colors.white, fontFamily: typography.fontFamily.semiBold },
                  ]}
                >
                  {t('common.save', 'Save Notes')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <Text
              style={[
                styles.notesBody,
                {
                  color: displayProject.description ? colors.text : colors.textDisabled,
                  fontFamily: typography.fontFamily.regular,
                },
              ]}
            >
              {displayProject.description ||
                t('workspace.noNotesPlaceholder', 'Tap edit to add notes, budget limits, or reminders...')}
            </Text>
          )}
        </View>

        {/* Calculation Items Section Header */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionHeading, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
            {t('workspace.calculationsList', 'Calculations & Quotes')}
          </Text>
          <TouchableOpacity
            onPress={() => setIsAddModalVisible(true)}
            style={[styles.addItemHeaderBtn, { backgroundColor: colors.primary }]}
          >
            <Plus size={14} color={colors.white} />
            <Text
              style={[
                styles.addItemHeaderBtnText,
                { color: colors.white, fontFamily: typography.fontFamily.semiBold },
              ]}
            >
              {t('workspace.addItem', 'Add')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Items List */}
        {currentItems.length === 0 ? (
          <View style={styles.emptyItemsBox}>
            <Text
              style={[styles.emptyItemsText, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}
            >
              {t('workspace.noItemsYet', 'No calculations in this project yet.')}
            </Text>
            <TouchableOpacity
              onPress={() => setIsAddModalVisible(true)}
              style={[styles.addFirstItemBtn, { backgroundColor: colors.primary + '18', borderColor: colors.primary }]}
            >
              <Plus size={16} color={colors.primary} />
              <Text
                style={[styles.addFirstItemText, { color: colors.primary, fontFamily: typography.fontFamily.semiBold }]}
              >
                {t('workspace.addFirstCalculation', 'Add Calculation')}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.itemsList}>
            {currentItems.map((item, index) => {
              const entry = item.calculatorId ? getCalculator(item.calculatorId) : null;
              const primaryResult =
                item.results?.items.find((r) => r.isPrimary) || item.results?.items[0];

              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.88}
                  onPress={() => setViewingItem(item)}
                  style={[
                    styles.itemCard,
                    {
                      backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                      borderColor: colors.borderSubtle,
                    },
                    shadows.sm,
                  ]}
                >
                  {/* Item Header */}
                  <View style={styles.itemCardHeader}>
                    <View style={styles.itemTitleRow}>
                      {entry && <CategoryIcon category={entry.definition.category} size={18} />}
                      <Text
                        style={[
                          styles.itemCardTitle,
                          { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                        ]}
                      >
                        {item.title}
                      </Text>
                    </View>

                    {/* Move Up/Down Controls & Action Buttons */}
                    <View style={styles.itemHeaderActions}>
                      {index > 0 && (
                        <TouchableOpacity onPress={() => handleMoveItem(index, 'up')} hitSlop={6}>
                          <ChevronUp size={16} color={colors.textSecondary} />
                        </TouchableOpacity>
                      )}
                      {index < currentItems.length - 1 && (
                        <TouchableOpacity onPress={() => handleMoveItem(index, 'down')} hitSlop={6}>
                          <ChevronDown size={16} color={colors.textSecondary} />
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity onPress={() => setViewingItem(item)} hitSlop={6}>
                        <Eye size={16} color={colors.textSecondary} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDuplicateItem(item)} hitSlop={6}>
                        <Copy size={16} color={colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleOpenHistory(item)} hitSlop={6}>
                        <HistoryIcon size={16} color={colors.textSecondary} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleStartEditItem(item)} hitSlop={6}>
                        <Edit3 size={16} color={colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDeleteItem(item)} hitSlop={6}>
                        <Trash2 size={16} color={colors.error} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Primary Output Display */}
                  {primaryResult && (
                    <View style={[styles.primaryOutputBox, { backgroundColor: colors.primary + '12' }]}>
                      <Text
                        style={[
                          styles.primaryOutputLabel,
                          { color: colors.primary, fontFamily: typography.fontFamily.medium },
                        ]}
                      >
                        {t(primaryResult.labelKey)}:
                      </Text>
                      <Text
                        style={[
                          styles.primaryOutputValue,
                          { color: colors.primary, fontFamily: typography.fontFamily.bold },
                        ]}
                      >
                        {primaryResult.type === 'currency'
                          ? `₹${Number(primaryResult.value).toLocaleString('en-IN')}`
                          : String(primaryResult.value)}
                      </Text>
                    </View>
                  )}

                  {/* Inputs Summary Chips */}
                  {item.inputs && Object.keys(item.inputs).length > 0 && (
                    <View style={styles.inputsChipsRow}>
                      {Object.entries(item.inputs).slice(0, 4).map(([k, v]) => (
                        <View
                          key={k}
                          style={[
                            styles.inputChip,
                            {
                              backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                              borderColor: colors.borderSubtle,
                            },
                          ]}
                        >
                          <Text style={[styles.inputChipText, { color: colors.textSecondary }]}>
                            {k}: <Text style={{ color: colors.text, fontWeight: '600' }}>{String(v)}</Text>
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Item Notes */}
                  {item.notes && item.notes.length > 0 && (
                    <View style={styles.itemNotesWrap}>
                      <Text
                        style={[
                          styles.itemNotesText,
                          { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                        ]}
                      >
                        {`"${item.notes}"`}
                      </Text>
                    </View>
                  )}

                  {/* Card Footer: View Details & Full Calculator */}
                  <View style={styles.cardFooterRow}>
                    <TouchableOpacity
                      onPress={() => setViewingItem(item)}
                      style={styles.cardFooterLink}
                    >
                      <Eye size={12} color={colors.textSecondary} />
                      <Text
                        style={[
                          styles.cardFooterLinkText,
                          { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                        ]}
                      >
                        {t('workspace.viewDetails', 'View Full Details')}
                      </Text>
                    </TouchableOpacity>

                    {item.calculatorId && (
                      <TouchableOpacity
                        onPress={() => router.push(`/calculator/${item.calculatorId}` as any)}
                        style={styles.cardFooterLink}
                      >
                        <Text
                          style={[
                            styles.cardFooterLinkText,
                            { color: colors.primary, fontFamily: typography.fontFamily.medium },
                          ]}
                        >
                          {t('aiCalculator.openFullCalculator', 'Open Calculator')}
                        </Text>
                        <ExternalLink size={12} color={colors.primary} />
                      </TouchableOpacity>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
          </View>
        )}
      </ScrollView>

      {/* View Item Details Modal */}
      {viewingItem && (
        <Modal
          visible={!!viewingItem}
          transparent
          animationType="fade"
          onRequestClose={() => setViewingItem(null)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalCard,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                  borderColor: colors.borderSubtle,
                  maxHeight: '85%',
                },
                shadows.md,
              ]}
            >
              <View style={styles.modalHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  {viewingItem.calculatorId && (
                    <CategoryIcon
                      category={getCalculator(viewingItem.calculatorId)?.definition.category || 'finance'}
                      size={20}
                    />
                  )}
                  <Text
                    style={[
                      styles.modalTitle,
                      { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                    ]}
                    numberOfLines={1}
                  >
                    {viewingItem.title}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setViewingItem(null)} hitSlop={8}>
                  <X size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
                {/* Meta details */}
                <View style={styles.detailsMetaRow}>
                  <Text style={[styles.detailsMetaText, { color: colors.textSecondary }]}>
                    Saved: {formatDate(viewingItem.createdAt)}
                  </Text>
                  {viewingItem.updatedAt > viewingItem.createdAt && (
                    <Text style={[styles.detailsMetaText, { color: colors.textSecondary }]}>
                      Updated: {formatDate(viewingItem.updatedAt)}
                    </Text>
                  )}
                </View>

                {/* Primary Result Banner */}
                {viewingItem.results?.items && (
                  <View style={[styles.primaryOutputBox, { backgroundColor: colors.primary + '18', marginBottom: 14 }]}>
                    <Text
                      style={[
                        styles.primaryOutputLabel,
                        { color: colors.primary, fontFamily: typography.fontFamily.medium },
                      ]}
                    >
                      {t(viewingItem.results.items[0]?.labelKey || 'Result')}:
                    </Text>
                    <Text
                      style={[
                        styles.primaryOutputValue,
                        { color: colors.primary, fontFamily: typography.fontFamily.bold, fontSize: 22 },
                      ]}
                    >
                      {viewingItem.results.items[0]?.type === 'currency'
                        ? `₹${Number(viewingItem.results.items[0]?.value).toLocaleString('en-IN')}`
                        : String(viewingItem.results.items[0]?.value)}
                    </Text>
                  </View>
                )}

                {/* Secondary breakdown items */}
                {viewingItem.results?.items && viewingItem.results.items.length > 1 && (
                  <View style={styles.detailsSection}>
                    <Text
                      style={[
                        styles.modalLabel,
                        { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                      ]}
                    >
                      {t('workspace.resultBreakdown', 'Result Breakdown')}
                    </Text>
                    {viewingItem.results.items.slice(1).map((item) => (
                      <View
                        key={item.id}
                        style={[
                          styles.detailsBreakdownRow,
                          { borderBottomColor: colors.borderSubtle, borderBottomWidth: StyleSheet.hairlineWidth },
                        ]}
                      >
                        <Text style={[styles.detailsBreakdownLabel, { color: colors.textSecondary }]}>
                          {t(item.labelKey)}
                        </Text>
                        <Text
                          style={[
                            styles.detailsBreakdownValue,
                            { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                          ]}
                        >
                          {item.type === 'currency'
                            ? `₹${Number(item.value).toLocaleString('en-IN')}`
                            : item.type === 'percentage'
                            ? `${item.value}%`
                            : String(item.value)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Inputs Table */}
                {viewingItem.inputs && Object.keys(viewingItem.inputs).length > 0 && (
                  <View style={styles.detailsSection}>
                    <Text
                      style={[
                        styles.modalLabel,
                        { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                      ]}
                    >
                      {t('workspace.inputsUsed', 'Inputs Used')}
                    </Text>
                    {Object.entries(viewingItem.inputs).map(([k, v]) => (
                      <View
                        key={k}
                        style={[
                          styles.detailsBreakdownRow,
                          { borderBottomColor: colors.borderSubtle, borderBottomWidth: StyleSheet.hairlineWidth },
                        ]}
                      >
                        <Text style={[styles.detailsBreakdownLabel, { color: colors.textSecondary }]}>{k}</Text>
                        <Text
                          style={[
                            styles.detailsBreakdownValue,
                            { color: colors.text, fontFamily: typography.fontFamily.medium },
                          ]}
                        >
                          {String(v)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Notes */}
                {viewingItem.notes && viewingItem.notes.length > 0 && (
                  <View style={styles.detailsSection}>
                    <Text
                      style={[
                        styles.modalLabel,
                        { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                      ]}
                    >
                      {t('workspace.notes', 'Notes & Reminders')}
                    </Text>
                    <View
                      style={[
                        styles.detailsNotesBox,
                        { backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated, borderColor: colors.borderSubtle },
                      ]}
                    >
                      <Text style={{ color: colors.text, fontFamily: typography.fontFamily.regular }}>
                        {viewingItem.notes}
                      </Text>
                    </View>
                  </View>
                )}
              </ScrollView>

              {/* Action buttons */}
              <View style={styles.detailsActionsRow}>
                <TouchableOpacity
                  onPress={() => handleStartEditItem(viewingItem)}
                  style={[styles.detailsActionBtn, { backgroundColor: colors.primary }]}
                >
                  <Edit3 size={15} color={colors.white} />
                  <Text
                    style={[
                      styles.detailsActionBtnText,
                      { color: colors.white, fontFamily: typography.fontFamily.semiBold },
                    ]}
                  >
                    {t('common.edit', 'Edit & Recalculate')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    handleDuplicateItem(viewingItem);
                    setViewingItem(null);
                  }}
                  style={[
                    styles.detailsActionBtn,
                    {
                      backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                      borderColor: colors.borderSubtle,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Copy size={15} color={colors.text} />
                  <Text
                    style={[
                      styles.detailsActionBtnText,
                      { color: colors.text, fontFamily: typography.fontFamily.medium },
                    ]}
                  >
                    {t('common.duplicate', 'Duplicate')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Snapshot History Modal */}
      <Modal
        visible={isHistoryModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsHistoryModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
              shadows.sm,
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.notesTitleRow}>
                <HistoryIcon size={18} color={colors.primary} />
                <Text style={[styles.modalTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                  {t('workspace.calculationHistory', 'Calculation Audit History')}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsHistoryModalVisible(false)} hitSlop={8}>
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 380 }}>
              {historyList.length === 0 ? (
                <Text style={{ color: colors.textSecondary, textAlign: 'center', marginVertical: 20 }}>
                  No historical snapshots recorded yet.
                </Text>
              ) : (
                historyList.map((hist, idx) => {
                  const primaryHist = hist.results?.items.find((r) => r.isPrimary) || hist.results?.items[0];
                  return (
                    <View
                      key={hist.id}
                      style={[
                        styles.historyItemCard,
                        {
                          backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                    >
                      <View style={styles.historyCardTop}>
                        <Text
                          style={[
                            styles.historyVersionText,
                            { color: colors.primary, fontFamily: typography.fontFamily.semiBold },
                          ]}
                        >
                          Version #{historyList.length - idx}
                        </Text>
                        <Text style={[styles.historyDateText, { color: colors.textSecondary }]}>
                          {formatDate(hist.createdAt)}
                        </Text>
                      </View>

                      {primaryHist && (
                        <Text
                          style={[
                            styles.historyResultText,
                            { color: colors.text, fontFamily: typography.fontFamily.medium },
                          ]}
                        >
                          Output: {t(primaryHist.labelKey)} = {String(primaryHist.value)}
                        </Text>
                      )}

                      {hist.inputs && (
                        <Text style={[styles.historyInputsText, { color: colors.textSecondary }]}>
                          Inputs: {JSON.stringify(hist.inputs)}
                        </Text>
                      )}

                      <TouchableOpacity
                        onPress={() => handleRestoreSnapshot(hist.id)}
                        style={[styles.restoreBtn, { borderColor: colors.primary }]}
                      >
                        <RotateCcw size={12} color={colors.primary} />
                        <Text
                          style={[
                            styles.restoreBtnText,
                            { color: colors.primary, fontFamily: typography.fontFamily.medium },
                          ]}
                        >
                          Restore This Version
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Universal 45-Calculator Picker Modal */}
      <Modal
        visible={isAddModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsAddModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                borderColor: colors.borderSubtle,
                maxHeight: '90%',
              },
              shadows.md,
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                  {t('workspace.addItemPrompt', 'Add Calculation')}
                </Text>
                <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 1 }}>
                  {allCalculatorsList.length} calculators available
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsAddModalVisible(false)} hitSlop={8}>
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Quick Action: Use AI Smart Calculator */}
            <TouchableOpacity
              onPress={() => {
                setIsAddModalVisible(false);
                router.push(`/ai-calculator?targetProjectId=${displayProject.id}` as any);
              }}
              style={[
                styles.choiceCard,
                { backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated, borderColor: '#FF7A1A40' },
              ]}
            >
              <View style={[styles.choiceIconBox, { backgroundColor: '#FF7A1A20' }]}>
                <Sparkles size={18} color="#FF7A1A" />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.choiceTitle,
                    { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                  ]}
                >
                  {t('aiCalculator.bannerTitle', 'Use AI Smart Calculator')}
                </Text>
                <Text style={[styles.choiceDesc, { color: colors.textSecondary }]}>
                  {"Type natural text (e.g. 'EMI for 40 lakh @ 8.5% 15 yrs')"}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Calculator Search Input */}
            <View
              style={[
                styles.searchBar,
                {
                  backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              <Search size={15} color={colors.textSecondary} style={{ marginRight: 8 }} />
              <TextInput
                style={[styles.searchInput, { color: colors.text, fontFamily: typography.fontFamily.regular }]}
                value={calcSearchQuery}
                onChangeText={setCalcSearchQuery}
                placeholder={t('common.searchPlaceholder', 'Search calculators (EMI, GST, Fuel)...')}
                placeholderTextColor={colors.textDisabled}
              />
              {calcSearchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setCalcSearchQuery('')}>
                  <X size={15} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            {/* Category Filter Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryTabsScroll}
            >
              {CATEGORY_TABS.map((cat) => {
                const isSelected = calcSelectedCategory === cat.id;
                const count =
                  cat.id === 'all'
                    ? allCalculatorsList.length
                    : allCalculatorsList.filter((c) => c.definition.category === cat.id).length;

                return (
                  <TouchableOpacity
                    key={cat.id}
                    onPress={() => setCalcSelectedCategory(cat.id)}
                    style={[
                      styles.categoryTab,
                      {
                        backgroundColor: isSelected
                          ? colors.primary
                          : isDarkMode
                          ? '#0A2031'
                          : colors.surfaceElevated,
                        borderColor: isSelected ? colors.primary : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryTabText,
                        {
                          color: isSelected ? colors.white : colors.textSecondary,
                          fontFamily: isSelected ? typography.fontFamily.semiBold : typography.fontFamily.medium,
                        },
                      ]}
                    >
                      {t(cat.labelKey)} ({count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* 45-Calculator Filtered List */}
            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 340 }}>
              {filteredCalculators.length === 0 ? (
                <Text style={[styles.emptySearchText, { color: colors.textSecondary }]}>
                  {t('common.noResults', 'No calculators match your search.')}
                </Text>
              ) : (
                filteredCalculators.map((calc) => {
                  const catColor = getCategoryColor(calc.definition.category, colors);
                  return (
                    <TouchableOpacity
                      key={calc.definition.id}
                      onPress={() => handleSelectCalculator(calc.definition.id)}
                      style={[
                        styles.calcPickerItem,
                        {
                          backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                    >
                      <CategoryIcon category={calc.definition.category} size={18} />
                      <View style={{ flex: 1, marginHorizontal: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text
                            style={[
                              styles.calcPickerTitle,
                              { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                            ]}
                          >
                            {t(calc.definition.titleKey)}
                          </Text>
                          <View style={[styles.miniCatBadge, { backgroundColor: `${catColor}18` }]}>
                            <Text style={[styles.miniCatBadgeText, { color: catColor }]}>
                              {calc.definition.category}
                            </Text>
                          </View>
                        </View>
                        <Text
                          style={[styles.calcPickerDesc, { color: colors.textSecondary }]}
                          numberOfLines={1}
                        >
                          {t(calc.definition.descriptionKey)}
                        </Text>
                      </View>
                      <Plus size={16} color={colors.primary} />
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Export & Sharing Options Modal */}
      <Modal
        visible={isExportModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsExportModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: isDarkMode ? '#132A3E' : colors.surface, borderColor: colors.borderSubtle },
              shadows.sm,
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                {t('workspace.exportOptions', 'Export & Share Report')}
              </Text>
              <TouchableOpacity onPress={() => setIsExportModalVisible(false)} hitSlop={8}>
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Option 1: PDF Export */}
            <TouchableOpacity
              onPress={handleExportPdf}
              disabled={isExporting}
              style={[
                styles.choiceCard,
                { backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated, borderColor: colors.borderSubtle },
              ]}
            >
              <View style={[styles.choiceIconBox, { backgroundColor: '#3B82F620' }]}>
                <FileText size={20} color="#3B82F6" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.choiceTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                  {t('workspace.exportPdf', 'Export Formatted PDF')}
                </Text>
                <Text style={[styles.choiceDesc, { color: colors.textSecondary }]}>
                  {isExporting ? 'Generating PDF on device...' : 'Clean offline printable report with all calculations & notes.'}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Option 2: Text Summary */}
            <TouchableOpacity
              onPress={handleShareText}
              style={[
                styles.choiceCard,
                { backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated, borderColor: colors.borderSubtle },
              ]}
            >
              <View style={[styles.choiceIconBox, { backgroundColor: '#10B98120' }]}>
                <Copy size={20} color="#10B981" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.choiceTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                  {t('workspace.shareText', 'Share Text Summary')}
                </Text>
                <Text style={[styles.choiceDesc, { color: colors.textSecondary }]}>
                  Quick readable text summary for WhatsApp, Email, or Slack.
                </Text>
              </View>
            </TouchableOpacity>

            {/* Option 3: JSON Backup */}
            <TouchableOpacity
              onPress={handleExportJson}
              style={[
                styles.choiceCard,
                { backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated, borderColor: colors.borderSubtle },
              ]}
            >
              <View style={[styles.choiceIconBox, { backgroundColor: '#8B5CF620' }]}>
                <FileDown size={20} color="#8B5CF6" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.choiceTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                  {t('workspace.exportJson', 'Export JSON Backup')}
                </Text>
                <Text style={[styles.choiceDesc, { color: colors.textSecondary }]}>
                  Full machine-readable backup of inputs, outputs, and snapshots.
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <QuickActionModal
        visible={isQuickActionVisible}
        defaultMode={quickActionMode}
        projectId={targetProjectId}
        purchaseId={selectedPurchaseForPayment?.id ?? null}
        onClose={() => {
          setIsQuickActionVisible(false);
          setSelectedPurchaseForPayment(null);
        }}
        onSuccess={() => loadProjectFinance(targetProjectId)}
      />

      <PurchaseDetailsModal
        visible={isPurchaseDetailsVisible}
        purchase={viewingPurchase ? (purchases.find((x) => x.id === viewingPurchase.id) ?? viewingPurchase) : null}
        onClose={() => {
          setIsPurchaseDetailsVisible(false);
          setViewingPurchase(null);
        }}
        onAddPayment={(purch) => {
          setSelectedPurchaseForPayment(purch);
          setQuickActionMode('payment');
          setIsQuickActionVisible(true);
        }}
      />

      <TransactionDetailsModal
        visible={isTransactionDetailsVisible}
        transaction={
          viewingTransaction
            ? (transactions.find((x) => x.id === viewingTransaction.id) ?? viewingTransaction)
            : null
        }
        initialMode={transactionDetailsMode}
        onClose={() => {
          setIsTransactionDetailsVisible(false);
          setViewingTransaction(null);
        }}
        onSuccess={() => loadProjectFinance(targetProjectId)}
      />

      <AddEditPersonModal
        visible={isAddEditPersonVisible}
        personToEdit={personToEdit}
        onClose={() => {
          setIsAddEditPersonVisible(false);
          setPersonToEdit(null);
        }}
        onSuccess={() => loadProjectFinance(targetProjectId)}
      />

      <GiveReceiveMoneyModal
        visible={isGiveReceiveMoneyVisible}
        defaultPersonId={giveReceiveDefaultPersonId}
        defaultMode={giveReceiveDefaultMode}
        projectId={targetProjectId}
        onClose={() => {
          setIsGiveReceiveMoneyVisible(false);
          setGiveReceiveDefaultPersonId(null);
        }}
        onSuccess={() => loadProjectFinance(targetProjectId)}
      />

      <PersonLedgerModal
        visible={isPersonLedgerVisible}
        person={
          viewingPersonForLedger
            ? people.find((p) => p.id === viewingPersonForLedger.id) ?? viewingPersonForLedger
            : null
        }
        projectId={targetProjectId}
        onClose={() => {
          setIsPersonLedgerVisible(false);
          setViewingPersonForLedger(null);
        }}
        onRefresh={() => loadProjectFinance(targetProjectId)}
      />

      <AddEditReminderModal
        visible={isAddEditReminderVisible}
        projectId={targetProjectId}
        reminderToEdit={reminderToEdit}
        onClose={() => {
          setIsAddEditReminderVisible(false);
          setReminderToEdit(null);
        }}
        onSuccess={() => loadProjectFinance(targetProjectId)}
      />

      <ReminderDetailsModal
        visible={isReminderDetailsVisible}
        reminder={
          viewingReminder
            ? reminders.find((r) => r.id === viewingReminder.id) ?? viewingReminder
            : null
        }
        onClose={() => {
          setIsReminderDetailsVisible(false);
          setViewingReminder(null);
        }}
        onEdit={(rem) => {
          setReminderToEdit(rem);
          setIsAddEditReminderVisible(true);
        }}
        onRecordReceivePayment={(rem) => {
          setGiveReceiveDefaultPersonId(rem.personId || null);
          setGiveReceiveDefaultMode('repayment_received');
          setIsGiveReceiveMoneyVisible(true);
        }}
        onRecordGivePayment={(rem) => {
          setGiveReceiveDefaultPersonId(rem.personId || null);
          setGiveReceiveDefaultMode(rem.type === 'loan_repayment' ? 'repay' : 'give');
          setIsGiveReceiveMoneyVisible(true);
        }}
        onRecordExpense={() => {
          setQuickActionMode('expense');
          setIsQuickActionVisible(true);
        }}
        onOpenPurchase={(purId) => {
          const purch = purchases.find((p) => p.id === purId);
          if (purch) {
            setViewingPurchase(purch);
            setIsPurchaseDetailsVisible(true);
          }
        }}
        onOpenPersonLedger={(persId) => {
          const pers = people.find((p) => p.id === persId);
          if (pers) {
            setViewingPersonForLedger(pers);
            setIsPersonLedgerVisible(true);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  quickCheckBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  moduleTabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingHorizontal: 12,
  },
  moduleTab: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginRight: 8,
  },
  moduleTabText: {
    fontSize: 13,
  },
  tabContentContainer: {
    paddingTop: 8,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  kpiCard: {
    flex: 1,
    minWidth: '46%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '500',
    marginBottom: 4,
  },
  kpiValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  overviewActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
  },
  actionBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '600',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '600',
  },
  overviewTxItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginBottom: 6,
    gap: 10,
  },
  txIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txTextWrap: {
    flex: 1,
  },
  txTitle: {
    fontSize: 13,
    marginBottom: 2,
  },
  txDate: {
    fontSize: 10,
  },
  txAmount: {
    fontSize: 13,
  },
  tabHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  txCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  txCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  txLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  txIconBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txCardTitle: {
    fontSize: 14,
  },
  txCardMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  txMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  txReceiptBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#3B82F618',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  txReceiptBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  txEditBtn: {
    padding: 4,
  },
  txRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  txCardAmount: {
    fontSize: 14,
  },
  voidBtn: {
    padding: 4,
  },
  txNotes: {
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 6,
    paddingLeft: 44,
  },
  purchaseCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  purchaseTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  purchaseTitle: {
    fontSize: 15,
  },
  purchaseDate: {
    fontSize: 11,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  purchaseAmountsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(150,150,150,0.15)',
    paddingTop: 8,
    marginTop: 4,
  },
  amtLabel: {
    fontSize: 10,
  },
  amtVal: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 1,
  },
  purchaseActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  viewDetailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  viewDetailsBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  recordPayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  recordPayBtnText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerBackBtn: {
    padding: 4,
    marginRight: 10,
  },
  projectInfoSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    padding: 6,
    marginRight: 8,
  },
  titleWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 17,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  headerActionBtn: {
    padding: 6,
  },
  scrollContent: {
    padding: 16,
  },
  notesCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  notesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  notesTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notesHeading: {
    fontSize: 14,
  },
  editNotesBtnText: {
    fontSize: 13,
  },
  notesEditorWrap: {
    gap: 8,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    textAlignVertical: 'top',
    height: 70,
  },
  saveNotesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
    alignSelf: 'flex-end',
    paddingHorizontal: 16,
  },
  saveNotesBtnText: {
    fontSize: 13,
  },
  notesBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionHeading: {
    fontSize: 16,
  },
  addItemHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addItemHeaderBtnText: {
    fontSize: 13,
  },
  emptyItemsBox: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  emptyItemsText: {
    fontSize: 14,
  },
  addFirstItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  addFirstItemText: {
    fontSize: 14,
  },
  itemsList: {
    gap: 12,
  },
  itemCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  itemCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginRight: 8,
  },
  itemCardTitle: {
    fontSize: 15,
    flex: 1,
  },
  itemHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryOutputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 8,
  },
  primaryOutputLabel: {
    fontSize: 13,
  },
  primaryOutputValue: {
    fontSize: 16,
  },
  inputsChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  inputChip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  inputChipText: {
    fontSize: 11,
  },
  itemNotesWrap: {
    marginBottom: 8,
  },
  itemNotesText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  cardFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150, 150, 150, 0.2)',
  },
  cardFooterLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  cardFooterLinkText: {
    fontSize: 12,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
  },
  modalLabel: {
    fontSize: 12,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  detailsMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  detailsMetaText: {
    fontSize: 11,
  },
  detailsSection: {
    marginBottom: 14,
  },
  detailsBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  detailsBreakdownLabel: {
    fontSize: 13,
  },
  detailsBreakdownValue: {
    fontSize: 13,
  },
  detailsNotesBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginTop: 4,
  },
  detailsActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  detailsActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
  },
  detailsActionBtnText: {
    fontSize: 13,
  },
  historyItemCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  historyCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  historyVersionText: {
    fontSize: 12,
  },
  historyDateText: {
    fontSize: 11,
  },
  historyResultText: {
    fontSize: 13,
    marginBottom: 4,
  },
  historyInputsText: {
    fontSize: 11,
    marginBottom: 8,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  restoreBtnText: {
    fontSize: 11,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  choiceIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceTitle: {
    fontSize: 14,
    marginBottom: 2,
  },
  choiceDesc: {
    fontSize: 11,
    lineHeight: 15,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    padding: 0,
  },
  categoryTabsScroll: {
    gap: 6,
    paddingVertical: 4,
    marginBottom: 8,
  },
  categoryTab: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  categoryTabText: {
    fontSize: 12,
  },
  emptySearchText: {
    textAlign: 'center',
    marginVertical: 24,
    fontSize: 13,
  },
  calcPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 6,
  },
  calcPickerTitle: {
    fontSize: 13,
  },
  miniCatBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  miniCatBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  calcPickerDesc: {
    fontSize: 11,
    marginTop: 1,
  },
  peopleBanner: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  peopleBannerStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  peopleBannerCol: {
    flex: 1,
  },
  peopleBannerLabel: {
    fontSize: 11,
    marginBottom: 2,
  },
  peopleBannerVal: {
    fontSize: 16,
  },
  peopleBannerDivider: {
    width: 1,
    height: 32,
  },
  addPersonBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  addPersonBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
  },
  peopleSearchWrap: {
    gap: 10,
    marginBottom: 14,
  },
  peopleSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  peopleSearchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  roleFilterScroll: {
    flexDirection: 'row',
  },
  roleFilterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  roleFilterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  roleFilterPillText: {
    fontSize: 12,
  },
  peopleListWrap: {
    gap: 10,
  },
  personItemCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  personCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  personMainInfo: {
    flex: 1,
    gap: 4,
  },
  personNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  personItemName: {
    fontSize: 15,
  },
  personRoleTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  personRoleTagText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  inactiveTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  personPhoneText: {
    fontSize: 12,
  },
  balanceChip: {
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  balanceChipLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
  balanceChipAmount: {
    fontSize: 14,
  },
  personCardActions: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  personActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
  },
  personActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
