import React, { useState, useRef } from 'react';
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
import { FinancePayment, FinancePurchase, PaymentMethod } from '../../types/finance';
import {
  parseCurrencyInput,
  formatCurrencyAmountOnly,
} from '../../utils/currencyUtils';
import { X, Check } from 'lucide-react-native';
import { AttachmentPickerRow } from '../common/AttachmentPickerRow';

interface EditPaymentModalProps {
  visible: boolean;
  onClose: () => void;
  payment: FinancePayment | null;
  purchase?: FinancePurchase | null;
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

interface EditPaymentContentProps {
  payment: FinancePayment;
  purchase?: FinancePurchase | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const EditPaymentContent: React.FC<EditPaymentContentProps> = ({
  payment,
  purchase,
  onClose,
  onSuccess,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { editPayment } = useFinanceStore();

  const [amountStr, setAmountStr] = useState(() => formatCurrencyAmountOnly(payment.amount));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(payment.paymentMethod);
  const [referenceNo, setReferenceNo] = useState(payment.referenceNo || '');
  const [notes, setNotes] = useState(payment.notes || '');
  const [receiptUri, setReceiptUri] = useState<string | null>(payment.receiptUri || null);
  const [allowAdvance, setAllowAdvance] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const handleSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting) return;

    const minorAmount = parseCurrencyInput(amountStr);
    if (minorAmount <= 0) {
      Alert.alert(t('common.error'), t('common.invalidInput', 'Please enter a valid amount'));
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      await editPayment(payment.id, {
        amount: minorAmount,
        paymentMethod,
        referenceNo: referenceNo.trim() || null,
        notes: notes.trim(),
        receiptUri: receiptUri || null,
        allowAdvance,
      });

      onSuccess?.();
      onClose();
    } catch (err: any) {
      Alert.alert(t('common.error'), err?.message || 'Failed to update payment');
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
            { backgroundColor: isDarkMode ? '#0F1E2E' : colors.surface },
          ]}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <Text
              style={[
                styles.modalTitle,
                { color: colors.text, fontFamily: typography.fontFamily.semiBold },
              ]}
            >
              {t('finance.purchases.editPayment', 'Edit Payment')}
            </Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

        {purchase && (
          <View
            style={[
              styles.purchaseBanner,
              { backgroundColor: isDarkMode ? '#172738' : '#F1F5F9' },
            ]}
          >
            <Text
              style={[
                styles.purchaseBannerTitle,
                { color: colors.text, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {purchase.title}
            </Text>
            <Text style={[styles.purchaseBannerSub, { color: colors.textSecondary }]}>
              {purchase.currencyCode} · ID: {payment.id.slice(0, 10)}...
            </Text>
          </View>
        )}

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.formContent}>
          {/* Amount */}
          <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
            {t('common.amount', 'Amount')} ({payment.currencyCode})
          </Text>
          <TextInput
            style={[
              styles.textInput,
              styles.amountInput,
              {
                color: colors.text,
                backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                borderColor: colors.borderSubtle,
                fontFamily: typography.fontFamily.bold,
              },
            ]}
            value={amountStr}
            onChangeText={setAmountStr}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={colors.textSecondary}
          />

          {/* Payment Method */}
          <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
            {t('finance.payments.paymentMethod', 'Payment Method')}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.methodScroll}>
            {PAYMENT_METHODS.map((m) => {
              const isSelected = paymentMethod === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => setPaymentMethod(m.id)}
                  style={[
                    styles.methodChip,
                    {
                      backgroundColor: isSelected ? colors.primary : isDarkMode ? '#172738' : '#F1F5F9',
                      borderColor: isSelected ? colors.primary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.methodChipText,
                      {
                        color: isSelected ? '#FFF' : colors.text,
                        fontFamily: typography.fontFamily.medium,
                      },
                    ]}
                  >
                    {t(m.labelKey, m.id.toUpperCase())}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Reference Number */}
          <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
            {t('finance.payments.referenceNo', 'Ref / UTR No.')}
          </Text>
          <TextInput
            style={[
              styles.textInput,
              {
                color: colors.text,
                backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                borderColor: colors.borderSubtle,
              },
            ]}
            value={referenceNo}
            onChangeText={setReferenceNo}
            placeholder="e.g. UTR12345678"
            placeholderTextColor={colors.textSecondary}
          />

          {/* Notes */}
          <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
            {t('common.notes', 'Notes')}
          </Text>
          <TextInput
            style={[
              styles.textInput,
              styles.notesInput,
              {
                color: colors.text,
                backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                borderColor: colors.borderSubtle,
              },
            ]}
            value={notes}
            onChangeText={setNotes}
            placeholder={t('finance.notesPlaceholder', 'Optional notes')}
            placeholderTextColor={colors.textSecondary}
            multiline
            numberOfLines={2}
          />

          {/* Allow Advance Toggle */}
          <TouchableOpacity
            onPress={() => setAllowAdvance(!allowAdvance)}
            style={styles.checkboxRow}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: allowAdvance ? colors.primary : colors.borderSubtle,
                  backgroundColor: allowAdvance ? colors.primary : 'transparent',
                },
              ]}
            >
              {allowAdvance && <Check size={12} color="#FFF" />}
            </View>
            <Text style={[styles.checkboxLabel, { color: colors.textSecondary }]}>
              {t('finance.purchases.allowAdvance', 'Allow advance / overpayment')}
            </Text>
          </TouchableOpacity>

          {/* Attachment / Receipt Upload (Part 6) */}
          <AttachmentPickerRow
            receiptUri={receiptUri}
            onAttachmentChange={setReceiptUri}
            label={t('finance.attachments.paymentProof', 'Payment Proof / Receipt')}
          />
        </ScrollView>

        {/* Sticky Bottom Actions (Part 2) */}
        <View
          style={[
            styles.stickyFooter,
            {
              borderTopColor: colors.borderSubtle,
              backgroundColor: isDarkMode ? '#0F1E2E' : colors.surface,
              paddingBottom: Math.max(14, insets.bottom + 8),
            },
          ]}
        >
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={isSubmitting}
            activeOpacity={0.8}
            style={[
              styles.stickySubmitBtn,
              {
                backgroundColor: colors.primary,
                opacity: isSubmitting ? 0.7 : 1,
              },
            ]}
          >
            <Text
              style={[
                styles.submitBtnText,
                { fontFamily: typography.fontFamily.bold },
              ]}
            >
              {isSubmitting ? t('common.loading', 'Saving...') : t('common.save', 'Save Changes')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  </View>
);
};

export const EditPaymentModal: React.FC<EditPaymentModalProps> = ({
  visible,
  onClose,
  payment,
  purchase,
  onSuccess,
}) => {
  if (!visible || !payment) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <EditPaymentContent
        key={`${payment.id}_${payment.receiptUri || ''}`}
        payment={payment}
        purchase={purchase}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  keyboardAvoid: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 16,
    maxHeight: '90%',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
  },
  purchaseBanner: {
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  purchaseBannerTitle: {
    fontSize: 14,
  },
  purchaseBannerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  formContent: {
    paddingBottom: 24,
  },
  inputLabel: {
    fontSize: 12,
    marginBottom: 6,
    marginTop: 10,
  },
  textInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  amountInput: {
    fontSize: 20,
    height: 50,
  },
  notesInput: {
    height: 60,
    textAlignVertical: 'top',
    paddingTop: 8,
  },
  methodScroll: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  methodChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    marginRight: 8,
    borderWidth: 1,
  },
  methodChipText: {
    fontSize: 12,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 8,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  checkboxLabel: {
    fontSize: 13,
  },
  submitBtn: {
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  stickyFooter: {
    paddingTop: 12,
    borderTopWidth: 1,
    flexShrink: 0,
  },
  stickySubmitBtn: {
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: '#FFF',
    fontSize: 16,
  },
});
