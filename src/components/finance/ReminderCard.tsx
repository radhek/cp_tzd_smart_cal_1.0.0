import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import {
  FinanceReminder,
  FinancePerson,
  FinancePurchase,
  ReminderType,
  RepeatFrequency,
} from '../../types/finance';
import { normalizeReminderType } from '../../services/finance/financeMappers';
import { formatCurrency } from '../../utils/currencyUtils';
import {
  getReminderDisplayStatus,
  formatExactDueDate,
  formatExactReminderTime,
  hasConfiguredTime,
  ReminderDisplayStatus,
} from '../../utils/reminderDateUtils';
import {
  Bell,
  Clock,
  Calendar,
  Repeat,
  User,
  ShoppingBag,
  FileText,
  ArrowUpRight,
  ArrowDownLeft,
  Check,
} from 'lucide-react-native';

export interface ReminderCardProps {
  reminder: FinanceReminder;
  linkedPerson?: FinancePerson | null;
  linkedPurchase?: FinancePurchase | null;
  onPress: (reminder: FinanceReminder) => void;
  onComplete?: (reminder: FinanceReminder) => void;
  referenceTime?: number;
}

function getReminderIcon(type: ReminderType, color: string) {
  let norm = 'custom';
  try {
    norm = normalizeReminderType(type);
  } catch {
    norm = 'custom';
  }

  const size = 18;
  switch (norm) {
    case 'payment_due':
      return <ArrowUpRight size={size} color={color} />;
    case 'money_collection':
      return <ArrowDownLeft size={size} color={color} />;
    case 'bill_payment':
      return <FileText size={size} color={color} />;
    case 'purchase_followup':
      return <ShoppingBag size={size} color={color} />;
    case 'custom':
    default:
      return <Bell size={size} color={color} />;
  }
}

function getStatusTheme(status: ReminderDisplayStatus, themeColors: any, isDarkMode: boolean) {
  switch (status) {
    case 'completed':
      return {
        text: '#10B981',
        bg: isDarkMode ? '#064E3B35' : '#ECFDF5',
        border: isDarkMode ? '#05966950' : '#A7F3D0',
        badgeBg: isDarkMode ? '#064E3B60' : '#D1FAE5',
      };
    case 'overdue':
      return {
        text: '#EF4444',
        bg: isDarkMode ? '#450A0A30' : '#FEF2F2',
        border: isDarkMode ? '#DC262650' : '#FECACA',
        badgeBg: isDarkMode ? '#450A0A50' : '#FEE2E2',
      };
    case 'due_today':
      return {
        text: isDarkMode ? '#FBBF24' : '#D97706',
        bg: isDarkMode ? '#451A0330' : '#FFFBEB',
        border: isDarkMode ? '#D9770650' : '#FDE68A',
        badgeBg: isDarkMode ? '#451A0350' : '#FEF3C7',
      };
    case 'snoozed':
      return {
        text: isDarkMode ? '#C084FC' : '#8B5CF6',
        bg: isDarkMode ? '#3B076430' : '#FAF5FF',
        border: isDarkMode ? '#8B5CF650' : '#E9D5FF',
        badgeBg: isDarkMode ? '#3B076450' : '#F3E8FF',
      };
    case 'cancelled':
      return {
        text: themeColors.textDisabled,
        bg: isDarkMode ? '#1E293B30' : '#F3F4F6',
        border: isDarkMode ? '#334155' : '#E5E7EB',
        badgeBg: isDarkMode ? '#1E293B50' : '#E5E7EB',
      };
    case 'upcoming':
    default:
      return {
        text: themeColors.primary,
        bg: isDarkMode ? '#0C2D4840' : '#EFF6FF',
        border: isDarkMode ? '#0066EE50' : '#BFDBFE',
        badgeBg: isDarkMode ? '#0C2D4870' : '#DBEAFE',
      };
  }
}

function getStatusLabel(status: ReminderDisplayStatus, t: any): string {
  switch (status) {
    case 'completed':
      return t('finance.reminders.completed', 'Completed');
    case 'cancelled':
      return t('finance.reminders.cancelled', 'Cancelled');
    case 'snoozed':
      return t('finance.reminders.snoozed', 'Snoozed');
    case 'overdue':
      return t('finance.reminders.overdue', 'Overdue');
    case 'due_today':
      return t('finance.reminders.dueToday', 'Due Today');
    case 'upcoming':
    default:
      return t('finance.reminders.upcoming', 'Upcoming');
  }
}

function getTypeLabel(type: ReminderType, t: any): string {
  try {
    const norm = normalizeReminderType(type);
    switch (norm) {
      case 'payment_due':
        return t('finance.reminders.types.payment_due', 'Payment Due');
      case 'money_collection':
        return t('finance.reminders.types.money_collection', 'Money Collection');
      case 'bill_payment':
        return t('finance.reminders.types.bill_payment', 'Bill Payment');
      case 'purchase_followup':
        return t('finance.reminders.types.purchase_followup', 'Purchase Follow-up');
      case 'custom':
      default:
        return t('finance.reminders.types.custom', 'Custom Reminder');
    }
  } catch {
    return t('finance.reminders.types.custom', 'Custom Reminder');
  }
}

function getRecurrenceLabel(
  frequency: RepeatFrequency | undefined,
  customDays: number | null | undefined,
  t: any
): string | null {
  if (!frequency || frequency === 'none') return null;
  switch (frequency) {
    case 'daily':
      return t('finance.reminders.repeat.daily', 'Daily');
    case 'weekly':
      return t('finance.reminders.repeat.weekly', 'Weekly');
    case 'monthly':
      return t('finance.reminders.repeat.monthly', 'Monthly');
    case 'yearly':
      return t('finance.reminders.repeat.yearly', 'Yearly');
    case 'custom':
      return customDays
        ? `${customDays} ${t('finance.reminders.days', 'days')}`
        : t('finance.reminders.repeat.custom', 'Custom Interval');
    default:
      return null;
  }
}

export const ReminderCard: React.FC<ReminderCardProps> = ({
  reminder,
  linkedPerson,
  linkedPurchase,
  onPress,
  onComplete,
  referenceTime,
}) => {
  const { colors, typography, shadows, isDarkMode } = useAppTheme();
  const { t, i18n } = useTranslation();
  const [fallbackNow] = React.useState(() => Date.now());
  const now = referenceTime ?? fallbackNow;
  const displayStatus = getReminderDisplayStatus(reminder, now);
  const statusTheme = getStatusTheme(displayStatus, colors, isDarkMode);

  const isCompleted = displayStatus === 'completed';
  const isOverdue = displayStatus === 'overdue';

  const typeLabel = getTypeLabel(reminder.type, t);
  const recurrenceLabel = getRecurrenceLabel(
    reminder.repeatFrequency,
    reminder.customIntervalDays,
    t
  );

  const exactDueDate = formatExactDueDate(reminder.dueDate, i18n.language);
  const timeIsConfigured = hasConfiguredTime(reminder.reminderTime, reminder.dueDate);
  const exactTimeText = timeIsConfigured
    ? formatExactReminderTime(reminder.reminderTime || reminder.dueDate, i18n.language)
    : t('finance.reminders.timeNotSet', 'Time not set');

  const hasNotes = Boolean(reminder.description && reminder.description.trim().length > 0);
  const hasLinkedInfo = Boolean(linkedPerson || linkedPurchase || hasNotes);

  const hasAmount = reminder.amount !== null && reminder.amount !== undefined && reminder.amount > 0;

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => onPress(reminder)}
      style={[
        styles.cardContainer,
        {
          backgroundColor: isDarkMode ? '#102B40' : colors.surface,
          borderColor: isOverdue ? '#EF444455' : colors.borderSubtle,
          opacity: isCompleted ? 0.72 : 1,
        },
        shadows.sm,
      ]}
    >
      {/* 1. PRIMARY ROW */}
      <View style={styles.primaryRow}>
        {/* Left: Type Icon Box */}
        <View
          style={[
            styles.iconBox,
            {
              backgroundColor: statusTheme.bg,
              borderColor: statusTheme.border,
            },
          ]}
        >
          {getReminderIcon(reminder.type, statusTheme.text)}
        </View>

        {/* Center: Title & Secondary Subtitle */}
        <View style={styles.titleWrap}>
          <Text
            numberOfLines={2}
            style={[
              styles.titleText,
              {
                color: colors.text,
                fontFamily: typography.fontFamily.semiBold,
                textDecorationLine: isCompleted ? 'line-through' : 'none',
              },
            ]}
          >
            {reminder.title}
          </Text>

          {/* Secondary Information: Type & Recurrence badge */}
          <View style={styles.secondaryRow}>
            <Text
              numberOfLines={1}
              style={[
                styles.typeLabelText,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {typeLabel}
            </Text>

            {recurrenceLabel && (
              <View
                style={[
                  styles.recurrenceChip,
                  {
                    backgroundColor: isDarkMode ? '#163957' : '#F1F5F9',
                    borderColor: colors.borderSubtle,
                  },
                ]}
              >
                <Repeat size={10} color={colors.textSecondary} style={{ marginRight: 3 }} />
                <Text
                  style={[
                    styles.recurrenceText,
                    { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                  ]}
                >
                  {recurrenceLabel}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Right: Amount & Status Badge */}
        <View style={styles.primaryRightCol}>
          {hasAmount && (
            <Text
              style={[
                styles.amountText,
                { color: colors.text, fontFamily: typography.fontFamily.bold },
              ]}
            >
              {formatCurrency(reminder.amount!, reminder.currencyCode)}
            </Text>
          )}

          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: statusTheme.badgeBg,
                borderColor: statusTheme.border,
              },
            ]}
          >
            <Text
              style={[
                styles.statusBadgeText,
                {
                  color: statusTheme.text,
                  fontFamily: typography.fontFamily.semiBold,
                },
              ]}
            >
              {getStatusLabel(displayStatus, t)}
            </Text>
          </View>
        </View>
      </View>

      {/* 2. SCHEDULE BAR */}
      <View
        style={[
          styles.scheduleBar,
          {
            backgroundColor: isDarkMode ? '#0B2233' : '#F8FAFD',
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        {/* Exact Due Date */}
        <View style={styles.scheduleItem}>
          <Calendar size={13} color={colors.textSecondary} style={{ marginRight: 5 }} />
          <Text
            style={[
              styles.scheduleDateText,
              { color: colors.text, fontFamily: typography.fontFamily.medium },
            ]}
          >
            {exactDueDate}
          </Text>
        </View>

        {/* Visually Prominent Scheduled Time */}
        <View
          style={[
            styles.timePill,
            timeIsConfigured
              ? {
                  backgroundColor: isOverdue
                    ? (isDarkMode ? '#450A0A50' : '#FEE2E2')
                    : (isDarkMode ? '#163957' : '#EFF6FF'),
                  borderColor: isOverdue ? '#EF444450' : (isDarkMode ? '#2563EB60' : '#BFDBFE'),
                }
              : {
                  backgroundColor: isDarkMode ? '#14293D' : '#F1F5F9',
                  borderColor: colors.borderSubtle,
                },
          ]}
        >
          <Clock
            size={13}
            color={
              timeIsConfigured
                ? (isOverdue ? '#EF4444' : (isDarkMode ? '#60A5FA' : '#1D4ED8'))
                : colors.textDisabled
            }
            style={{ marginRight: 4 }}
          />
          <Text
            style={[
              styles.timePillText,
              {
                fontFamily: timeIsConfigured
                  ? typography.fontFamily.bold
                  : typography.fontFamily.medium,
                color: timeIsConfigured
                  ? (isOverdue ? '#EF4444' : (isDarkMode ? '#60A5FA' : '#1D4ED8'))
                  : colors.textDisabled,
              },
            ]}
          >
            {exactTimeText}
          </Text>
        </View>
      </View>

      {/* 3. LINKED INFORMATION (Person, Purchase, Notes) */}
      {hasLinkedInfo && (
        <View
          style={[
            styles.linkedSection,
            { borderTopColor: isDarkMode ? '#14344E' : colors.borderSubtle },
          ]}
        >
          {/* Linked Contact */}
          {linkedPerson && (
            <View style={styles.linkedRow}>
              <User size={12} color={colors.textSecondary} style={{ marginRight: 5 }} />
              <Text
                numberOfLines={1}
                style={[
                  styles.linkedText,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                ]}
              >
                <Text style={{ fontFamily: typography.fontFamily.semiBold, color: colors.text }}>
                  {linkedPerson.name}
                </Text>
              </Text>
            </View>
          )}

          {/* Linked Purchase */}
          {linkedPurchase && (
            <View style={styles.linkedRow}>
              <ShoppingBag size={12} color={colors.textSecondary} style={{ marginRight: 5 }} />
              <Text
                numberOfLines={1}
                style={[
                  styles.linkedText,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                ]}
              >
                <Text style={{ fontFamily: typography.fontFamily.semiBold, color: colors.text }}>
                  {linkedPurchase.title}
                </Text>
              </Text>
            </View>
          )}

          {/* Notes Preview */}
          {hasNotes && (
            <View style={styles.notesRow}>
              <FileText size={12} color={colors.textSecondary} style={{ marginRight: 5, marginTop: 2 }} />
              <Text
                numberOfLines={2}
                style={[
                  styles.notesText,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                ]}
              >
                {reminder.description}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* 4. QUICK COMPLETE ACTION */}
      {!isCompleted && onComplete && (
        <View style={styles.actionFooter}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => onComplete(reminder)}
            style={[
              styles.completeBtn,
              {
                backgroundColor: isDarkMode ? '#064E3B30' : '#ECFDF5',
                borderColor: isDarkMode ? '#05966950' : '#A7F3D0',
              },
            ]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Check size={14} color="#10B981" style={{ marginRight: 5 }} />
            <Text
              style={[
                styles.completeBtnText,
                { color: '#10B981', fontFamily: typography.fontFamily.semiBold },
              ]}
            >
              {t('finance.reminders.complete', 'Mark Completed')}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    marginBottom: 10,
  },
  primaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  titleWrap: {
    flex: 1,
    marginRight: 8,
  },
  titleText: {
    fontSize: 15,
    lineHeight: 20,
    marginBottom: 4,
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  typeLabelText: {
    fontSize: 12,
  },
  recurrenceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  recurrenceText: {
    fontSize: 11,
  },
  primaryRightCol: {
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    minWidth: 70,
  },
  amountText: {
    fontSize: 15,
    lineHeight: 20,
    marginBottom: 4,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadgeText: {
    fontSize: 11,
    textTransform: 'capitalize',
  },
  scheduleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 10,
  },
  scheduleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  scheduleDateText: {
    fontSize: 12,
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  timePillText: {
    fontSize: 12,
  },
  linkedSection: {
    marginTop: 9,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  linkedText: {
    fontSize: 12,
    flex: 1,
  },
  notesRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  notesText: {
    fontSize: 12,
    lineHeight: 16,
    flex: 1,
    fontStyle: 'italic',
  },
  actionFooter: {
    marginTop: 10,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    borderWidth: 1,
  },
  completeBtnText: {
    fontSize: 12,
  },
});
