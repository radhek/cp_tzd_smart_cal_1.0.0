import React, { useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useFinanceStore } from '../../store/useFinanceStore';
import {
  PaymentMethod,
  CurrencyCode,
} from '../../types/finance';
import {
  parseCurrencyInput,
  formatCurrency,
} from '../../utils/currencyUtils';
import {
  X,
  HandCoins,
  Check,
  User,
  Plus,
} from 'lucide-react-native';
import { AddEditPersonModal } from './AddEditPersonModal';
import { AttachmentPickerRow } from '../common/AttachmentPickerRow';

export type MoneyActionType =
  | 'give'
  | 'receive'
  | 'borrow'
  | 'repay'
  | 'repayment_received';

interface GiveReceiveMoneyModalProps {
  visible: boolean;
  onClose: () => void;
  defaultPersonId?: string | null;
  defaultMode?: MoneyActionType;
  projectId?: string | null;
  onSuccess?: () => void;
}

const PAYMENT_METHODS: { id: PaymentMethod; labelKey: string }[] = [
  { id: 'upi', labelKey: 'finance.payments.upi' },
  { id: 'cash', labelKey: 'finance.payments.cash' },
  { id: 'bank_transfer', labelKey: 'finance.payments.bankTransfer' },
  { id: 'debit_card', labelKey: 'finance.payments.debitCard' },
  { id: 'credit_card', labelKey: 'finance.payments.creditCard' },
  { id: 'cheque', labelKey: 'finance.payments.cheque' },
  { id: 'other', labelKey: 'finance.payments.other' },
];

const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD'];

interface ContentProps {
  defaultPersonId?: string | null;
  defaultMode: MoneyActionType;
  projectId?: string | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const GiveReceiveMoneyContent: React.FC<ContentProps> = ({
  defaultPersonId,
  defaultMode,
  projectId,
  onClose,
  onSuccess,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const {
    people,
    recordMoneyGiven,
    recordMoneyReceived,
    recordBorrowing,
    recordLoanRepayment,
    recordRepaymentReceived,
  } = useFinanceStore();

  const [mode, setMode] = useState<MoneyActionType>(defaultMode);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(
    defaultPersonId || (people.length > 0 ? people[0].id : null)
  );
  const [isAddPersonModalVisible, setIsAddPersonModalVisible] = useState(false);

  const selectedPerson = useMemo(() => {
    return people.find((p) => p.id === selectedPersonId) || null;
  }, [people, selectedPersonId]);

  const [currency, setCurrency] = useState<CurrencyCode>(
    selectedPerson?.currencyPreference || 'INR'
  );
  const [amountStr, setAmountStr] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [personSearch, setPersonSearch] = useState('');

  const parsedAmountMinor = useMemo(() => {
    return parseCurrencyInput(amountStr);
  }, [amountStr]);

  const filteredPeople = useMemo(() => {
    if (!personSearch.trim()) return people;
    const q = personSearch.trim().toLowerCase();
    return people.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.phone && p.phone.toLowerCase().includes(q))
    );
  }, [people, personSearch]);

  const getModeTitle = () => {
    switch (mode) {
      case 'give':
        return t('finance.people.giveMoney', 'Give / Lend Money');
      case 'receive':
        return t('finance.people.receiveMoney', 'Receive Money');
      case 'borrow':
        return t('finance.people.borrowMoney', 'Borrow Money');
      case 'repay':
        return t('finance.people.repayLoan', 'Repay Loan');
      case 'repayment_received':
        return t('finance.people.repaymentReceived', 'Collect Repayment');
    }
  };

  const getModeColor = () => {
    switch (mode) {
      case 'give':
        return '#00D09C'; // Green: creates receivable (person owes you)
      case 'receive':
        return '#2563EB'; // Blue: cash in
      case 'borrow':
        return '#FF6B6B'; // Red/Coral: creates payable (you owe person)
      case 'repay':
        return '#F59E0B'; // Amber: loan repayment made
      case 'repayment_received':
        return '#10B981'; // Green: money collected
    }
  };

  const handleSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting) return;

    if (!selectedPersonId) {
      Alert.alert(t('common.error', 'Error'), t('finance.people.selectPersonRequired', 'Please select a contact.'));
      return;
    }
    if (parsedAmountMinor <= 0) {
      Alert.alert(t('common.error', 'Error'), t('common.invalidInput', 'Please enter a valid amount greater than 0.'));
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (mode === 'give') {
        await recordMoneyGiven({
          personId: selectedPersonId,
          amount: parsedAmountMinor,
          paymentMethod,
          currencyCode: currency,
          notes: notes.trim() || undefined,
          referenceNo: referenceNo.trim() || undefined,
          projectId: projectId || null,
          receiptUri: receiptUri || undefined,
        });
      } else if (mode === 'receive') {
        await recordMoneyReceived({
          personId: selectedPersonId,
          amount: parsedAmountMinor,
          paymentMethod,
          currencyCode: currency,
          notes: notes.trim() || undefined,
          referenceNo: referenceNo.trim() || undefined,
          projectId: projectId || null,
          receiptUri: receiptUri || undefined,
        });
      } else if (mode === 'borrow') {
        await recordBorrowing({
          personId: selectedPersonId,
          amount: parsedAmountMinor,
          paymentMethod,
          currencyCode: currency,
          notes: notes.trim() || undefined,
          referenceNo: referenceNo.trim() || undefined,
          projectId: projectId || null,
          receiptUri: receiptUri || undefined,
        });
      } else if (mode === 'repay') {
        await recordLoanRepayment({
          personId: selectedPersonId,
          amount: parsedAmountMinor,
          paymentMethod,
          currencyCode: currency,
          notes: notes.trim() || undefined,
          referenceNo: referenceNo.trim() || undefined,
          projectId: projectId || null,
          receiptUri: receiptUri || undefined,
        });
      } else if (mode === 'repayment_received') {
        await recordRepaymentReceived({
          personId: selectedPersonId,
          amount: parsedAmountMinor,
          paymentMethod,
          currencyCode: currency,
          notes: notes.trim() || undefined,
          referenceNo: referenceNo.trim() || undefined,
          projectId: projectId || null,
          receiptUri: receiptUri || undefined,
        });
      }

      onSuccess?.();
      onClose();
    } catch (err: any) {
      Alert.alert(t('common.error', 'Error'), err?.message || 'Failed to record entry.');
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.modalOverlay}
    >
      <View
        style={[
          styles.modalSheet,
          {
            backgroundColor: isDarkMode ? '#0E1F2E' : colors.surface,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        {/* Header */}
        <View style={[styles.headerRow, { borderBottomColor: colors.borderSubtle }]}>
          <View style={styles.headerTitleWrap}>
            <HandCoins size={20} color={getModeColor()} />
            <Text
              style={[
                styles.modalTitle,
                { color: colors.text, fontFamily: typography.fontFamily.semiBold },
              ]}
            >
              {getModeTitle()}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.closeBtn}>
            <X size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.formScroll}
          contentContainerStyle={styles.formScrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Action Mode Selector Tabs */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.modeTabsScroll}>
            <View style={styles.modeTabsRow}>
              {(
                [
                  { id: 'give', label: t('finance.people.giveMoney', 'Give / Lend') },
                  { id: 'receive', label: t('finance.people.receiveMoney', 'Receive') },
                  { id: 'borrow', label: t('finance.people.borrowMoney', 'Borrow') },
                  { id: 'repay', label: t('finance.people.repayLoan', 'Repay Loan') },
                  { id: 'repayment_received', label: t('finance.people.repaymentReceived', 'Collect Repayment') },
                ] as { id: MoneyActionType; label: string }[]
              ).map((tab) => {
                const isSelected = mode === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => setMode(tab.id)}
                    style={[
                      styles.modeTabPill,
                      {
                        backgroundColor: isSelected
                          ? getModeColor()
                          : isDarkMode
                          ? '#132A3E'
                          : colors.surfaceElevated,
                        borderColor: isSelected ? getModeColor() : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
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

          {/* Person Selector */}
          <View style={styles.inputGroup}>
            <View style={styles.personLabelRow}>
              <Text
                style={[
                  styles.label,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                ]}
              >
                {t('finance.people.title', 'Contact / Person')} *
              </Text>
              <TouchableOpacity
                onPress={() => setIsAddPersonModalVisible(true)}
                style={styles.addPersonInlineBtn}
              >
                <Plus size={14} color={colors.primary} />
                <Text style={[styles.addPersonInlineText, { color: colors.primary }]}>
                  {t('finance.people.addPerson', 'Add New')}
                </Text>
              </TouchableOpacity>
            </View>

            {people.length === 0 ? (
              <TouchableOpacity
                onPress={() => setIsAddPersonModalVisible(true)}
                style={[
                  styles.emptyPersonBox,
                  {
                    backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                    borderColor: colors.borderSubtle,
                  },
                ]}
              >
                <User size={18} color={colors.textSecondary} />
                <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>
                  {t('finance.people.noPeoplePrompt', 'No contacts found. Tap here to add one.')}
                </Text>
              </TouchableOpacity>
            ) : (
              <View>
                {people.length > 5 && (
                  <TextInput
                    style={[
                      styles.searchPersonInput,
                      {
                        backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                        color: colors.text,
                        borderColor: colors.borderSubtle,
                      },
                    ]}
                    placeholder={t('finance.people.searchPlaceholder', 'Filter contacts...')}
                    placeholderTextColor={colors.textDisabled}
                    value={personSearch}
                    onChangeText={setPersonSearch}
                  />
                )}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.peopleScroll}
                >
                  <View style={styles.peopleRow}>
                    {filteredPeople.map((p) => {
                      const isSelected = selectedPersonId === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          onPress={() => {
                            setSelectedPersonId(p.id);
                            if (p.currencyPreference) {
                              setCurrency(p.currencyPreference);
                            }
                          }}
                          style={[
                            styles.personCard,
                            {
                              backgroundColor: isSelected
                                ? isDarkMode
                                  ? '#1E3A5F'
                                  : '#EBF4FF'
                                : isDarkMode
                                ? '#132A3E'
                                : colors.surfaceElevated,
                              borderColor: isSelected ? colors.primary : colors.borderSubtle,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.personCardName,
                              {
                                color: isSelected ? colors.primary : colors.text,
                                fontFamily: isSelected
                                  ? typography.fontFamily.semiBold
                                  : typography.fontFamily.medium,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {p.name}
                          </Text>
                          <Text
                            style={[
                              styles.personCardRole,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {p.role}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            )}
          </View>

          {/* Amount & Currency */}
          <View style={styles.inputGroup}>
            <View style={styles.amountHeaderRow}>
              <Text
                style={[
                  styles.label,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                ]}
              >
                {t('finance.purchases.amount', 'Amount')} *
              </Text>
              <Text style={[styles.amountPreview, { color: getModeColor() }]}>
                {formatCurrency(parsedAmountMinor, currency)}
              </Text>
            </View>

            <View style={styles.amountInputRow}>
              {/* Currency Selector */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.currencyScroll}
              >
                <View style={styles.currencyPills}>
                  {CURRENCIES.map((c) => {
                    const isSelected = currency === c;
                    return (
                      <TouchableOpacity
                        key={c}
                        onPress={() => setCurrency(c)}
                        style={[
                          styles.currPill,
                          {
                            backgroundColor: isSelected
                              ? colors.primary
                              : isDarkMode
                              ? '#132A3E'
                              : colors.surfaceElevated,
                            borderColor: isSelected ? colors.primary : colors.borderSubtle,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.currPillText,
                            {
                              color: isSelected ? '#FFFFFF' : colors.textSecondary,
                              fontFamily: isSelected
                                ? typography.fontFamily.semiBold
                                : typography.fontFamily.regular,
                            },
                          ]}
                        >
                          {c}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>

              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                    color: colors.text,
                    borderColor: colors.borderSubtle,
                    fontSize: 18,
                    fontWeight: '600',
                  },
                ]}
                placeholder="0.00"
                placeholderTextColor={colors.textDisabled}
                value={amountStr}
                onChangeText={setAmountStr}
                keyboardType="numeric"
              />
            </View>
          </View>

          {/* Payment Method */}
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {t('finance.payments.paymentMethod', 'Payment Method')}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.methodRow}>
                {PAYMENT_METHODS.map((m) => {
                  const isSelected = paymentMethod === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => setPaymentMethod(m.id)}
                      style={[
                        styles.methodPill,
                        {
                          backgroundColor: isSelected
                            ? colors.primary
                            : isDarkMode
                            ? '#132A3E'
                            : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.methodPillText,
                          {
                            color: isSelected ? '#FFFFFF' : colors.textSecondary,
                            fontFamily: isSelected
                              ? typography.fontFamily.semiBold
                              : typography.fontFamily.regular,
                          },
                        ]}
                      >
                        {t(m.labelKey, m.id)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          {/* Reference Number & Notes */}
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {t('finance.payments.referenceNo', 'Ref / UTR / Transaction No.')}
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
              placeholder="e.g. UPI/123456789 or Cheque #004"
              placeholderTextColor={colors.textDisabled}
              value={referenceNo}
              onChangeText={setReferenceNo}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {t('finance.people.notes', 'Notes / Remarks')}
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
              placeholder={t('finance.people.notesPlaceholder', 'Add details, purpose, or reason...')}
              placeholderTextColor={colors.textDisabled}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={2}
            />
          </View>

          {/* Attachment / Receipt Proof */}
          <AttachmentPickerRow
            receiptUri={receiptUri}
            onAttachmentChange={setReceiptUri}
            label={t('finance.attachments.paymentProof', 'Payment Proof / Receipt')}
          />
        </ScrollView>

        {/* Footer Actions */}
        <View style={[styles.footerRow, { borderTopColor: colors.borderSubtle, paddingBottom: Math.max(14, insets.bottom + 8) }]}>
          <TouchableOpacity onPress={onClose} style={[styles.cancelBtn, { borderColor: colors.borderSubtle }]}>
            <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
              {t('common.cancel', 'Cancel')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={isSubmitting || parsedAmountMinor <= 0 || !selectedPersonId}
            style={[
              styles.submitBtn,
              {
                backgroundColor: getModeColor(),
                opacity: isSubmitting || parsedAmountMinor <= 0 || !selectedPersonId ? 0.6 : 1,
              },
            ]}
          >
            <Check size={18} color="#FFFFFF" />
            <Text
              style={[
                styles.submitBtnText,
                { color: '#FFFFFF', fontFamily: typography.fontFamily.semiBold },
              ]}
            >
              {isSubmitting
                ? t('common.saving', 'Recording...')
                : t('common.save', 'Record Entry')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Nested Add Person Modal if user clicks "+ Add New" */}
      <AddEditPersonModal
        visible={isAddPersonModalVisible}
        onClose={() => setIsAddPersonModalVisible(false)}
        onSuccess={(newPerson) => {
          setSelectedPersonId(newPerson.id);
          if (newPerson.currencyPreference) {
            setCurrency(newPerson.currencyPreference);
          }
        }}
      />
    </KeyboardAvoidingView>
  );
};

export const GiveReceiveMoneyModal: React.FC<GiveReceiveMoneyModalProps> = ({
  visible,
  onClose,
  defaultPersonId,
  defaultMode = 'give',
  projectId,
  onSuccess,
}) => {
  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GiveReceiveMoneyContent
        key={`${defaultPersonId || 'none'}-${defaultMode}`}
        defaultPersonId={defaultPersonId}
        defaultMode={defaultMode}
        projectId={projectId}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 16,
  },
  modalSheet: {
    maxHeight: '92%',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 17,
  },
  closeBtn: {
    padding: 4,
  },
  formScroll: {
    flexGrow: 0,
  },
  formScrollContent: {
    padding: 16,
    gap: 14,
  },
  modeTabsScroll: {
    flexDirection: 'row',
  },
  modeTabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeTabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  modeTabText: {
    fontSize: 13,
  },
  inputGroup: {
    gap: 6,
  },
  personLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  addPersonInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addPersonInlineText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyPersonBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  searchPersonInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    marginBottom: 8,
  },
  peopleScroll: {
    flexDirection: 'row',
  },
  peopleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  personCard: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 100,
  },
  personCardName: {
    fontSize: 13,
  },
  personCardRole: {
    fontSize: 11,
    marginTop: 2,
    textTransform: 'capitalize',
  },
  label: {
    fontSize: 13,
  },
  amountHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amountPreview: {
    fontSize: 15,
    fontWeight: '700',
  },
  amountInputRow: {
    gap: 8,
  },
  currencyScroll: {
    flexDirection: 'row',
  },
  currencyPills: {
    flexDirection: 'row',
    gap: 6,
  },
  currPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  currPillText: {
    fontSize: 12,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  methodRow: {
    flexDirection: 'row',
    gap: 8,
  },
  methodPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  methodPillText: {
    fontSize: 12,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderTopWidth: 1,
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '500',
  },
  submitBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    gap: 6,
  },
  submitBtnText: {
    fontSize: 14,
  },
});
