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
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useFinanceStore } from '../../store/useFinanceStore';
import {
  FinanceReminder,
  SnoozeOption,
  ReminderStatus,
} from '../../types/finance';
import { normalizeReminderType } from '../../services/finance/financeMappers';
import { formatCurrency } from '../../utils/currencyUtils';
import {
  formatRelativeDueDate,
  getEffectiveReminderStatus,
  hasConfiguredTime,
  formatExactReminderTime,
} from '../../utils/reminderDateUtils';
import {
  X,
  Bell,
  Clock,
  Calendar,
  Repeat,
  User,
  ShoppingBag,
  CheckCircle,
  RotateCcw,
  Edit2,
  Trash2,
  ArrowDownLeft,
  ArrowUpRight,
  DollarSign,
  Ban,
} from 'lucide-react-native';

export interface ReminderDetailsModalProps {
  visible: boolean;
  onClose: () => void;
  reminder: FinanceReminder | null;
  onEdit: (reminder: FinanceReminder) => void;
  onRecordReceivePayment?: (reminder: FinanceReminder) => void;
  onRecordGivePayment?: (reminder: FinanceReminder) => void;
  onRecordExpense?: (reminder: FinanceReminder) => void;
  onOpenPurchase?: (purchaseId: string) => void;
  onOpenPersonLedger?: (personId: string) => void;
}

export const ReminderDetailsModal: React.FC<ReminderDetailsModalProps> = ({
  visible,
  onClose,
  reminder,
  onEdit,
  onRecordReceivePayment,
  onRecordGivePayment,
  onRecordExpense,
  onOpenPurchase,
  onOpenPersonLedger,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t, i18n } = useTranslation();
  const {
    people,
    purchases,
    completeReminder,
    snoozeReminder,
    cancelReminder,
    deleteReminder,
  } = useFinanceStore();

  const [isSnoozeModalVisible, setIsSnoozeModalVisible] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!reminder) return null;

  let normalizedType: string;
  try {
    normalizedType = normalizeReminderType(reminder.type);
  } catch {
    normalizedType = 'custom';
  }

  const isReceivableType =
    normalizedType === 'money_collection' ||
    reminder.type === 'collect_money' ||
    reminder.type === 'income_reminder';

  const isPayablePersonType =
    normalizedType === 'payment_due' ||
    reminder.type === 'pay_person' ||
    reminder.type === 'loan_repayment';

  const isPurchaseType =
    normalizedType === 'purchase_followup' ||
    reminder.type === 'purchase_payment';

  const isBillType =
    normalizedType === 'bill_payment' ||
    reminder.type === 'expense_reminder';

  const isPersonRelated = isReceivableType || isPayablePersonType;

  const getReminderTypeLabel = (rawType: string) => {
    try {
      const norm = normalizeReminderType(rawType);
      switch (norm) {
        case 'payment_due':
          return t('finance.reminders.types.pay_person', 'Payment Due');
        case 'money_collection':
          return t('finance.reminders.types.collect_money', 'Money Collection');
        case 'bill_payment':
          return t('finance.reminders.types.bill_payment', 'Bill Payment');
        case 'purchase_followup':
          return t('finance.reminders.types.purchase_payment', 'Purchase Follow-up');
        case 'custom':
        default:
          return t('finance.reminders.types.custom', 'Custom Reminder');
      }
    } catch {
      return t('finance.reminders.types.custom', 'Custom Reminder');
    }
  };

  const effectiveStatus: ReminderStatus = getEffectiveReminderStatus(reminder);
  const relativeDate = formatRelativeDueDate(reminder.dueDate);
  const linkedPerson = reminder.personId
    ? people.find((p) => p.id === reminder.personId)
    : null;
  const linkedPurchase = reminder.purchaseId
    ? purchases.find((pur) => pur.id === reminder.purchaseId)
    : null;

  const getStatusColor = (status: ReminderStatus) => {
    switch (status) {
      case 'completed':
        return '#10B981';
      case 'overdue':
        return '#EF4444';
      case 'snoozed':
        return '#F59E0B';
      case 'cancelled':
        return colors.textDisabled;
      case 'upcoming':
      default:
        return colors.primary;
    }
  };

  const handleMarkCompleted = async () => {
    // If it's a bill or expense reminder, ask user if they want to create an expense transaction
    if (isBillType) {
      Alert.alert(
        t('finance.reminders.recordExpenseTitle', 'Record Expense?'),
        t(
          'finance.reminders.recordExpensePrompt',
          'Would you like to record an Expense transaction for this payment, or only mark the reminder as completed?'
        ),
        [
          {
            text: t('common.cancel', 'Cancel'),
            style: 'cancel',
          },
          {
            text: t('finance.reminders.markCompletedOnly', 'Mark Completed Only'),
            onPress: async () => {
              setIsProcessing(true);
              try {
                await completeReminder(reminder.id);
                onClose();
              } catch (err: any) {
                Alert.alert(t('common.error', 'Error'), err?.message);
              } finally {
                setIsProcessing(false);
              }
            },
          },
          {
            text: t('finance.reminders.recordExpense', 'Record Expense'),
            onPress: () => {
              onClose();
              onRecordExpense?.(reminder);
            },
          },
        ]
      );
      return;
    }

    setIsProcessing(true);
    try {
      await completeReminder(reminder.id);
      onClose();
    } catch (err: any) {
      Alert.alert(t('common.error', 'Error'), err?.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSnooze = async (option: SnoozeOption) => {
    setIsProcessing(true);
    try {
      await snoozeReminder(reminder.id, option);
      setIsSnoozeModalVisible(false);
      onClose();
    } catch (err: any) {
      Alert.alert(t('common.error', 'Error'), err?.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancelReminder = () => {
    Alert.alert(
      t('finance.reminders.cancelReminderTitle', 'Cancel Reminder?'),
      t(
        'finance.reminders.cancelReminderConfirm',
        'Are you sure you want to cancel this reminder? It will no longer send notifications.'
      ),
      [
        { text: t('common.no', 'No'), style: 'cancel' },
        {
          text: t('common.yesCancel', 'Yes, Cancel'),
          style: 'destructive',
          onPress: async () => {
            setIsProcessing(true);
            try {
              await cancelReminder(reminder.id);
              onClose();
            } catch (err: any) {
              Alert.alert(t('common.error', 'Error'), err?.message);
            } finally {
              setIsProcessing(false);
            }
          },
        },
      ]
    );
  };

  const handleDeleteReminder = () => {
    Alert.alert(
      t('finance.reminders.deleteReminderTitle', 'Delete Reminder?'),
      t(
        'finance.reminders.deleteReminderConfirm',
        'Are you sure you want to permanently delete this reminder?'
      ),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.delete', 'Delete'),
          style: 'destructive',
          onPress: async () => {
            setIsProcessing(true);
            try {
              await deleteReminder(reminder.id);
              onClose();
            } catch (err: any) {
              Alert.alert(t('common.error', 'Error'), err?.message);
            } finally {
              setIsProcessing(false);
            }
          },
        },
      ]
    );
  };

  const statusColor = getStatusColor(effectiveStatus);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.modalContent,
            { backgroundColor: isDarkMode ? '#102B40' : colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.borderSubtle }]}>
            <View style={styles.headerTitleRow}>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: statusColor + '20', borderColor: statusColor },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: statusColor, fontFamily: typography.fontFamily.bold }]}>
                  {effectiveStatus.toUpperCase()}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  onEdit(reminder);
                }}
                style={styles.iconButton}
              >
                <Edit2 size={18} color={colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDeleteReminder} style={styles.iconButton}>
                <Trash2 size={18} color="#EF4444" />
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={[styles.iconButton, { marginLeft: 8 }]}>
                <X size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {/* Title & Amount Card */}
            <View style={[styles.card, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.titleText, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
                {reminder.title}
              </Text>

              {reminder.amount ? (
                <Text style={[styles.amountText, { color: colors.primary, fontFamily: typography.fontFamily.bold }]}>
                  {formatCurrency(reminder.amount, reminder.currencyCode || 'INR')}
                </Text>
              ) : null}

              <View style={styles.metaRow}>
                <View style={[styles.tag, { backgroundColor: isDarkMode ? '#0A2031' : colors.surface, borderColor: colors.borderSubtle }]}>
                  <Text style={[styles.tagText, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                    {getReminderTypeLabel(reminder.type)}
                  </Text>
                </View>

                {reminder.repeatFrequency && reminder.repeatFrequency !== 'none' && (
                  <View style={[styles.tag, { backgroundColor: isDarkMode ? '#0A2031' : colors.surface, borderColor: colors.borderSubtle, marginLeft: 6 }]}>
                    <Repeat size={12} color={colors.textSecondary} style={{ marginRight: 4 }} />
                    <Text style={[styles.tagText, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                      {reminder.repeatFrequency.toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* Timing Card */}
            <View style={[styles.card, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle, marginTop: 12 }]}>
              <View style={styles.detailRow}>
                <Calendar size={18} color={colors.primary} style={{ marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.detailLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                    {t('finance.reminders.dueDate', 'Due Date')}
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                    {new Date(reminder.dueDate).toLocaleDateString(undefined, {
                      weekday: 'short',
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </Text>
                </View>
                <View
                  style={[
                    styles.relativeBadge,
                    {
                      backgroundColor: relativeDate.isOverdue
                        ? '#EF444420'
                        : relativeDate.isToday
                        ? '#F59E0B20'
                        : colors.primary + '15',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.relativeBadgeText,
                      {
                        color: relativeDate.isOverdue
                          ? '#EF4444'
                          : relativeDate.isToday
                          ? '#F59E0B'
                          : colors.primary,
                        fontFamily: typography.fontFamily.bold,
                      },
                    ]}
                  >
                    {relativeDate.label}
                  </Text>
                </View>
              </View>

              <View style={[styles.detailRow, { marginTop: 12 }]}>
                <Clock size={18} color={colors.primary} style={{ marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.detailLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                    {t('finance.reminders.reminderTime', 'Reminder Time')}
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                    {hasConfiguredTime(reminder.reminderTime, reminder.dueDate)
                      ? formatExactReminderTime(reminder.reminderTime || reminder.dueDate, i18n.language)
                      : t('finance.reminders.timeNotSet', 'Time not set')}
                  </Text>
                </View>
                <View style={styles.notifBadge}>
                  <Bell
                    size={14}
                    color={reminder.isNotificationEnabled ? colors.primary : colors.textDisabled}
                    style={{ marginRight: 4 }}
                  />
                  <Text
                    style={[
                      styles.notifBadgeText,
                      {
                        color: reminder.isNotificationEnabled ? colors.primary : colors.textDisabled,
                        fontFamily: typography.fontFamily.medium,
                      },
                    ]}
                  >
                    {reminder.isNotificationEnabled ? 'Alert Active' : 'Off'}
                  </Text>
                </View>
              </View>

              {effectiveStatus === 'snoozed' && reminder.snoozedUntil && (
                <View style={[styles.snoozeNotice, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B40' }]}>
                  <RotateCcw size={16} color="#F59E0B" style={{ marginRight: 8 }} />
                  <Text style={[styles.snoozeNoticeText, { color: '#B45309', fontFamily: typography.fontFamily.medium }]}>
                    {t('finance.reminders.snoozedUntil', 'Snoozed until')}{' '}
                    {new Date(reminder.snoozedUntil).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
              )}
            </View>

            {/* Linked Entities */}
            {(linkedPerson || linkedPurchase) && (
              <View style={[styles.card, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle, marginTop: 12 }]}>
                {linkedPerson && (
                  <TouchableOpacity
                    style={styles.detailRow}
                    onPress={() => onOpenPersonLedger?.(linkedPerson.id)}
                  >
                    <User size={18} color={colors.primary} style={{ marginRight: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.detailLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                        {t('finance.people.person', 'Linked Person')}
                      </Text>
                      <Text style={[styles.detailValue, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                        {linkedPerson.name} ({linkedPerson.role})
                      </Text>
                    </View>
                    <Text style={[styles.linkActionText, { color: colors.primary, fontFamily: typography.fontFamily.semiBold }]}>
                      {t('finance.people.viewLedger', 'View Ledger >')}
                    </Text>
                  </TouchableOpacity>
                )}

                {linkedPurchase && (
                  <TouchableOpacity
                    style={[styles.detailRow, { marginTop: linkedPerson ? 12 : 0 }]}
                    onPress={() => onOpenPurchase?.(linkedPurchase.id)}
                  >
                    <ShoppingBag size={18} color={colors.primary} style={{ marginRight: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.detailLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                        {t('finance.purchases.purchase', 'Linked Purchase')}
                      </Text>
                      <Text style={[styles.detailValue, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                        {linkedPurchase.title}
                      </Text>
                    </View>
                    <Text style={[styles.linkActionText, { color: colors.primary, fontFamily: typography.fontFamily.semiBold }]}>
                      {t('finance.purchases.viewDetails', 'View >')}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Notes */}
            {reminder.description ? (
              <View style={[styles.card, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle, marginTop: 12 }]}>
                <Text style={[styles.detailLabel, { color: colors.textSecondary, marginBottom: 4, fontFamily: typography.fontFamily.medium }]}>
                  {t('finance.notes', 'Notes & Details')}
                </Text>
                <Text style={[styles.detailValue, { color: colors.text, fontFamily: typography.fontFamily.regular }]}>
                  {reminder.description}
                </Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Action Footer */}
          {effectiveStatus !== 'completed' && effectiveStatus !== 'cancelled' && (
            <View style={[styles.footer, { borderTopColor: colors.borderSubtle }]}>
              {/* Type-Specific Action Shortcuts */}
              {isReceivableType && (
                <TouchableOpacity
                  style={[styles.actionButton, { backgroundColor: '#10B981' }]}
                  onPress={() => {
                    onClose();
                    onRecordReceivePayment?.(reminder);
                  }}
                  disabled={isProcessing}
                >
                  <ArrowDownLeft size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={[styles.actionBtnText, { color: '#FFFFFF', fontFamily: typography.fontFamily.bold }]}>
                    {t('finance.reminders.recordReceived', 'Record Payment Received')}
                  </Text>
                </TouchableOpacity>
              )}

              {isPayablePersonType && (
                <TouchableOpacity
                  style={[styles.actionButton, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    onClose();
                    onRecordGivePayment?.(reminder);
                  }}
                  disabled={isProcessing}
                >
                  <ArrowUpRight size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={[styles.actionBtnText, { color: '#FFFFFF', fontFamily: typography.fontFamily.bold }]}>
                    {t('finance.reminders.recordPayment', 'Record Payment')}
                  </Text>
                </TouchableOpacity>
              )}

              {isPurchaseType && linkedPurchase && (
                <TouchableOpacity
                  style={[styles.actionButton, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    onClose();
                    onOpenPurchase?.(linkedPurchase.id);
                  }}
                  disabled={isProcessing}
                >
                  <DollarSign size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={[styles.actionBtnText, { color: '#FFFFFF', fontFamily: typography.fontFamily.bold }]}>
                    {t('finance.purchases.payPurchase', 'Pay Purchase')}
                  </Text>
                </TouchableOpacity>
              )}

              {/* General Complete / Mark Paid */}
              <TouchableOpacity
                style={[
                  styles.actionButton,
                  {
                    backgroundColor: isPersonRelated
                      ? isDarkMode
                        ? '#132A3E'
                        : colors.surfaceElevated
                      : '#10B981',
                    borderWidth: isPersonRelated ? 1 : 0,
                    borderColor: colors.borderSubtle,
                  },
                ]}
                onPress={handleMarkCompleted}
                disabled={isProcessing}
              >
                <CheckCircle
                  size={18}
                  color={isPersonRelated ? colors.text : '#FFFFFF'}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.actionBtnText,
                    {
                      color: isPersonRelated ? colors.text : '#FFFFFF',
                      fontFamily: typography.fontFamily.bold,
                    },
                  ]}
                >
                  {isBillType
                    ? t('finance.reminders.markPaid', 'Mark Paid')
                    : t('finance.reminders.complete', 'Mark Completed')}
                </Text>
              </TouchableOpacity>

              {/* Secondary Buttons: Snooze & Cancel */}
              <View style={styles.secondaryRow}>
                <TouchableOpacity
                  style={[styles.secondaryButton, { borderColor: colors.borderSubtle, backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated }]}
                  onPress={() => setIsSnoozeModalVisible(true)}
                  disabled={isProcessing}
                >
                  <RotateCcw size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
                  <Text style={[styles.secondaryBtnText, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                    {t('finance.reminders.snooze', 'Snooze')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.secondaryButton, { borderColor: colors.borderSubtle, backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated }]}
                  onPress={handleCancelReminder}
                  disabled={isProcessing}
                >
                  <Ban size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
                  <Text style={[styles.secondaryBtnText, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                    {t('common.cancel', 'Cancel')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Snooze Sub-Modal */}
          <Modal
            visible={isSnoozeModalVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setIsSnoozeModalVisible(false)}
          >
            <View style={styles.subModalOverlay}>
              <View
                style={[
                  styles.snoozeMenu,
                  { backgroundColor: isDarkMode ? '#102B40' : colors.surface, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={styles.snoozeHeader}>
                  <Text style={[styles.snoozeHeaderTitle, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
                    {t('finance.reminders.snoozeOptions', 'Snooze Reminder')}
                  </Text>
                  <TouchableOpacity onPress={() => setIsSnoozeModalVisible(false)}>
                    <X size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[styles.snoozeOption, { borderBottomColor: colors.borderSubtle }]}
                  onPress={() => handleSnooze('1_hour')}
                >
                  <Clock size={18} color={colors.primary} style={{ marginRight: 12 }} />
                  <Text style={[styles.snoozeOptionText, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                    {t('finance.reminders.snooze1Hour', '1 Hour')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.snoozeOption, { borderBottomColor: colors.borderSubtle }]}
                  onPress={() => handleSnooze('tomorrow')}
                >
                  <Calendar size={18} color={colors.primary} style={{ marginRight: 12 }} />
                  <Text style={[styles.snoozeOptionText, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                    {t('finance.reminders.snoozeTomorrow', 'Tomorrow (24 hours)')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.snoozeOption, { borderBottomColor: colors.borderSubtle }]}
                  onPress={() => handleSnooze('3_days')}
                >
                  <Calendar size={18} color={colors.primary} style={{ marginRight: 12 }} />
                  <Text style={[styles.snoozeOptionText, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                    {t('finance.reminders.snooze3Days', '3 Days')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.snoozeOption}
                  onPress={() => handleSnooze('1_week')}
                >
                  <Repeat size={18} color={colors.primary} style={{ marginRight: 12 }} />
                  <Text style={[styles.snoozeOptionText, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                    {t('finance.reminders.snooze1Week', '1 Week')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 0,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    padding: 6,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 12,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 20,
    paddingBottom: 24,
  },
  card: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  titleText: {
    fontSize: 18,
  },
  amountText: {
    fontSize: 22,
    marginTop: 6,
  },
  metaRow: {
    flexDirection: 'row',
    marginTop: 10,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  tagText: {
    fontSize: 11,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: 11,
  },
  detailValue: {
    fontSize: 14,
    marginTop: 1,
  },
  relativeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  relativeBadgeText: {
    fontSize: 11,
  },
  notifBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  notifBadgeText: {
    fontSize: 12,
  },
  snoozeNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 12,
  },
  snoozeNoticeText: {
    fontSize: 12,
    flex: 1,
  },
  linkActionText: {
    fontSize: 12,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    gap: 10,
  },
  actionButton: {
    height: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 14,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 12,
  },
  subModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  snoozeMenu: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  snoozeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  snoozeHeaderTitle: {
    fontSize: 16,
  },
  snoozeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  snoozeOptionText: {
    fontSize: 14,
  },
});

export default ReminderDetailsModal;
