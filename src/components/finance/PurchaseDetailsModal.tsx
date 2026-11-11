import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useFinanceStore } from '../../store/useFinanceStore';
import { FinancePurchase, FinancePayment } from '../../types/finance';
import { formatCurrency } from '../../utils/currencyUtils';
import { EditPaymentModal } from './EditPaymentModal';
import { AttachmentPickerRow } from '../common/AttachmentPickerRow';
import { AttachmentService } from '../../services/storage/attachmentService';
import {
  X,
  CreditCard,
  Edit2,
  Ban,
  RotateCcw,
  Receipt,
  Tag,
  AlertCircle,
  Paperclip,
  Eye,
} from 'lucide-react-native';

interface PurchaseDetailsModalProps {
  visible: boolean;
  onClose: () => void;
  purchase: FinancePurchase | null;
  onAddPayment: (purchase: FinancePurchase) => void;
}

export const PurchaseDetailsModal: React.FC<PurchaseDetailsModalProps> = ({
  visible,
  onClose,
  purchase,
  onAddPayment,
}) => {
  if (!visible || !purchase) return null;

  return (
    <PurchaseDetailsContent
      key={`${purchase.id}_${purchase.receiptUri || ''}`}
      visible={visible}
      purchase={purchase}
      onClose={onClose}
      onAddPayment={onAddPayment}
    />
  );
};

interface ContentProps {
  visible: boolean;
  purchase: FinancePurchase;
  onClose: () => void;
  onAddPayment: (purchase: FinancePurchase) => void;
}

const PurchaseDetailsContent: React.FC<ContentProps> = ({
  visible,
  purchase,
  onClose,
  onAddPayment,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { payments, reversePayment, voidPayment, recordPurchaseRefund, updatePurchase } = useFinanceStore();

  const [paymentToEdit, setPaymentToEdit] = useState<FinancePayment | null>(null);
  const [currentReceiptUri, setCurrentReceiptUri] = useState<string | null>(purchase.receiptUri || null);

  const handleAttachmentChange = async (newUri: string | null) => {
    setCurrentReceiptUri(newUri);
    try {
      await updatePurchase(purchase.id, { receiptUri: newUri });
    } catch {
      Alert.alert(t('common.error'), 'Failed to update attachment');
    }
  };

  // Filter payments for this purchase
  const purchasePayments = payments.filter((p) => p.purchaseId === purchase.id);

  // Derive dynamic metrics cleanly separating cash payments, cash refunds, and credit adjustments
  const validOutgoingPaid = purchasePayments
    .filter((p) => p.status === 'valid' && p.direction === 'outgoing')
    .reduce((sum, p) => sum + p.amount, 0);

  const validIncomingRefunds = purchasePayments
    .filter((p) => p.status === 'valid' && p.direction === 'incoming')
    .reduce((sum, p) => sum + p.amount, 0);

  const creditAdjustment = purchase.creditAdjustmentAmount ?? purchase.refundAmount ?? 0;
  const adjustedPayable = Math.max(0, purchase.finalPayableAmount - creditAdjustment);
  const outstandingBalance = Math.max(0, adjustedPayable - validOutgoingPaid);
  const overpaidAdvance = Math.max(0, validOutgoingPaid - adjustedPayable);
  const netCashOutflow = validOutgoingPaid - validIncomingRefunds;

  // Status color
  const statusColor =
    purchase.status === 'paid' ? '#10B981' :
    purchase.status === 'partially_paid' ? '#3B82F6' :
    purchase.status === 'overpaid' ? '#8B5CF6' :
    purchase.status === 'refunded' ? '#EC4899' :
    purchase.status === 'overdue' ? '#EF4444' : '#F59E0B';

  const formatDate = (ts?: number | null) => {
    if (!ts) return '';
    return new Date(ts).toLocaleDateString();
  };

  const handleReversePayment = (payment: FinancePayment) => {
    Alert.alert(
      t('finance.purchases.reversePayment', 'Reverse Payment'),
      `Are you sure you want to reverse the payment of ${formatCurrency(payment.amount, payment.currencyCode)}? This action restores the outstanding balance.`,
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('finance.purchases.reversePayment', 'Reverse'),
          style: 'destructive',
          onPress: async () => {
            try {
              await reversePayment(payment.id, 'Payment reversed by user');
            } catch (err: any) {
              Alert.alert(t('common.error'), err?.message || 'Failed to reverse payment');
            }
          },
        },
      ]
    );
  };

  const handleVoidPayment = (payment: FinancePayment) => {
    Alert.alert(
      t('finance.purchases.voidPayment', 'Void Payment'),
      `Are you sure you want to void the payment of ${formatCurrency(payment.amount, payment.currencyCode)}?`,
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('finance.purchases.voidPayment', 'Void'),
          style: 'destructive',
          onPress: async () => {
            try {
              await voidPayment(payment.id, 'Payment voided by user');
            } catch (err: any) {
              Alert.alert(t('common.error'), err?.message || 'Failed to void payment');
            }
          },
        },
      ]
    );
  };

  const handlePromptRefund = () => {
    if (Alert.prompt) {
      Alert.prompt(
        t('finance.purchases.recordRefund', 'Record Refund'),
        `Enter refund amount in ${purchase.currencyCode} (max ${formatCurrency(purchase.finalPayableAmount, purchase.currencyCode)}):`,
        [
          { text: t('common.cancel', 'Cancel'), style: 'cancel' },
          {
            text: t('finance.purchases.recordRefund', 'Record Refund'),
            onPress: async (amountText?: string) => {
              const num = parseFloat(amountText || '0');
              if (num <= 0) {
                Alert.alert(t('common.error'), 'Please enter a valid refund amount');
                return;
              }
              const minorUnits = Math.round(num * 100);
              try {
                await recordPurchaseRefund(purchase.id, minorUnits, 'Customer return / vendor refund');
              } catch (err: any) {
                Alert.alert(t('common.error'), err?.message || 'Failed to record refund');
              }
            },
          },
        ],
        'plain-text',
        ''
      );
    } else {
      Alert.alert(
        t('finance.purchases.recordRefund', 'Record Refund'),
        'Full purchase refund of remaining liability will be recorded.',
        [
          { text: t('common.cancel', 'Cancel'), style: 'cancel' },
          {
            text: 'Confirm Refund',
            onPress: async () => {
              try {
                await recordPurchaseRefund(purchase.id, purchase.finalPayableAmount, 'Full purchase refund');
              } catch (err: any) {
                Alert.alert(t('common.error'), err?.message || 'Failed to record refund');
              }
            },
          },
        ]
      );
    }
  };

  return (
    <>
      <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              { backgroundColor: isDarkMode ? '#0F1E2E' : colors.surface },
            ]}
          >
            {/* Top Bar */}
            <View style={styles.headerRow}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <Text
                  style={[
                    styles.title,
                    { color: colors.text, fontFamily: typography.fontFamily.bold },
                  ]}
                  numberOfLines={2}
                >
                  {purchase.title}
                </Text>
                <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                  {formatDate(purchase.purchaseDate)}
                  {purchase.dueDate ? ` · Due: ${formatDate(purchase.dueDate)}` : ''}
                </Text>
              </View>

              <View style={[styles.statusBadge, { backgroundColor: statusColor + '20' }]}>
                <Text style={[styles.statusBadgeText, { color: statusColor, fontFamily: typography.fontFamily.bold }]}>
                  {purchase.status.toUpperCase()}
                </Text>
              </View>

              <TouchableOpacity onPress={onClose} hitSlop={10} style={{ marginLeft: 8 }}>
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
              {/* Financial Summary Card */}
              <View
                style={[
                  styles.summaryCard,
                  { backgroundColor: isDarkMode ? '#16283D' : '#F8FAFC', borderColor: colors.borderSubtle },
                ]}
              >
                <View style={styles.summaryGrid}>
                  <View style={styles.summaryItem}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                      {t('finance.purchases.subtotal', 'Subtotal')}
                    </Text>
                    <Text style={[styles.summaryVal, { color: colors.text }]}>
                      {formatCurrency(purchase.subtotal, purchase.currencyCode)}
                    </Text>
                  </View>

                  {purchase.discountAmount > 0 && (
                    <View style={styles.summaryItem}>
                      <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                        {t('finance.purchases.discount', 'Discount')}
                      </Text>
                      <Text style={[styles.summaryVal, { color: '#10B981' }]}>
                        -{formatCurrency(purchase.discountAmount, purchase.currencyCode)}
                      </Text>
                    </View>
                  )}

                  {purchase.taxAmount > 0 && (
                    <View style={styles.summaryItem}>
                      <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                        {t('finance.purchases.tax', 'Tax')}
                      </Text>
                      <Text style={[styles.summaryVal, { color: colors.textSecondary }]}>
                        +{formatCurrency(purchase.taxAmount, purchase.currencyCode)}
                      </Text>
                    </View>
                  )}

                  <View style={styles.summaryItem}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                      {t('finance.purchases.finalPayable', 'Total Payable')}
                    </Text>
                    <Text style={[styles.summaryVal, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
                      {formatCurrency(purchase.finalPayableAmount, purchase.currencyCode)}
                    </Text>
                  </View>
                </View>

                <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

                {/* Paid vs Outstanding Highlights */}
                <View style={styles.highlightRow}>
                  <View style={styles.highlightCol}>
                    <Text style={[styles.highlightLabel, { color: colors.textSecondary }]}>
                      {t('finance.purchases.paid', 'Paid (Outgoing)')}
                    </Text>
                    <Text style={[styles.paidAmount, { color: '#10B981', fontFamily: typography.fontFamily.bold }]}>
                      {formatCurrency(validOutgoingPaid, purchase.currencyCode)}
                    </Text>
                  </View>

                  {validIncomingRefunds > 0 && (
                    <View style={styles.highlightCol}>
                      <Text style={[styles.highlightLabel, { color: colors.textSecondary }]}>
                        {t('finance.purchases.refund', 'Cash Refund')}
                      </Text>
                      <Text style={[styles.refundAmount, { color: '#3B82F6', fontFamily: typography.fontFamily.bold }]}>
                        {formatCurrency(validIncomingRefunds, purchase.currencyCode)}
                      </Text>
                    </View>
                  )}

                  {creditAdjustment > 0 && (
                    <View style={styles.highlightCol}>
                      <Text style={[styles.highlightLabel, { color: colors.textSecondary }]}>
                        {t('finance.purchases.creditAdjustment', 'Credit Adj')}
                      </Text>
                      <Text style={[styles.refundAmount, { color: '#EC4899', fontFamily: typography.fontFamily.bold }]}>
                        {formatCurrency(creditAdjustment, purchase.currencyCode)}
                      </Text>
                    </View>
                  )}

                  <View style={styles.highlightCol}>
                    <Text style={[styles.highlightLabel, { color: colors.textSecondary }]}>
                      {overpaidAdvance > 0
                        ? t('finance.purchases.overpaid', 'Advance Credit')
                        : t('finance.purchases.outstanding', 'Outstanding')}
                    </Text>
                    <Text
                      style={[
                        styles.outstandingAmount,
                        {
                          color: overpaidAdvance > 0 ? '#8B5CF6' : outstandingBalance > 0 ? '#EF4444' : '#10B981',
                          fontFamily: typography.fontFamily.bold,
                        },
                      ]}
                    >
                      {formatCurrency(overpaidAdvance > 0 ? overpaidAdvance : outstandingBalance, purchase.currencyCode)}
                    </Text>
                  </View>
                </View>

                {validIncomingRefunds > 0 && (
                  <View style={{ marginTop: 8, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
                    <Text style={[styles.highlightLabel, { color: colors.textSecondary }]}>
                      {t('finance.purchases.netCashOutflow', 'Net Cash Outflow')}:
                    </Text>
                    <Text style={{ color: colors.text, fontFamily: typography.fontFamily.bold, fontSize: 13 }}>
                      {formatCurrency(netCashOutflow, purchase.currencyCode)}
                    </Text>
                  </View>
                )}
              </View>

              {/* Line Items Section */}
              {purchase.items && purchase.items.length > 0 && (
                <View style={styles.sectionWrap}>
                  <View style={styles.sectionHeaderRow}>
                    <Tag size={16} color={colors.primary} />
                    <Text
                      style={[
                        styles.sectionTitle,
                        { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                      ]}
                    >
                      {t('finance.purchases.items', 'Purchased Items')} ({purchase.items.length})
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.itemsTable,
                      { backgroundColor: isDarkMode ? '#172738' : '#FFF', borderColor: colors.borderSubtle },
                    ]}
                  >
                    {purchase.items.map((item, idx) => (
                      <View
                        key={item.id || idx}
                        style={[
                          styles.tableRow,
                          idx < (purchase.items?.length ?? 0) - 1 && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: colors.borderSubtle,
                          },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.itemName, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                            {item.name}
                          </Text>
                          <Text style={[styles.itemSub, { color: colors.textSecondary }]}>
                            {item.quantity} × {formatCurrency(item.unitPrice, item.currencyCode)}
                          </Text>
                        </View>
                        <Text style={[styles.itemSubtotal, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                          {formatCurrency(item.subtotal, item.currencyCode)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Purchase Receipt / Invoice Attachment (Part 6) */}
              <View style={styles.sectionWrap}>
                <AttachmentPickerRow
                  receiptUri={currentReceiptUri}
                  onAttachmentChange={handleAttachmentChange}
                  label={t('finance.attachments.purchaseInvoice', 'Purchase Invoice / Receipt')}
                />
              </View>

              {/* Payment History Section */}
              <View style={styles.sectionWrap}>
                <View style={styles.sectionHeaderRow}>
                  <Receipt size={16} color={colors.primary} />
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                    ]}
                  >
                    {t('finance.purchases.paymentHistory', 'Payment History')} ({purchasePayments.length})
                  </Text>
                </View>

                {purchasePayments.length === 0 ? (
                  <View
                    style={[
                      styles.emptyPaymentsBox,
                      { backgroundColor: isDarkMode ? '#172738' : '#F8FAFC', borderColor: colors.borderSubtle },
                    ]}
                  >
                    <AlertCircle size={20} color={colors.textSecondary} />
                    <Text style={[styles.emptyPaymentsText, { color: colors.textSecondary }]}>
                      {t('finance.purchases.noPayments', 'No payments recorded yet.')}
                    </Text>
                  </View>
                ) : (
                  purchasePayments.map((pay) => {
                    const isPayValid = pay.status === 'valid';
                    const payStatusColor =
                      pay.status === 'valid' ? '#10B981' :
                      pay.status === 'reversed' ? '#F59E0B' :
                      pay.status === 'refunded' ? '#EC4899' : '#6B7280';

                    return (
                      <View
                        key={pay.id}
                        style={[
                          styles.paymentCard,
                          {
                            backgroundColor: isDarkMode ? '#172738' : '#FFF',
                            borderColor: colors.borderSubtle,
                            opacity: isPayValid ? 1 : 0.65,
                          },
                        ]}
                      >
                        <View style={styles.paymentCardHeader}>
                          <View style={{ flex: 1 }}>
                            <View style={styles.paymentMethodRow}>
                              <Text style={[styles.paymentMethodBadge, { color: colors.primary }]}>
                                {pay.paymentMethod.toUpperCase()}
                              </Text>
                              <Text style={[styles.paymentDate, { color: colors.textSecondary }]}>
                                · {formatDate(pay.paymentDate)}
                              </Text>
                            </View>

                            {pay.referenceNo ? (
                              <Text style={[styles.paymentRef, { color: colors.textSecondary }]}>
                                Ref: {pay.referenceNo}
                              </Text>
                            ) : null}

                            {pay.notes ? (
                              <Text style={[styles.paymentNotes, { color: colors.textSecondary }]}>
                                {`"${pay.notes}"`}
                              </Text>
                            ) : null}

                            {pay.receiptUri && (
                              <TouchableOpacity
                                onPress={() => AttachmentService.viewOrShareAttachment(pay.receiptUri!, 'Payment Receipt')}
                                style={styles.payReceiptBadge}
                                activeOpacity={0.7}
                              >
                                <Paperclip size={11} color={colors.primary} />
                                <Text style={[styles.payReceiptBadgeText, { color: colors.primary }]}>
                                  Receipt attached
                                </Text>
                              </TouchableOpacity>
                            )}

                            {!isPayValid && pay.reversalReason ? (
                              <Text style={[styles.reversalNotice, { color: payStatusColor }]}>
                                {pay.status.toUpperCase()}: {pay.reversalReason}
                              </Text>
                            ) : null}
                          </View>

                          <View style={styles.paymentAmountCol}>
                            <Text
                              style={[
                                styles.paymentAmountText,
                                {
                                  color: isPayValid ? colors.text : colors.textSecondary,
                                  textDecorationLine: isPayValid ? 'none' : 'line-through',
                                  fontFamily: typography.fontFamily.bold,
                                },
                              ]}
                            >
                              {formatCurrency(pay.amount, pay.currencyCode)}
                            </Text>

                            <View style={[styles.payStatusBadge, { backgroundColor: payStatusColor + '20' }]}>
                              <Text style={[styles.payStatusText, { color: payStatusColor }]}>
                                {pay.status.toUpperCase()}
                              </Text>
                            </View>
                          </View>
                        </View>

                        {/* Actions for valid payments */}
                        {isPayValid && (
                          <View style={[styles.paymentActionRow, { borderTopColor: colors.borderSubtle }]}>
                            {pay.receiptUri ? (
                              <TouchableOpacity
                                onPress={() => AttachmentService.viewOrShareAttachment(pay.receiptUri!, 'Payment Receipt')}
                                style={styles.payActionBtn}
                              >
                                <Eye size={13} color="#3B82F6" />
                                <Text style={[styles.payActionBtnText, { color: '#3B82F6' }]}>
                                  {t('common.view', 'Receipt')}
                                </Text>
                              </TouchableOpacity>
                            ) : null}

                            <TouchableOpacity
                              onPress={() => setPaymentToEdit(pay)}
                              style={styles.payActionBtn}
                            >
                              <Edit2 size={13} color={colors.primary} />
                              <Text style={[styles.payActionBtnText, { color: colors.primary }]}>
                                {t('common.edit', 'Edit')}
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              onPress={() => handleReversePayment(pay)}
                              style={styles.payActionBtn}
                            >
                              <RotateCcw size={13} color="#F59E0B" />
                              <Text style={[styles.payActionBtnText, { color: "#F59E0B" }]}>
                                {t('finance.purchases.reversePayment', 'Reverse')}
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              onPress={() => handleVoidPayment(pay)}
                              style={styles.payActionBtn}
                            >
                              <Ban size={13} color="#EF4444" />
                              <Text style={[styles.payActionBtnText, { color: "#EF4444" }]}>
                                {t('finance.purchases.voidPayment', 'Void')}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    );
                  })
                )}
              </View>
            </ScrollView>

            {/* Sticky Bottom Quick Actions (Part 2) */}
            <View
              style={[
                styles.stickyFooterRow,
                {
                  borderTopColor: colors.borderSubtle,
                  backgroundColor: isDarkMode ? '#0F1E2E' : colors.surface,
                  paddingBottom: Math.max(14, insets.bottom + 8),
                },
              ]}
            >
              <TouchableOpacity
                onPress={handlePromptRefund}
                style={[styles.refundBtn, { borderColor: '#EC4899' }]}
              >
                <Text style={[styles.refundBtnText, { color: '#EC4899', fontFamily: typography.fontFamily.semiBold }]}>
                  {t('finance.purchases.recordRefund', 'Record Refund')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  onClose();
                  onAddPayment(purchase);
                }}
                style={[styles.addPayBtn, { backgroundColor: colors.primary }]}
              >
                <CreditCard size={16} color="#FFF" />
                <Text style={[styles.addPayBtnText, { fontFamily: typography.fontFamily.bold }]}>
                  {t('finance.purchases.addPayment', 'Add Payment')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Payment Sub-Modal */}
      {paymentToEdit && (
        <EditPaymentModal
          visible={!!paymentToEdit}
          onClose={() => setPaymentToEdit(null)}
          payment={paymentToEdit}
          purchase={purchase}
          onSuccess={() => setPaymentToEdit(null)}
        />
      )}
    </>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '92%',
    paddingHorizontal: 16,
    paddingTop: 16,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  stickyFooterRow: {
    flexDirection: 'row',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    flexShrink: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
  },
  dateText: {
    fontSize: 12,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  summaryCard: {
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  summaryItem: {
    width: '48%',
    marginBottom: 8,
  },
  summaryLabel: {
    fontSize: 11,
  },
  summaryVal: {
    fontSize: 13,
    marginTop: 2,
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  highlightRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  highlightCol: {
    flex: 1,
  },
  highlightLabel: {
    fontSize: 11,
  },
  paidAmount: {
    fontSize: 15,
    marginTop: 2,
  },
  refundAmount: {
    fontSize: 15,
    marginTop: 2,
  },
  outstandingAmount: {
    fontSize: 16,
    marginTop: 2,
  },
  sectionWrap: {
    marginBottom: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
  },
  itemsTable: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 10,
  },
  itemName: {
    fontSize: 13,
  },
  itemSub: {
    fontSize: 11,
    marginTop: 2,
  },
  itemSubtotal: {
    fontSize: 13,
  },
  emptyPaymentsBox: {
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyPaymentsText: {
    fontSize: 12,
  },
  paymentCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  paymentCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  paymentMethodRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  paymentMethodBadge: {
    fontSize: 12,
    fontWeight: '700',
  },
  paymentDate: {
    fontSize: 12,
  },
  paymentRef: {
    fontSize: 11,
    marginTop: 2,
  },
  paymentNotes: {
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 2,
  },
  reversalNotice: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  paymentAmountCol: {
    alignItems: 'flex-end',
  },
  paymentAmountText: {
    fontSize: 15,
  },
  payStatusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
  },
  payStatusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  paymentActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingTop: 8,
    gap: 16,
  },
  payActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  payActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bottomButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  refundBtn: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refundBtnText: {
    fontSize: 14,
  },
  addPayBtn: {
    flex: 1.5,
    height: 46,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addPayBtnText: {
    color: '#FFF',
    fontSize: 15,
  },
  payReceiptBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
    alignSelf: 'flex-start',
    backgroundColor: '#3B82F615',
  },
  payReceiptBadgeText: {
    fontSize: 11,
    fontWeight: '500',
  },
});
