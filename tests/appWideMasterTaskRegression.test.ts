import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('MASTER TASK: App-wide UI/UX, Responsive Layout, Workspace & Finance Regression Audit', () => {
  const rootDir = process.cwd();

  test('PART 1: Home Screen Header responsive design on narrow screens (<=360dp)', () => {
    const homeSource = fs.readFileSync(path.join(rootDir, 'src/app/(tabs)/index.tsx'), 'utf8');

    // Brand row must have flex: 1 and minWidth: 0 to shrink safely on <=360dp devices
    assert.ok(homeSource.includes('flex: 1'), 'Header brandRow must have flex: 1');
    assert.ok(homeSource.includes('minWidth: 0'), 'Header brandRow must have minWidth: 0 to prevent overflow');
    assert.ok(homeSource.includes('numberOfLines={1}'), 'Brand title must have numberOfLines={1} to truncate safely');

    // All 4 action buttons must be present: AI Calculator, Workspace, Scan, Settings
    assert.ok(homeSource.includes('/ai-calculator'), 'AI calculator header action must be present');
    assert.ok(homeSource.includes('/workspace'), 'Workspace header action must be present');
    assert.ok(homeSource.includes('/scan'), 'Camera scan header action must be present');
    assert.ok(homeSource.includes('/settings'), 'Settings header action must be present');

    // Action button dimension consistency
    assert.ok(homeSource.includes('headerIconBtn'), 'Consistent icon button styling must be applied');
  });

  test('PART 2: Global Form Layout and Sticky Action Footers', () => {
    // AddEditReminderModal
    const reminderModalSource = fs.readFileSync(path.join(rootDir, 'src/components/finance/AddEditReminderModal.tsx'), 'utf8');
    assert.ok(reminderModalSource.includes('KeyboardAvoidingView'), 'AddEditReminderModal must use KeyboardAvoidingView');
    assert.ok(reminderModalSource.includes('paddingBottom: Math.max('), 'AddEditReminderModal footer must respect device safe area insets');
    assert.ok(reminderModalSource.includes('isSubmittingRef'), 'AddEditReminderModal must prevent rapid double submissions');

    // AddEditPersonModal
    const personModalSource = fs.readFileSync(path.join(rootDir, 'src/components/finance/AddEditPersonModal.tsx'), 'utf8');
    assert.ok(personModalSource.includes('KeyboardAvoidingView'), 'AddEditPersonModal must use KeyboardAvoidingView');
    assert.ok(personModalSource.includes('paddingBottom: Math.max('), 'AddEditPersonModal footer must respect device safe area insets');
    assert.ok(personModalSource.includes('isSubmittingRef'), 'AddEditPersonModal must prevent rapid double submissions');

    // GiveReceiveMoneyModal
    const moneyModalSource = fs.readFileSync(path.join(rootDir, 'src/components/finance/GiveReceiveMoneyModal.tsx'), 'utf8');
    assert.ok(moneyModalSource.includes('KeyboardAvoidingView'), 'GiveReceiveMoneyModal must use KeyboardAvoidingView');
    assert.ok(moneyModalSource.includes('paddingBottom: Math.max('), 'GiveReceiveMoneyModal footer must respect device safe area insets');
    assert.ok(moneyModalSource.includes('isSubmittingRef'), 'GiveReceiveMoneyModal must prevent rapid double submissions');

    // QuickActionModal
    const quickModalSource = fs.readFileSync(path.join(rootDir, 'src/components/finance/QuickActionModal.tsx'), 'utf8');
    assert.ok(quickModalSource.includes('KeyboardAvoidingView'), 'QuickActionModal must use KeyboardAvoidingView');
    assert.ok(quickModalSource.includes('isSubmittingRef'), 'QuickActionModal must prevent double submissions');

    // EditPaymentModal
    const editPaymentModalSource = fs.readFileSync(path.join(rootDir, 'src/components/finance/EditPaymentModal.tsx'), 'utf8');
    assert.ok(editPaymentModalSource.includes('KeyboardAvoidingView'), 'EditPaymentModal must use KeyboardAvoidingView');
    assert.ok(editPaymentModalSource.includes('isSubmittingRef'), 'EditPaymentModal must prevent double submissions');

    // SaveToWorkspaceModal
    const saveToWorkspaceSource = fs.readFileSync(path.join(rootDir, 'src/components/workspace/SaveToWorkspaceModal.tsx'), 'utf8');
    assert.ok(saveToWorkspaceSource.includes('stickyFooter'), 'SaveToWorkspaceModal must have sticky action footer outside ScrollView');
    assert.ok(saveToWorkspaceSource.includes('isSubmittingRef'), 'SaveToWorkspaceModal must prevent double submissions');
  });

  test('PART 4: Smart Workspace Discoverability on Home Screen', () => {
    const homeSource = fs.readFileSync(path.join(rootDir, 'src/app/(tabs)/index.tsx'), 'utf8');
    assert.ok(homeSource.includes("t('workspace.title', 'Smart Workspace')"), 'Home must have dedicated Smart Workspace card title');
    assert.ok(homeSource.includes("t('workspace.heroDescription'"), 'Home must have Smart Workspace hero description');
    assert.ok(homeSource.includes("t('workspace.openWorkspace'"), 'Home must have Open Workspace button');
    assert.ok(homeSource.includes("router.push('/workspace'"), 'Home Smart Workspace card must navigate to /workspace');
  });

  test('PART 5: Everyday Personal Finance Discoverability on Home & Dashboard', () => {
    const homeSource = fs.readFileSync(path.join(rootDir, 'src/app/(tabs)/index.tsx'), 'utf8');
    assert.ok(homeSource.includes("t('finance.everydayFinance'"), 'Home must have Everyday Personal Finance card title');
    assert.ok(homeSource.includes("t('finance.everydayFinanceHeroDesc'"), 'Home must have Everyday Personal Finance hero description');
    assert.ok(homeSource.includes("t('finance.openDashboard'"), 'Home must have Open Finance Dashboard action button');
    assert.ok(homeSource.includes("router.push('/workspace/general'"), 'Home Personal Finance card must navigate to /workspace/general');

    // FinancialDashboardView requirements
    const dashboardSource = fs.readFileSync(path.join(rootDir, 'src/components/finance/FinancialDashboardView.tsx'), 'utf8');
    assert.ok(dashboardSource.includes('todayIncome'), "Dashboard must calculate Today's Income");
    assert.ok(dashboardSource.includes('todayExpenses'), "Dashboard must calculate Today's Expenses");
    assert.ok(dashboardSource.includes('monthlyIncome'), "Dashboard must calculate Monthly Income");
    assert.ok(dashboardSource.includes('monthlyExpenses'), "Dashboard must calculate Monthly Expenses");
    assert.ok(dashboardSource.includes('d.totalPurchaseValue'), "Dashboard must show Total Purchases");
    assert.ok(dashboardSource.includes('d.totalPayables'), "Dashboard must show Outstanding Payables");
    assert.ok(dashboardSource.includes('d.totalReceivables'), "Dashboard must show Outstanding Receivables");
    assert.ok(dashboardSource.includes('d.totalMoneyGiven'), "Dashboard must show Money Given");
    assert.ok(dashboardSource.includes('moneyBorrowed'), "Dashboard must show Money Borrowed");
    assert.ok(dashboardSource.includes('upcomingRemindersList'), "Dashboard must show Upcoming Reminders list");
    assert.ok(dashboardSource.includes('recentTransactionsList'), "Dashboard must show Recent Transactions list");
    assert.ok(dashboardSource.includes('analyticsData.expenseCategories'), "Dashboard must show Category-wise Expense Breakdown");

    // Navigation callbacks
    assert.ok(dashboardSource.includes("onNavigateToTab?.('transactions')"), "Dashboard must navigate to transactions tab");
    assert.ok(dashboardSource.includes("onNavigateToTab?.('purchases')"), "Dashboard must navigate to purchases tab");
    assert.ok(dashboardSource.includes("onNavigateToTab?.('people')"), "Dashboard must navigate to people & ledger tab");
    assert.ok(dashboardSource.includes("onNavigateToTab?.('reminders')"), "Dashboard must navigate to reminders tab");

    // Empty state
    assert.ok(dashboardSource.includes('globalEmptyCard'), "Dashboard must provide an empty state when no records exist");
  });

  test('PART 6: Attachment Service and Persistent File Storage', () => {
    const attachmentServiceSource = fs.readFileSync(path.join(rootDir, 'src/services/storage/attachmentService.ts'), 'utf8');
    assert.ok(attachmentServiceSource.includes('MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024'), 'Attachment limit must be 25MB');
    assert.ok(attachmentServiceSource.includes('saveFileToPermanentStorage'), 'Attachment service must copy temp files to permanent local storage');
    assert.ok(attachmentServiceSource.includes('pickDocument'), 'Attachment service must support document picker');
    assert.ok(attachmentServiceSource.includes('pickFromGallery'), 'Attachment service must support image picker');
    assert.ok(attachmentServiceSource.includes('pickFromCamera'), 'Attachment service must support camera');
    assert.ok(attachmentServiceSource.includes('deleteAttachment'), 'Attachment service must support safe file deletion');

    const pickerRowSource = fs.readFileSync(path.join(rootDir, 'src/components/common/AttachmentPickerRow.tsx'), 'utf8');
    assert.ok(pickerRowSource.includes('receiptUri'), 'AttachmentPickerRow must accept receiptUri');
    assert.ok(pickerRowSource.includes('onAttachmentChange'), 'AttachmentPickerRow must emit attachment updates');
  });

  test('PART 8: Localization Synchronization across EN, HI, and GU', () => {
    const en = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/i18n/locales/en/translation.json'), 'utf8'));
    const hi = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/i18n/locales/hi/translation.json'), 'utf8'));
    const gu = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/i18n/locales/gu/translation.json'), 'utf8'));

    // Workspace hero strings
    assert.ok(en.workspace.heroDescription, 'EN workspace.heroDescription must exist');
    assert.ok(hi.workspace.heroDescription, 'HI workspace.heroDescription must exist');
    assert.ok(gu.workspace.heroDescription, 'GU workspace.heroDescription must exist');

    assert.ok(en.workspace.openWorkspace, 'EN workspace.openWorkspace must exist');
    assert.ok(hi.workspace.openWorkspace, 'HI workspace.openWorkspace must exist');
    assert.ok(gu.workspace.openWorkspace, 'GU workspace.openWorkspace must exist');

    // Finance hero strings
    assert.ok(en.finance.everydayFinanceHeroDesc, 'EN finance.everydayFinanceHeroDesc must exist');
    assert.ok(hi.finance.everydayFinanceHeroDesc, 'HI finance.everydayFinanceHeroDesc must exist');
    assert.ok(gu.finance.everydayFinanceHeroDesc, 'GU finance.everydayFinanceHeroDesc must exist');

    assert.ok(en.finance.openDashboard, 'EN finance.openDashboard must exist');
    assert.ok(hi.finance.openDashboard, 'HI finance.openDashboard must exist');
    assert.ok(gu.finance.openDashboard, 'GU finance.openDashboard must exist');

    // Attachments strings
    const attachKeys = ['label', 'camera', 'gallery', 'document', 'selectSource', 'purchaseInvoice', 'paymentProof', 'savedLocally', 'view', 'remove'];
    for (const key of attachKeys) {
      assert.ok(en.finance.attachments[key], `EN finance.attachments.${key} must exist`);
      assert.ok(hi.finance.attachments[key], `HI finance.attachments.${key} must exist`);
      assert.ok(gu.finance.attachments[key], `GU finance.attachments.${key} must exist`);
    }

    // Dashboard strings
    assert.ok(en.finance.dashboard.today, 'EN finance.dashboard.today must exist');
    assert.ok(hi.finance.dashboard.today, 'HI finance.dashboard.today must exist');
    assert.ok(gu.finance.dashboard.today, 'GU finance.dashboard.today must exist');

    assert.ok(en.finance.dashboard.thisMonth, 'EN finance.dashboard.thisMonth must exist');
    assert.ok(hi.finance.dashboard.thisMonth, 'HI finance.dashboard.thisMonth must exist');
    assert.ok(gu.finance.dashboard.thisMonth, 'GU finance.dashboard.thisMonth must exist');

    assert.ok(en.finance.dashboard.noFinanceData, 'EN finance.dashboard.noFinanceData must exist');
    assert.ok(hi.finance.dashboard.noFinanceData, 'HI finance.dashboard.noFinanceData must exist');
    assert.ok(gu.finance.dashboard.noFinanceData, 'GU finance.dashboard.noFinanceData must exist');
  });
});
