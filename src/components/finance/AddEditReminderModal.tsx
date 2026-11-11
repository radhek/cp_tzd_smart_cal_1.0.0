import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Switch,
  Alert,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useFinanceStore } from '../../store/useFinanceStore';
import {
  FinanceReminder,
  ReminderType,
  RepeatFrequency,
  CurrencyCode,
  ReminderTypeOption,
  REMINDER_TYPES,
} from '../../types/finance';
import { normalizeReminderType } from '../../services/finance/financeMappers';
import {
  X,
  Check,
  Bell,
  Clock,
  Calendar,
  Repeat,
  User,
  ShoppingBag,
} from 'lucide-react-native';
import {
  formatDateInput,
  formatTimeInput,
  combineDateTime,
} from '../../utils/reminderDateUtils';
import { parseCurrencyInput, formatCurrencyAmountOnly } from '../../utils/currencyUtils';

export { ReminderTypeOption, REMINDER_TYPES };

export interface AddEditReminderModalProps {
  visible: boolean;
  onClose: () => void;
  projectId?: string | null;
  reminderToEdit?: FinanceReminder | null;
  defaultPersonId?: string | null;
  defaultPurchaseId?: string | null;
  defaultType?: ReminderType;
  onSuccess?: (reminder: FinanceReminder) => void;
}


const REPEAT_FREQUENCIES: { id: RepeatFrequency; labelKey: string }[] = [
  { id: 'none', labelKey: 'finance.reminders.repeat.none' },
  { id: 'daily', labelKey: 'finance.reminders.repeat.daily' },
  { id: 'weekly', labelKey: 'finance.reminders.repeat.weekly' },
  { id: 'monthly', labelKey: 'finance.reminders.repeat.monthly' },
  { id: 'yearly', labelKey: 'finance.reminders.repeat.yearly' },
  { id: 'custom', labelKey: 'finance.reminders.repeat.custom' },
];

const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD'];

interface AddEditReminderContentProps {
  projectId?: string | null;
  reminderToEdit?: FinanceReminder | null;
  defaultPersonId?: string | null;
  defaultPurchaseId?: string | null;
  defaultType?: ReminderType;
  onClose: () => void;
  onSuccess?: (reminder: FinanceReminder) => void;
}

const AddEditReminderContent: React.FC<AddEditReminderContentProps> = ({
  projectId = null,
  reminderToEdit,
  defaultPersonId = null,
  defaultPurchaseId = null,
  defaultType = 'bill_payment',
  onClose,
  onSuccess,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { people, purchases, createReminder, updateReminder } = useFinanceStore();

  const isEditing = !!reminderToEdit;
  const modalMaxHeight = Math.min(windowHeight * 0.90, windowHeight - insets.top - 16);

  // Form states initialized synchronously from props
  const [title, setTitle] = useState(reminderToEdit?.title || '');
  const [description, setDescription] = useState(reminderToEdit?.description || '');
  const [amountStr, setAmountStr] = useState(
    reminderToEdit?.amount ? formatCurrencyAmountOnly(reminderToEdit.amount) : ''
  );
  const [currency, setCurrency] = useState<CurrencyCode>(
    reminderToEdit?.currencyCode || 'INR'
  );
  const [type, setType] = useState<ReminderType>(
    reminderToEdit?.type || defaultType
  );
  const [repeatFrequency, setRepeatFrequency] = useState<RepeatFrequency>(
    reminderToEdit?.repeatFrequency || 'none'
  );
  const [customIntervalDays, setCustomIntervalDays] = useState(
    reminderToEdit?.customIntervalDays ? String(reminderToEdit.customIntervalDays) : '1'
  );
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(
    reminderToEdit ? (reminderToEdit.personId || null) : defaultPersonId
  );
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(
    reminderToEdit ? (reminderToEdit.purchaseId || null) : defaultPurchaseId
  );
  const [isNotificationEnabled, setIsNotificationEnabled] = useState(
    reminderToEdit ? reminderToEdit.isNotificationEnabled !== false : true
  );

  // Date and Time inputs
  const [dateStr, setDateStr] = useState(() => {
    if (reminderToEdit) {
      return formatDateInput(reminderToEdit.dueDate);
    }
    const d = new Date();
    d.setDate(d.getDate() + 1); // default tomorrow
    return formatDateInput(d.getTime());
  });
  const [timeStr, setTimeStr] = useState(() =>
    reminderToEdit
      ? formatTimeInput(reminderToEdit.reminderTime || reminderToEdit.dueDate)
      : '09:00'
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const handleQuickDateSelect = (daysFromNow: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysFromNow);
    setDateStr(formatDateInput(d.getTime()));
  };

  const handleEndOfMonthSelect = () => {
    const now = new Date();
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    setDateStr(formatDateInput(endOfMonth.getTime()));
  };

  const handleSelectType = (selectedId: ReminderType) => {
    const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
    if (isDev) {
      console.log('[AddEditReminderModal] Selected UI value:', selectedId);
    }
    setType(selectedId);
  };

  const isPillSelected = (rt: ReminderTypeOption): boolean => {
    if (type === rt.id) return true;
    try {
      const norm = normalizeReminderType(type);
      if (norm === rt.dbType) {
        const hasExactMatch = REMINDER_TYPES.some((opt) => opt.id === type);
        if (!hasExactMatch) {
          const firstMatching = REMINDER_TYPES.find((opt) => opt.dbType === norm);
          return firstMatching?.id === rt.id;
        }
      }
    } catch {
      return false;
    }
    return false;
  };

  const handleSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting) return;

    if (!title.trim()) {
      Alert.alert(
        t('common.error', 'Error'),
        t('finance.reminders.titleRequired', 'Please enter a reminder title.')
      );
      return;
    }

    const targetTimestamp = combineDateTime(dateStr, timeStr);
    if (!targetTimestamp || isNaN(targetTimestamp)) {
      Alert.alert(
        t('common.error', 'Error'),
        t('finance.reminders.invalidDate', 'Please enter a valid date in YYYY-MM-DD format.')
      );
      return;
    }

    const minorAmount = amountStr.trim() ? parseCurrencyInput(amountStr) : undefined;
    const customDays =
      repeatFrequency === 'custom' ? Math.max(1, parseInt(customIntervalDays, 10) || 1) : undefined;

    const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
    const formPayload = {
      projectId: projectId || null,
      title: title.trim(),
      description: description.trim(),
      amount: minorAmount,
      currencyCode: currency,
      dueDate: targetTimestamp,
      reminderTime: targetTimestamp,
      type,
      repeatFrequency,
      customIntervalDays: customDays,
      personId: selectedPersonId,
      purchaseId: selectedPurchaseId,
      isNotificationEnabled,
    };

    if (isDev) {
      console.log('[AddEditReminderModal] Reminder form payload:', formPayload);
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (isEditing && reminderToEdit) {
        const updated = await updateReminder(reminderToEdit.id, formPayload);
        if (updated) {
          onSuccess?.(updated);
        }
      } else {
        const created = await createReminder(formPayload);
        onSuccess?.(created);
      }
      onClose();
    } catch (err: any) {
      Alert.alert(
        t('common.error', 'Error'),
        err?.message || t('finance.reminders.saveFailed', 'Failed to save reminder.')
      );
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <View style={styles.modalOverlay}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoid}
      >
        <View
          style={[
            styles.modalContent,
            {
              height: modalMaxHeight,
              maxHeight: modalMaxHeight,
              backgroundColor: isDarkMode ? '#102B40' : colors.surface,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: colors.borderSubtle }]}>
          <View style={styles.headerTitleRow}>
            <Bell size={20} color={colors.primary} style={styles.headerIcon} />
            <Text style={[styles.headerTitle, { color: colors.text, fontFamily: typography.fontFamily.bold }]}>
              {isEditing
                ? t('finance.reminders.editReminder', 'Edit Reminder')
                : t('finance.reminders.addReminder', 'Add Reminder')}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            disabled={isSubmitting}
          >
            <X size={24} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.formScroll}
          contentContainerStyle={styles.formScrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Title */}
          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
              {t('finance.reminders.titleLabel', 'Reminder Title')} *
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                  color: colors.text,
                  borderColor: colors.borderSubtle,
                },
              ]}
              value={title}
              onChangeText={setTitle}
              placeholder={t('finance.reminders.titlePlaceholder', 'e.g., Office Rent, Electricity Bill, Collect from Rahul')}
              placeholderTextColor={colors.textDisabled}
              editable={!isSubmitting}
            />
          </View>

          {/* Reminder Type */}
          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
              {t('finance.reminders.type', 'Reminder Type')}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
              {REMINDER_TYPES.map((rt) => {
                const isSelected = isPillSelected(rt);
                return (
                  <TouchableOpacity
                    key={rt.id}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: isSelected
                          ? colors.primary
                          : isDarkMode
                          ? '#132A3E'
                          : colors.surfaceElevated,
                        borderColor: isSelected ? colors.primary : colors.borderSubtle,
                      },
                    ]}
                    onPress={() => handleSelectType(rt.id)}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: isSelected ? '#FFFFFF' : colors.text,
                          fontFamily: isSelected ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                        },
                      ]}
                    >
                      {t(rt.labelKey, rt.id.replace('_', ' '))}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Amount & Currency */}
          <View style={styles.row}>
            <View style={[styles.formGroup, { flex: 2, marginRight: 8 }]}>
              <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                {t('finance.reminders.amount', 'Amount (Optional)')}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                    color: colors.text,
                    borderColor: colors.borderSubtle,
                  },
                ]}
                value={amountStr}
                onChangeText={setAmountStr}
                placeholder="0.00"
                placeholderTextColor={colors.textDisabled}
                keyboardType="numeric"
                editable={!isSubmitting}
              />
            </View>

            <View style={[styles.formGroup, { flex: 1 }]}>
              <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                {t('finance.currency', 'Currency')}
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
                {CURRENCIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[
                      styles.currencyPill,
                      {
                        backgroundColor: currency === c
                          ? colors.primary
                          : isDarkMode
                          ? '#132A3E'
                          : colors.surfaceElevated,
                        borderColor: currency === c ? colors.primary : colors.borderSubtle,
                      },
                    ]}
                    onPress={() => setCurrency(c)}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: currency === c ? '#FFFFFF' : colors.text,
                          fontFamily: currency === c ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                        },
                      ]}
                    >
                      {c}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>

          {/* Due Date & Presets */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Calendar size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
              <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                {t('finance.reminders.dueDate', 'Due Date (YYYY-MM-DD)')} *
              </Text>
            </View>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                  color: colors.text,
                  borderColor: colors.borderSubtle,
                },
              ]}
              value={dateStr}
              onChangeText={setDateStr}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textDisabled}
              editable={!isSubmitting}
            />
            {/* Quick Date Shortcuts */}
            <View style={styles.quickDateRow}>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={() => handleQuickDateSelect(0)}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>
                  {t('finance.reminders.today', 'Today')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={() => handleQuickDateSelect(1)}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>
                  {t('finance.reminders.tomorrow', 'Tomorrow')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={() => handleQuickDateSelect(3)}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>
                  {t('finance.reminders.in3Days', '+3 Days')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={() => handleQuickDateSelect(7)}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>
                  {t('finance.reminders.in1Week', '+1 Week')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={handleEndOfMonthSelect}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>
                  {t('finance.reminders.monthEnd', 'Month End')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Reminder Time */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Clock size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
              <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                {t('finance.reminders.reminderTime', 'Reminder Time (24h HH:MM)')}
              </Text>
            </View>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                  color: colors.text,
                  borderColor: colors.borderSubtle,
                },
              ]}
              value={timeStr}
              onChangeText={setTimeStr}
              placeholder="09:00"
              placeholderTextColor={colors.textDisabled}
              editable={!isSubmitting}
            />
            <View style={styles.quickDateRow}>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={() => setTimeStr('09:00')}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>9:00 AM</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={() => setTimeStr('14:00')}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>2:00 PM</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={() => setTimeStr('19:00')}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>7:00 PM</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallPill, { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated, borderColor: colors.borderSubtle }]}
                onPress={() => setTimeStr('21:00')}
              >
                <Text style={[styles.smallPillText, { color: colors.textSecondary }]}>9:00 PM</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Repeat Frequency */}
          <View style={styles.formGroup}>
            <View style={styles.labelRow}>
              <Repeat size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
              <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                {t('finance.reminders.repeatFrequency', 'Repeat Frequency')}
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
              {REPEAT_FREQUENCIES.map((rf) => {
                const isSelected = repeatFrequency === rf.id;
                return (
                  <TouchableOpacity
                    key={rf.id}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: isSelected
                          ? colors.primary
                          : isDarkMode
                          ? '#132A3E'
                          : colors.surfaceElevated,
                        borderColor: isSelected ? colors.primary : colors.borderSubtle,
                      },
                    ]}
                    onPress={() => setRepeatFrequency(rf.id)}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: isSelected ? '#FFFFFF' : colors.text,
                          fontFamily: isSelected ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                        },
                      ]}
                    >
                      {t(rf.labelKey, rf.id)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {repeatFrequency === 'custom' && (
                <View style={[styles.row, { marginTop: 8 }]}>
                <Text style={[styles.label, { color: colors.textSecondary, alignSelf: 'center', marginRight: 8, fontFamily: typography.fontFamily.medium }]}>
                  {t('finance.reminders.everyXDays', 'Repeat every:')}
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                      color: colors.text,
                      borderColor: colors.borderSubtle,
                      width: 80,
                    },
                  ]}
                  value={customIntervalDays}
                  onChangeText={setCustomIntervalDays}
                  keyboardType="numeric"
                  placeholder="1"
                  placeholderTextColor={colors.textDisabled}
                />
                <Text style={[styles.label, { color: colors.textSecondary, alignSelf: 'center', marginLeft: 8, fontFamily: typography.fontFamily.medium }]}>
                  {t('finance.reminders.days', 'days')}
                </Text>
              </View>
            )}
          </View>

          {/* Link to Person */}
          {people.length > 0 && (
            <View style={styles.formGroup}>
              <View style={styles.labelRow}>
                <User size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
                <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                  {t('finance.reminders.linkPerson', 'Linked Person (Optional)')}
                </Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
                <TouchableOpacity
                  style={[
                    styles.pill,
                    {
                      backgroundColor: selectedPersonId === null
                        ? colors.primary
                        : isDarkMode
                        ? '#132A3E'
                        : colors.surfaceElevated,
                      borderColor: selectedPersonId === null ? colors.primary : colors.borderSubtle,
                    },
                  ]}
                  onPress={() => setSelectedPersonId(null)}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color: selectedPersonId === null ? '#FFFFFF' : colors.text,
                        fontFamily: selectedPersonId === null ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                      },
                    ]}
                  >
                    {t('common.none', 'None')}
                  </Text>
                </TouchableOpacity>
                {people.map((p) => {
                  const isSelected = selectedPersonId === p.id;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={[
                        styles.pill,
                        {
                          backgroundColor: isSelected
                            ? colors.primary
                            : isDarkMode
                            ? '#132A3E'
                            : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.borderSubtle,
                        },
                      ]}
                      onPress={() => setSelectedPersonId(p.id)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          {
                            color: isSelected ? '#FFFFFF' : colors.text,
                            fontFamily: isSelected ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                          },
                        ]}
                      >
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Link to Purchase */}
          {purchases.length > 0 && (
            <View style={styles.formGroup}>
              <View style={styles.labelRow}>
                <ShoppingBag size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
                <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                  {t('finance.reminders.linkPurchase', 'Linked Purchase (Optional)')}
                </Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
                <TouchableOpacity
                  style={[
                    styles.pill,
                    {
                      backgroundColor: selectedPurchaseId === null
                        ? colors.primary
                        : isDarkMode
                        ? '#132A3E'
                        : colors.surfaceElevated,
                      borderColor: selectedPurchaseId === null ? colors.primary : colors.borderSubtle,
                    },
                  ]}
                  onPress={() => setSelectedPurchaseId(null)}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color: selectedPurchaseId === null ? '#FFFFFF' : colors.text,
                        fontFamily: selectedPurchaseId === null ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                      },
                    ]}
                  >
                    {t('common.none', 'None')}
                  </Text>
                </TouchableOpacity>
                {purchases.map((pur) => {
                  const isSelected = selectedPurchaseId === pur.id;
                  return (
                    <TouchableOpacity
                      key={pur.id}
                      style={[
                        styles.pill,
                        {
                          backgroundColor: isSelected
                            ? colors.primary
                            : isDarkMode
                            ? '#132A3E'
                            : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.borderSubtle,
                        },
                      ]}
                      onPress={() => setSelectedPurchaseId(pur.id)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          {
                            color: isSelected ? '#FFFFFF' : colors.text,
                            fontFamily: isSelected ? typography.fontFamily.semiBold : typography.fontFamily.regular,
                          },
                        ]}
                      >
                        {pur.title}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Notification Toggle */}
          <View style={[styles.switchRow, { borderColor: colors.borderSubtle, backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated }]}>
            <View style={styles.switchInfo}>
              <Text style={[styles.switchLabel, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                {t('finance.reminders.enableNotification', 'Device Notification')}
              </Text>
              <Text style={[styles.switchHint, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
                {t('finance.reminders.enableNotificationHint', 'Get an alert when this reminder is due')}
              </Text>
            </View>
            <Switch
              value={isNotificationEnabled}
              onValueChange={setIsNotificationEnabled}
              trackColor={{ false: colors.borderSubtle, true: colors.primary }}
            />
          </View>

          {/* Notes / Description */}
          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
              {t('finance.notes', 'Notes / Description (Optional)')}
            </Text>
            <TextInput
              style={[
                styles.textArea,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                  color: colors.text,
                  borderColor: colors.borderSubtle,
                },
              ]}
              value={description}
              onChangeText={setDescription}
              placeholder={t('finance.reminders.notesPlaceholder', 'Add payment link, account details or notes...')}
              placeholderTextColor={colors.textDisabled}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              editable={!isSubmitting}
            />
          </View>
        </ScrollView>

        {/* Footer Actions */}
        <View style={[styles.footer, { borderTopColor: colors.borderSubtle, paddingBottom: Math.max(16, insets.bottom + 12) }]}>
          <TouchableOpacity
            style={[styles.cancelButton, { borderColor: colors.borderSubtle }]}
            onPress={onClose}
            disabled={isSubmitting}
          >
            <Text style={[styles.buttonText, { color: colors.textSecondary, fontFamily: typography.fontFamily.semiBold }]}>
              {t('common.cancel', 'Cancel')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.submitButton,
              {
                backgroundColor: colors.primary,
                opacity: isSubmitting ? 0.7 : 1,
              },
            ]}
            onPress={handleSubmit}
            disabled={isSubmitting}
          >
            <Check size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={[styles.buttonText, { color: '#FFFFFF', fontFamily: typography.fontFamily.semiBold }]}>
              {isSubmitting
                ? t('common.saving', 'Saving...')
                : isEditing
                ? t('finance.reminders.update', 'Update Reminder')
                : t('finance.reminders.create', 'Save Reminder')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  </View>
);
};

export const AddEditReminderModal: React.FC<AddEditReminderModalProps> = ({
  visible,
  onClose,
  projectId = null,
  reminderToEdit,
  defaultPersonId = null,
  defaultPurchaseId = null,
  defaultType = 'bill_payment',
  onSuccess,
}) => {
  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <AddEditReminderContent
        key={reminderToEdit ? reminderToEdit.id : `new-${defaultType}-${defaultPersonId || ''}`}
        projectId={projectId}
        reminderToEdit={reminderToEdit}
        defaultPersonId={defaultPersonId}
        defaultPurchaseId={defaultPurchaseId}
        defaultType={defaultType}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  keyboardAvoid: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIcon: {
    marginRight: 8,
  },
  headerTitle: {
    fontSize: 18,
  },
  formScroll: {
    flex: 1,
    flexShrink: 1,
  },
  formScrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  formGroup: {
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  label: {
    fontSize: 13,
    marginBottom: 6,
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  textArea: {
    minHeight: 80,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
  },
  pillsScroll: {
    flexDirection: 'row',
    marginTop: 4,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    marginRight: 8,
  },
  pillText: {
    fontSize: 12,
  },
  currencyPill: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 6,
  },
  quickDateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 6,
    gap: 6,
  },
  smallPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  smallPillText: {
    fontSize: 11,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 10,
    marginBottom: 16,
  },
  switchInfo: {
    flex: 1,
    marginRight: 12,
  },
  switchLabel: {
    fontSize: 14,
  },
  switchHint: {
    fontSize: 12,
    marginTop: 2,
  },
  footer: {
    flexDirection: 'row',
    padding: 16,
    borderTopWidth: 1,
    gap: 12,
    flexShrink: 0,
  },
  cancelButton: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitButton: {
    flex: 2,
    height: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 14,
  },
});

export default AddEditReminderModal;
