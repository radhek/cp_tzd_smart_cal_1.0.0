import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(__dirname, '..');

test('Attachment Management Audit: AttachmentService capabilities and robust URI re-anchoring', () => {
  const serviceFile = fs.readFileSync(
    path.join(rootDir, 'src/services/storage/attachmentService.ts'),
    'utf8'
  );

  // Check required methods
  assert.ok(serviceFile.includes('static getDisplayUri'), 'Must provide getDisplayUri for sandbox container UUID re-anchoring');
  assert.ok(serviceFile.includes('static async resolveUri'), 'Must provide resolveUri for disk path resolution');
  assert.ok(serviceFile.includes('static isImage'), 'Must provide isImage helper');
  assert.ok(serviceFile.includes('static isPdf'), 'Must provide isPdf helper');
  assert.ok(serviceFile.includes('viewOrShareAttachment'), 'Must provide viewOrShareAttachment');
  assert.ok(serviceFile.includes('deleteAttachment'), 'Must provide deleteAttachment');
  assert.ok(serviceFile.includes('getDisplayName'), 'Must provide getDisplayName');

  // Verify re-anchoring logic exists
  assert.ok(
    serviceFile.includes('/attachments/'),
    'getDisplayUri must check for /attachments/ to re-anchor old sandbox paths'
  );
});

test('Attachment Picker Row: Thumbnail preview and full-screen viewer', () => {
  const pickerRowFile = fs.readFileSync(
    path.join(rootDir, 'src/components/common/AttachmentPickerRow.tsx'),
    'utf8'
  );

  assert.ok(pickerRowFile.includes('AttachmentService.getDisplayUri'), 'Must use getDisplayUri for persistent display');
  assert.ok(pickerRowFile.includes('AttachmentService.isImage'), 'Must distinguish images from documents');
  assert.ok(pickerRowFile.includes('thumbnail'), 'Must render image thumbnail preview');
  assert.ok(pickerRowFile.includes('isViewerVisible'), 'Must support full-screen interactive image viewer');
  assert.ok(pickerRowFile.includes('showAttachmentOptions'), 'Must support replacing / changing attachment');
  assert.ok(pickerRowFile.includes('handleRemove'), 'Must support removing attachment');
});

test('Transaction Details Modal: View and Edit mode attachment support', () => {
  const modalFile = fs.readFileSync(
    path.join(rootDir, 'src/components/finance/TransactionDetailsModal.tsx'),
    'utf8'
  );

  assert.ok(modalFile.includes('export const TransactionDetailsModal'), 'TransactionDetailsModal must be exported');
  assert.ok(modalFile.includes('initialMode'), 'Must support initialMode (view or edit)');
  assert.ok(modalFile.includes('updateTransaction'), 'Must support updateTransaction in edit mode');
  assert.ok(modalFile.includes('deleteTransaction'), 'Must support deleteTransaction');
  assert.ok(modalFile.includes('voidTransaction'), 'Must support voidTransaction');
  assert.ok(modalFile.includes('AttachmentPickerRow'), 'Must render AttachmentPickerRow in edit mode');
  assert.ok(modalFile.includes('Receipt / Attachment'), 'Must have attachment section in view mode');
  assert.ok(modalFile.includes('isImageViewerVisible'), 'Must support full receipt preview');
});

test('Purchase Details Modal: Attachment synchronization and payment attachments', () => {
  const purchaseModalFile = fs.readFileSync(
    path.join(rootDir, 'src/components/finance/PurchaseDetailsModal.tsx'),
    'utf8'
  );

  assert.ok(
    purchaseModalFile.includes('key={`${purchase.id}_${purchase.receiptUri || \'\'}`'),
    'PurchaseDetailsModal must key Content by purchase id and receiptUri to keep state in sync'
  );
  assert.ok(
    purchaseModalFile.includes('pay.receiptUri'),
    'PurchaseDetailsModal must show payment receipts in payment history'
  );
  assert.ok(
    purchaseModalFile.includes('AttachmentPickerRow'),
    'PurchaseDetailsModal must allow viewing and updating purchase attachment'
  );
});

test('Edit Payment Modal: Attachment editing and synchronization', () => {
  const editPayModalFile = fs.readFileSync(
    path.join(rootDir, 'src/components/finance/EditPaymentModal.tsx'),
    'utf8'
  );

  assert.ok(
    editPayModalFile.includes('key={`${payment.id}_${payment.receiptUri || \'\'}`'),
    'EditPaymentModal must key Content by payment id and receiptUri'
  );
  assert.ok(
    editPayModalFile.includes('AttachmentPickerRow'),
    'EditPaymentModal must render AttachmentPickerRow'
  );
  assert.ok(
    editPayModalFile.includes('receiptUri: receiptUri || null'),
    'EditPaymentModal must pass receiptUri when saving'
  );
});

test('GiveReceiveMoneyModal: Attachment proof upload and repository integration', () => {
  const giveReceiveFile = fs.readFileSync(
    path.join(rootDir, 'src/components/finance/GiveReceiveMoneyModal.tsx'),
    'utf8'
  );

  assert.ok(giveReceiveFile.includes('receiptUri'), 'GiveReceiveMoneyModal must track receiptUri');
  assert.ok(giveReceiveFile.includes('AttachmentPickerRow'), 'GiveReceiveMoneyModal must render AttachmentPickerRow');
  assert.ok(giveReceiveFile.includes('receiptUri: receiptUri || undefined'), 'Must pass receiptUri on submit');

  const repoFile = fs.readFileSync(
    path.join(rootDir, 'src/services/finance/financeRepository.ts'),
    'utf8'
  );

  assert.ok(repoFile.includes('receiptUri?: string | null'), 'Repository methods must accept receiptUri');
  assert.ok(repoFile.includes('deleteTransaction'), 'Repository must support deleteTransaction');
});

test('Workspace Project Detail & Dashboard: Transaction attachment discovery and modals', () => {
  const workspaceDetailFile = fs.readFileSync(
    path.join(rootDir, 'src/app/workspace/[id].tsx'),
    'utf8'
  );

  assert.ok(workspaceDetailFile.includes('TransactionDetailsModal'), 'Workspace screen must mount TransactionDetailsModal');
  assert.ok(workspaceDetailFile.includes('txReceiptBadge'), 'Transaction cards must show attachment badge when receiptUri is present');
  assert.ok(workspaceDetailFile.includes('txEditBtn'), 'Transaction cards must have edit action');
  assert.ok(workspaceDetailFile.includes('setViewingTransaction'), 'Tapping transaction must open transaction details modal');

  const dashboardFile = fs.readFileSync(
    path.join(rootDir, 'src/components/finance/FinancialDashboardView.tsx'),
    'utf8'
  );

  assert.ok(dashboardFile.includes('onSelectTransaction'), 'FinancialDashboardView must support onSelectTransaction');
  assert.ok(dashboardFile.includes('txReceiptChip'), 'FinancialDashboardView must show receipt badge on recent transactions');

  const ledgerFile = fs.readFileSync(
    path.join(rootDir, 'src/components/finance/PersonLedgerModal.tsx'),
    'utf8'
  );

  assert.ok(ledgerFile.includes('ledgerReceiptBadge'), 'PersonLedgerModal must show receipt badge when transaction/payment has receipt');
});
