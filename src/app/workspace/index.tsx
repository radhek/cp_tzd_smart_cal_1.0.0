import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { WorkspaceProject } from '../../types/workspace';
import {
  ArrowLeft,
  Briefcase,
  Plus,
  Pin,
  Archive,
  Trash2,
  FolderOpen,
  ChevronRight,
  Clock,
  Sparkles,
  Search,
  X,
  Wallet,
  ArrowDownRight,
  ArrowUpRight,
  ShoppingBag,
} from 'lucide-react-native';
import { useFinanceStore } from '../../store/useFinanceStore';
import { QuickActionModal } from '../../components/finance/QuickActionModal';
import { ResponsiveModal } from '../../components/common/ResponsiveModal';
import { formatCurrency } from '../../utils/currencyUtils';

export default function WorkspaceListScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors, typography, shadows, isDarkMode } = useAppTheme();
  const { t, i18n } = useTranslation();

  const { projects, loadProjects, createProject, updateProject, deleteProject } = useWorkspaceStore();
  const { cashFlowSummaries, loadProjectFinance } = useFinanceStore();

  const [filter, setFilter] = useState<'active' | 'pinned' | 'archived'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [isQuickActionVisible, setIsQuickActionVisible] = useState(false);
  const [quickActionMode, setQuickActionMode] = useState<'expense' | 'income' | 'purchase'>('expense');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState('finance');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    loadProjects(true);
    loadProjectFinance(null);
  }, [loadProjects, loadProjectFinance]);

  const everydaySummary = cashFlowSummaries[0];

  const filteredProjects = projects.filter((p) => {
    if (filter === 'pinned' && !p.isPinned) return false;
    if (filter === 'archived' && !p.isArchived) return false;
    if (filter === 'active' && p.isArchived) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCloseCreateModal = () => {
    if (isSubmittingRef.current) return;
    setIsCreateModalVisible(false);
    setNewTitle('');
    setNewDescription('');
  };

  const handleCreateProject = async () => {
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle || isSubmittingRef.current || isSubmitting) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const proj = await createProject({
        title: trimmedTitle,
        description: newDescription.trim(),
        category: newCategory,
      });
      setIsCreateModalVisible(false);
      setNewTitle('');
      setNewDescription('');
      router.push(`/workspace/${proj.id}` as any);
    } catch (err: any) {
      const errorMsg = err?.message || t('workspace.failedToCreate', 'Failed to create project');
      Alert.alert(t('common.error', 'Error'), errorMsg);
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const handleTogglePin = async (e: any, project: WorkspaceProject) => {
    e.stopPropagation?.();
    await updateProject(project.id, { isPinned: !project.isPinned });
  };

  const handleToggleArchive = async (e: any, project: WorkspaceProject) => {
    e.stopPropagation?.();
    await updateProject(project.id, { isArchived: !project.isArchived });
  };

  const handleDeleteProject = (e: any, project: WorkspaceProject) => {
    e.stopPropagation?.();
    Alert.alert(
      t('workspace.deleteProjectConfirmTitle', 'Delete Project?'),
      t('workspace.deleteProjectConfirmDesc', `Are you sure you want to delete "${project.title}" and all its calculations?`),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.delete', 'Delete'),
          style: 'destructive',
          onPress: () => deleteProject(project.id),
        },
      ]
    );
  };

  const formatDate = (timestamp: number) => {
    return new Intl.DateTimeFormat(i18n.language, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(timestamp));
  };

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#0A1826' : colors.background }]}>
      <Stack.Screen
        options={{
          title: t('workspace.title', 'Smart Workspace'),
          headerShown: false,
        }}
      />
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 8,
            backgroundColor: isDarkMode ? '#0A2031' : colors.surface,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.titleWrap}>
          <View style={styles.headerTitleRow}>
            <Briefcase size={20} color={colors.primary} />
            <Text style={[styles.headerTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
              {t('workspace.title', 'Smart Workspace')}
            </Text>
          </View>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
            {t('workspace.subtitle', 'Offline Projects & Calculation Notebook')}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setIsCreateModalVisible(true)}
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
        >
          <Plus size={18} color={colors.white} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 32 }]}
      >
        {/* Search & Filter Bar */}
        <View
          style={[
            styles.searchCard,
            {
              backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
              borderColor: colors.borderSubtle,
            },
            shadows.sm,
          ]}
        >
          <View style={styles.searchRow}>
            <Search size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
            <TextInput
              style={[
                styles.searchInput,
                { color: colors.text, fontFamily: typography.fontFamily.regular },
              ]}
              placeholder={t('workspace.searchProjects', 'Search workspace projects...')}
              placeholderTextColor={colors.textDisabled}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
                <X size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Filter Pills */}
          <View style={styles.filterRow}>
            {(['active', 'pinned', 'archived'] as const).map((tab) => {
              const isSelected = filter === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  onPress={() => setFilter(tab)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: isSelected
                        ? colors.primary + '18'
                        : isDarkMode ? '#0A2031' : colors.surfaceElevated,
                      borderColor: isSelected ? colors.primary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      {
                        color: isSelected ? colors.primary : colors.textSecondary,
                        fontFamily: isSelected ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                      },
                    ]}
                  >
                    {tab === 'active' ? t('workspace.filterActive', 'Active') :
                     tab === 'pinned' ? t('workspace.filterPinned', 'Pinned') :
                     t('workspace.filterArchived', 'Archived')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* AI Quick Calculation Banner */}
        <TouchableOpacity
          onPress={() => router.push('/ai-calculator' as any)}
          style={[
            styles.aiPromptBanner,
            {
              backgroundColor: isDarkMode ? '#172738' : '#FFF7ED',
              borderColor: '#FF7A1A30',
            },
            shadows.sm,
          ]}
        >
          <View style={[styles.aiIconBox, { backgroundColor: '#FF7A1A20' }]}>
            <Sparkles size={20} color="#FF7A1A" />
          </View>
          <View style={styles.aiBannerTextWrap}>
            <Text style={[styles.aiBannerTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
              {t('aiCalculator.bannerTitle', 'Use AI Smart Calculator')}
            </Text>
            <Text style={[styles.aiBannerDesc, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
              {t('aiCalculator.bannerDesc', 'Parse prompts locally and save calculations directly to projects.')}
            </Text>
          </View>
          <ChevronRight size={18} color="#FF7A1A" />
        </TouchableOpacity>

        {/* Permanent, Prominent Everyday Personal Finance Card */}
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => router.push('/workspace/general' as any)}
          style={[
            styles.everydayFinanceCard,
            {
              backgroundColor: isDarkMode ? '#0F2438' : '#F0F9FF',
              borderColor: isDarkMode ? '#0284C7' : '#BAE6FD',
            },
            shadows.md,
          ]}
        >
          <View style={styles.everydayHeader}>
            <View style={styles.everydayTitleRow}>
              <View style={[styles.everydayIconBox, { backgroundColor: '#0284C7' }]}>
                <Wallet size={20} color="#FFFFFF" />
              </View>
              <View style={styles.everydayTextWrap}>
                <View style={styles.badgeRow}>
                  <Text style={[styles.everydayBadge, { backgroundColor: '#0284C720', color: '#0284C7' }]}>
                    {t('finance.globalBadge', 'PERSONAL FINANCE')}
                  </Text>
                </View>
                <Text style={[styles.everydayTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                  {t('finance.everydayFinance', 'Everyday Personal Finance')}
                </Text>
                <Text style={[styles.everydayDesc, { color: colors.textSecondary }]}>
                  {t('finance.everydayFinanceDesc', 'Daily expenses, purchases, and personal ledger')}
                </Text>
              </View>
            </View>
            <ChevronRight size={20} color={colors.textSecondary} />
          </View>

          {/* Quick Metrics */}
          {everydaySummary && (
            <View style={[styles.metricsRow, { borderTopColor: isDarkMode ? '#1E3A5F' : '#E0F2FE' }]}>
              <View style={styles.metricItem}>
                <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
                  {t('finance.kpis.netCashFlow', 'Net Cash Flow')}
                </Text>
                <Text
                  style={[
                    styles.metricVal,
                    { color: everydaySummary.netCashFlow >= 0 ? '#10B981' : '#EF4444' },
                  ]}
                >
                  {formatCurrency(everydaySummary.netCashFlow, everydaySummary.currencyCode)}
                </Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
                  {t('finance.kpis.totalExpenses', 'Expenses')}
                </Text>
                <Text style={[styles.metricVal, { color: colors.text }]}>
                  {formatCurrency(everydaySummary.totalExpense, everydaySummary.currencyCode)}
                </Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
                  {t('finance.kpis.totalPurchases', 'Purchases')}
                </Text>
                <Text style={[styles.metricVal, { color: colors.text }]}>
                  {formatCurrency(everydaySummary.totalPurchases, everydaySummary.currencyCode)}
                </Text>
              </View>
            </View>
          )}

          {/* Quick Action Buttons */}
          <View style={styles.quickActionBtnRow}>
            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation?.();
                setQuickActionMode('expense');
                setIsQuickActionVisible(true);
              }}
              style={[styles.miniActionBtn, { backgroundColor: '#EF444418', borderColor: '#EF444440' }]}
            >
              <ArrowDownRight size={14} color="#EF4444" />
              <Text style={[styles.miniActionText, { color: '#EF4444' }]}>
                {t('finance.quickActions.addExpense', '+ Expense')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation?.();
                setQuickActionMode('purchase');
                setIsQuickActionVisible(true);
              }}
              style={[styles.miniActionBtn, { backgroundColor: colors.primary + '18', borderColor: colors.primary + '40' }]}
            >
              <ShoppingBag size={14} color={colors.primary} />
              <Text style={[styles.miniActionText, { color: colors.primary }]}>
                {t('finance.quickActions.addPurchase', '+ Purchase')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation?.();
                setQuickActionMode('income');
                setIsQuickActionVisible(true);
              }}
              style={[styles.miniActionBtn, { backgroundColor: '#10B98118', borderColor: '#10B98140' }]}
            >
              <ArrowUpRight size={14} color="#10B981" />
              <Text style={[styles.miniActionText, { color: '#10B981' }]}>
                {t('finance.quickActions.addIncome', '+ Income')}
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>

        {/* Projects List Header */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionHeading, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
            {t('workspace.projects', 'Projects & Workspaces')}
          </Text>
        </View>

        {/* Projects List */}
        {filteredProjects.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={[styles.emptyIconBox, { backgroundColor: colors.primary + '15' }]}>
              <FolderOpen size={36} color={colors.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
              {filter === 'archived' ? t('workspace.noArchived', 'No archived projects') :
               filter === 'pinned' ? t('workspace.noPinned', 'No pinned projects') :
               t('workspace.noProjects', 'No projects yet')}
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
              {t('workspace.emptyDesc', 'Create projects to group multi-step loans, budgets, bills, and trip costs together.')}
            </Text>
            <TouchableOpacity
              onPress={() => setIsCreateModalVisible(true)}
              style={[styles.emptyCreateBtn, { backgroundColor: colors.primary }, shadows.sm]}
            >
              <Plus size={16} color={colors.white} />
              <Text style={[styles.emptyCreateBtnText, { color: colors.white, fontFamily: typography.fontFamily.semiBold }]}>
                {t('workspace.createNewProject', 'Create New Project')}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.projectsGrid}>
            {filteredProjects.map((project) => (
              <TouchableOpacity
                key={project.id}
                onPress={() => router.push(`/workspace/${project.id}` as any)}
                style={[
                  styles.projectCard,
                  {
                    backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                    borderColor: project.isPinned ? colors.primary : colors.borderSubtle,
                  },
                  shadows.sm,
                ]}
              >
                <View style={styles.projectCardHeader}>
                  <View style={styles.projectTitleRow}>
                    <Text
                      style={[
                        styles.projectCardTitle,
                        { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                      ]}
                      numberOfLines={1}
                    >
                      {project.title}
                    </Text>
                    {project.isPinned && <Pin size={14} color={colors.primary} fill={colors.primary} />}
                  </View>

                  <View style={styles.cardActions}>
                    <TouchableOpacity
                      onPress={(e) => handleTogglePin(e, project)}
                      hitSlop={8}
                      style={styles.cardActionBtn}
                    >
                      <Pin
                        size={16}
                        color={project.isPinned ? colors.primary : colors.textSecondary}
                        fill={project.isPinned ? colors.primary : 'none'}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={(e) => handleToggleArchive(e, project)}
                      hitSlop={8}
                      style={styles.cardActionBtn}
                    >
                      <Archive
                        size={16}
                        color={project.isArchived ? colors.primary : colors.textSecondary}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={(e) => handleDeleteProject(e, project)}
                      hitSlop={8}
                      style={styles.cardActionBtn}
                    >
                      <Trash2 size={16} color={colors.error} />
                    </TouchableOpacity>
                  </View>
                </View>

                {project.description.length > 0 && (
                  <Text
                    style={[
                      styles.projectCardDesc,
                      { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                    ]}
                    numberOfLines={2}
                  >
                    {project.description}
                  </Text>
                )}

                <View style={styles.projectCardFooter}>
                  <View style={styles.categoryPill}>
                    <Text
                      style={[
                        styles.categoryPillText,
                        { color: colors.primary, fontFamily: typography.fontFamily.medium },
                      ]}
                    >
                      {project.category.toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.dateRow}>
                    <Clock size={12} color={colors.textSecondary} />
                    <Text
                      style={[
                        styles.dateText,
                        { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                      ]}
                    >
                      {formatDate(project.updatedAt)}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Create Project Modal using ResponsiveModal (Part 2) */}
      <ResponsiveModal
        visible={isCreateModalVisible}
        onClose={handleCloseCreateModal}
        title={t('workspace.newProject', 'New Project')}
        icon={<Briefcase size={20} color={colors.primary} />}
        footer={
          <TouchableOpacity
            onPress={handleCreateProject}
            disabled={!newTitle.trim() || isSubmitting}
            activeOpacity={0.8}
            style={[
              styles.modalSubmitBtn,
              {
                backgroundColor: colors.primary,
                opacity: (!newTitle.trim() || isSubmitting) ? 0.6 : 1,
              },
              shadows.sm,
            ]}
          >
            <Text style={[styles.modalSubmitText, { color: colors.white, fontFamily: typography.fontFamily.semiBold }]}>
              {isSubmitting
                ? t('common.creating', 'Creating...')
                : t('workspace.createProjectBtn', 'Create Project')}
            </Text>
          </TouchableOpacity>
        }
      >
        <Text style={[styles.modalLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
          {t('workspace.projectName', 'Project Title *')}
        </Text>
        <TextInput
          style={[
            styles.modalInput,
            {
              backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
              color: colors.text,
              borderColor: colors.borderSubtle,
              fontFamily: typography.fontFamily.regular,
            },
          ]}
          value={newTitle}
          onChangeText={setNewTitle}
          placeholder="e.g. Home Loan Comparison 2026"
          placeholderTextColor={colors.textDisabled}
          autoFocus
        />

        <Text style={[styles.modalLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
          {t('workspace.description', 'Description (Optional)')}
        </Text>
        <TextInput
          style={[
            styles.modalInput,
            {
              backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
              color: colors.text,
              borderColor: colors.borderSubtle,
              fontFamily: typography.fontFamily.regular,
            },
          ]}
          value={newDescription}
          onChangeText={setNewDescription}
          placeholder="e.g. Comparing quotes across SBI, HDFC and ICICI"
          placeholderTextColor={colors.textDisabled}
        />

        <Text style={[styles.modalLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
          {t('workspace.category', 'Category')}
        </Text>
        <View style={styles.categoryPickerRow}>
          {['finance', 'business', 'trip', 'general'].map((cat) => {
            const isSelected = newCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                onPress={() => setNewCategory(cat)}
                style={[
                  styles.categoryPickerChip,
                  {
                    backgroundColor: isSelected
                      ? colors.primary + '18'
                      : isDarkMode ? '#0A2031' : colors.surfaceElevated,
                    borderColor: isSelected ? colors.primary : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.categoryPickerText,
                    {
                      color: isSelected ? colors.primary : colors.text,
                      fontFamily: isSelected ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                    },
                  ]}
                >
                  {cat.toUpperCase()}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ResponsiveModal>

      <QuickActionModal
        visible={isQuickActionVisible}
        defaultMode={quickActionMode}
        projectId={null}
        onClose={() => setIsQuickActionVisible(false)}
        onSuccess={() => loadProjectFinance(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  everydayFinanceCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 16,
    marginBottom: 20,
  },
  everydayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  everydayTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  everydayIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  everydayTextWrap: {
    flex: 1,
  },
  badgeRow: {
    marginBottom: 2,
  },
  everydayBadge: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  everydayTitle: {
    fontSize: 16,
    marginBottom: 2,
  },
  everydayDesc: {
    fontSize: 12,
  },
  metricsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 12,
    marginTop: 12,
  },
  metricItem: {
    flex: 1,
  },
  metricLabel: {
    fontSize: 11,
    marginBottom: 2,
  },
  metricVal: {
    fontSize: 14,
    fontWeight: '700',
  },
  quickActionBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  miniActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
  },
  miniActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeaderRow: {
    marginBottom: 12,
  },
  sectionHeading: {
    fontSize: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    padding: 6,
    marginRight: 8,
  },
  titleWrap: {
    flex: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
  },
  searchCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 4,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterText: {
    fontSize: 12,
  },
  aiPromptBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
    marginBottom: 16,
  },
  aiIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiBannerTextWrap: {
    flex: 1,
  },
  aiBannerTitle: {
    fontSize: 14,
    marginBottom: 2,
  },
  aiBannerDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  projectsGrid: {
    gap: 12,
  },
  projectCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  projectCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  projectTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  projectCardTitle: {
    fontSize: 16,
    flexShrink: 1,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardActionBtn: {
    padding: 2,
  },
  projectCardDesc: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  projectCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  categoryPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 86, 210, 0.08)',
  },
  categoryPillText: {
    fontSize: 11,
    letterSpacing: 0.5,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateText: {
    fontSize: 11,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 20,
  },
  emptyIconBox: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    marginBottom: 8,
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  emptyCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  emptyCreateBtnText: {
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 17,
  },
  modalLabel: {
    fontSize: 13,
    marginBottom: 6,
  },
  modalInput: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 14,
  },
  categoryPickerRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
  },
  categoryPickerChip: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  categoryPickerText: {
    fontSize: 11,
  },
  modalSubmitBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitText: {
    fontSize: 15,
  },
});
