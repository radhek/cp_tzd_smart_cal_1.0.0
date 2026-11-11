import React, { useState, useEffect, useRef } from 'react';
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
import { AttachmentPickerRow } from '../common/AttachmentPickerRow';
import {
  PaymentMethod,
  TransactionType,
} from '../../types/finance';
import { CreatePurchaseItemInput } from '../../services/finance/financeRepository';
import {
  parseCurrencyInput,
  formatCurrencyAmountOnly,
  formatCurrency,
} from '../../utils/currencyUtils';
import {
  X,
  TrendingDown,
  TrendingUp,
  ShoppingBag,
  Plus,
  Trash2,
  Check,
} from 'lucide-react-native';

interface QuickActionModalProps {
  visible: boolean;
  onClose: () => void;
  defaultMode?: 'expense' | 'income' | 'purchase' | 'payment';
  projectId?: string | null;
  purchaseId?: string | null;
  vendorId?: string | null;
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

export const QuickActionModal: React.FC<QuickActionModalProps> = ({
  visible,
  onClose,
  defaultMode = 'expense',
  projectId = null,
  purchaseId = null,
  vendorId = null,
  onSuccess,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const {
    categories,
    purchases,
    payments,
    createTransaction,
    createPurchase,
    recordPayment,
    loadInitialData,
  } = useFinanceStore();

  const [selectedMode, setSelectedMode] = useState<'expense' | 'income' | 'purchase' | 'payment' | null>(null);
  const mode = selectedMode ?? defaultMode;

  // General Transaction Fields
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [allowAdvance, setAllowAdvance] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [notes, setNotes] = useState('');
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Purchase Specific Fields
  const [purchaseItems, setPurchaseItems] = useState<{ name: string; quantity: string; unitPrice: string }[]>([
    { name: '', quantity: '1', unitPrice: '' },
  ]);
  const [discountStr, setDiscountStr] = useState('');
  const [taxStr, setTaxStr] = useState('');
  const [initialPaymentStr, setInitialPaymentStr] = useState('');

  const linkedPurchase = purchaseId ? purchases.find((p) => p.id === purchaseId) : null;
  const linkedPaid = linkedPurchase
    ? payments.filter((pay) => pay.purchaseId === linkedPurchase.id && pay.status === 'valid' && pay.direction === 'outgoing').reduce((sum, pay) => sum + pay.amount, 0)
    : 0;
  const linkedCreditAdj = linkedPurchase
    ? (linkedPurchase.creditAdjustmentAmount ?? linkedPurchase.refundAmount ?? 0)
    : 0;
  const linkedAdjustedPayable = linkedPurchase
    ? Math.max(0, linkedPurchase.finalPayableAmount - linkedCreditAdj)
    : 0;
  const linkedOutstanding = linkedPurchase
    ? Math.max(0, linkedAdjustedPayable - linkedPaid)
    : 0;

  const defaultPaymentAmount = linkedPurchase && linkedOutstanding > 0 ? formatCurrencyAmountOnly(linkedOutstanding) : '';
  const currentAmountStr = mode === 'payment' && !amountStr && defaultPaymentAmount ? defaultPaymentAmount : amountStr;

  const resetForm = () => {
    setSelectedMode(null);
    setTitle('');
    setAmountStr('');
    setReferenceNo('');
    setAllowAdvance(false);
    setNotes('');
    setReceiptUri(null);
    setDiscountStr('');
    setTaxStr('');
    setInitialPaymentStr('');
    setPurchaseItems([{ name: '', quantity: '1', unitPrice: '' }]);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  useEffect(() => {
    if (visible) {
      loadInitialData();
    }
  }, [visible, loadInitialData]);

  // Filter categories by mode
  const filteredCategories = categories.filter((c) => {
    if (mode === 'expense' || mode === 'purchase') return c.type === 'expense' || c.type === 'both';
    if (mode === 'income') return c.type === 'income' || c.type === 'both';
    return true;
  });

  const handleAddItem = () => {
    setPurchaseItems([...purchaseItems, { name: '', quantity: '1', unitPrice: '' }]);
  };

  const handleRemoveItem = (index: number) => {
    if (purchaseItems.length === 1) return;
    setPurchaseItems(purchaseItems.filter((_, i) => i !== index));
  };

  const handleUpdateItem = (index: number, field: 'name' | 'quantity' | 'unitPrice', value: string) => {
    const updated = [...purchaseItems];
    updated[index][field] = value;
    setPurchaseItems(updated);
  };

  // Compute purchase live breakdown
  const computedSubtotal = purchaseItems.reduce((sum, item) => {
    const qty = parseFloat(item.quantity) || 0;
    const price = parseCurrencyInput(item.unitPrice);
    return sum + Math.round(qty * price);
  }, 0);

  const computedDiscount = parseCurrencyInput(discountStr);
  const computedTax = parseCurrencyInput(taxStr);
  const computedFinalPayable = Math.max(0, computedSubtotal - computedDiscount + computedTax);

  const handleSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (mode === 'expense' || mode === 'income') {
        const minorAmount = parseCurrencyInput(amountStr);
        if (minorAmount <= 0) {
          Alert.alert(t('common.error'), t('common.invalidInput', 'Please enter a valid amount'));
          return;
        }
        if (!title.trim()) {
          Alert.alert(t('common.error'), 'Please enter a title or description');
          return;
        }

        await createTransaction({
          title: title.trim(),
          amount: minorAmount,
          type: mode as TransactionType,
          paymentMethod,
          categoryId: selectedCategoryId,
          projectId: projectId,
          notes: notes.trim(),
          receiptUri: receiptUri || undefined,
        });
      } else if (mode === 'purchase') {
        if (!title.trim()) {
          Alert.alert(t('common.error'), 'Please enter a purchase title');
          return;
        }
        const validItems: CreatePurchaseItemInput[] = purchaseItems
          .filter((i) => i.name.trim() && parseCurrencyInput(i.unitPrice) > 0)
          .map((i) => ({
            name: i.name.trim(),
            quantity: parseFloat(i.quantity) || 1,
            unitPrice: parseCurrencyInput(i.unitPrice),
          }));

        if (validItems.length === 0) {
          Alert.alert(t('common.error'), 'Please add at least one line item with a valid price');
          return;
        }

        const initialPayAmount = parseCurrencyInput(initialPaymentStr);
        const initialPayments = initialPayAmount > 0
          ? [{ amount: initialPayAmount, paymentMethod }]
          : undefined;

        await createPurchase({
          title: title.trim(),
          projectId,
          vendorId,
          categoryId: selectedCategoryId,
          items: validItems,
          discountAmount: computedDiscount,
          taxAmount: computedTax,
          notes: notes.trim(),
          receiptUri: receiptUri || undefined,
          initialPayments,
        });
      } else if (mode === 'payment') {
        const inputAmount = amountStr || defaultPaymentAmount;
        const minorAmount = parseCurrencyInput(inputAmount);
        if (minorAmount <= 0) {
          Alert.alert(t('common.error'), 'Please enter a valid payment amount');
          return;
        }

        await recordPayment({
          amount: minorAmount,
          paymentMethod,
          projectId,
          purchaseId,
          referenceNo: referenceNo.trim() || null,
          notes: notes.trim(),
          receiptUri: receiptUri || undefined,
          allowAdvance,
        });
      }

      onSuccess?.();
      handleClose();
    } catch (err: any) {
      Alert.alert(t('common.error'), err?.message || 'Operation failed');
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={handleClose}>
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
                {mode === 'expense' && t('finance.quickActions.addExpense', '+ Expense')}
                {mode === 'income' && t('finance.quickActions.addIncome', '+ Income')}
                {mode === 'purchase' && t('finance.quickActions.addPurchase', '+ Purchase')}
                {mode === 'payment' && t('finance.quickActions.recordPayment', 'Record Payment')}
              </Text>
              <TouchableOpacity onPress={handleClose} hitSlop={10}>
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

          {/* Mode Selector Tabs (only when not locked to a specific purchase payment) */}
          {!purchaseId && (
            <View style={[styles.tabRow, { backgroundColor: isDarkMode ? '#1B2C3F' : '#E2E8F0' }]}>
              <TouchableOpacity
                onPress={() => setSelectedMode('expense')}
                style={[styles.tabBtn, mode === 'expense' && { backgroundColor: '#EF4444' }]}
              >
                <TrendingDown size={14} color={mode === 'expense' ? '#FFF' : colors.textSecondary} />
                <Text
                  style={[
                    styles.tabBtnText,
                    { color: mode === 'expense' ? '#FFF' : colors.textSecondary },
                  ]}
                >
                  Expense
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setSelectedMode('purchase')}
                style={[styles.tabBtn, mode === 'purchase' && { backgroundColor: colors.primary }]}
              >
                <ShoppingBag size={14} color={mode === 'purchase' ? '#FFF' : colors.textSecondary} />
                <Text
                  style={[
                    styles.tabBtnText,
                    { color: mode === 'purchase' ? '#FFF' : colors.textSecondary },
                  ]}
                >
                  Purchase
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setSelectedMode('income')}
                style={[styles.tabBtn, mode === 'income' && { backgroundColor: '#10B981' }]}
              >
                <TrendingUp size={14} color={mode === 'income' ? '#FFF' : colors.textSecondary} />
                <Text
                  style={[
                    styles.tabBtnText,
                    { color: mode === 'income' ? '#FFF' : colors.textSecondary },
                  ]}
                >
                  Income
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.formContent}>
            {/* Linked Purchase Banner for Payment mode */}
            {mode === 'payment' && linkedPurchase && (
              <View
                style={[
                  styles.linkedPurchaseBanner,
                  { backgroundColor: isDarkMode ? '#16283D' : '#EEF2FF', borderColor: colors.primary + '40' },
                ]}
              >
                <Text style={[styles.linkedPurchaseTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                  {linkedPurchase.title}
                </Text>
                <View style={styles.linkedPurchaseMetaRow}>
                  <Text style={[styles.linkedPurchaseMetaText, { color: colors.textSecondary }]}>
                    Total: {formatCurrency(linkedPurchase.finalPayableAmount, linkedPurchase.currencyCode)}
                  </Text>
                  <Text
                    style={[
                      styles.linkedPurchaseMetaText,
                      { color: linkedOutstanding > 0 ? '#EF4444' : '#10B981', fontFamily: typography.fontFamily.bold },
                    ]}
                  >
                    Outstanding: {formatCurrency(linkedOutstanding, linkedPurchase.currencyCode)}
                  </Text>
                </View>
              </View>
            )}

            {/* Title / Description */}
            {mode !== 'payment' && (
              <>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Title</Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      color: colors.text,
                      backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                  placeholder={mode === 'purchase' ? 'e.g. Office MacBook Pro' : 'e.g. Groceries or Taxi'}
                  placeholderTextColor={colors.textDisabled}
                  value={title}
                  onChangeText={setTitle}
                />
              </>
            )}

            {/* Direct Expense / Income Amount */}
            {mode !== 'purchase' && (
              <>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Amount (₹)</Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      color: colors.text,
                      backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                      borderColor: colors.borderSubtle,
                      fontSize: 18,
                      fontWeight: '700',
                    },
                  ]}
                  placeholder="0.00"
                  placeholderTextColor={colors.textDisabled}
                  keyboardType="numeric"
                  value={currentAmountStr}
                  onChangeText={setAmountStr}
                />
              </>
            )}

            {/* Purchase Line Items Breakdown */}
            {mode === 'purchase' && (
              <View style={styles.purchaseSection}>
                <View style={styles.purchaseHeaderRow}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Line Items</Text>
                  <TouchableOpacity onPress={handleAddItem} style={styles.addItemBtn}>
                    <Plus size={14} color={colors.primary} />
                    <Text style={[styles.addItemText, { color: colors.primary }]}>Add Item</Text>
                  </TouchableOpacity>
                </View>

                {purchaseItems.map((item, idx) => (
                  <View key={idx} style={styles.lineItemRow}>
                    <TextInput
                      style={[
                        styles.textInput,
                        styles.itemNameInput,
                        {
                          color: colors.text,
                          backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                      placeholder="Item name"
                      placeholderTextColor={colors.textDisabled}
                      value={item.name}
                      onChangeText={(val) => handleUpdateItem(idx, 'name', val)}
                    />
                    <TextInput
                      style={[
                        styles.textInput,
                        styles.itemQtyInput,
                        {
                          color: colors.text,
                          backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                      placeholder="Qty"
                      keyboardType="numeric"
                      placeholderTextColor={colors.textDisabled}
                      value={item.quantity}
                      onChangeText={(val) => handleUpdateItem(idx, 'quantity', val)}
                    />
                    <TextInput
                      style={[
                        styles.textInput,
                        styles.itemPriceInput,
                        {
                          color: colors.text,
                          backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                      placeholder="Price"
                      keyboardType="numeric"
                      placeholderTextColor={colors.textDisabled}
                      value={item.unitPrice}
                      onChangeText={(val) => handleUpdateItem(idx, 'unitPrice', val)}
                    />
                    {purchaseItems.length > 1 && (
                      <TouchableOpacity onPress={() => handleRemoveItem(idx)} style={styles.removeBtn}>
                        <Trash2 size={16} color="#EF4444" />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}

                {/* Subtotal, Discount & Tax inputs */}
                <View style={styles.subtotalRow}>
                  <Text style={[styles.subtotalLabel, { color: colors.textSecondary }]}>Subtotal:</Text>
                  <Text style={[styles.subtotalVal, { color: colors.text }]}>
                    ₹{formatCurrencyAmountOnly(computedSubtotal)}
                  </Text>
                </View>

                <View style={styles.twoColRow}>
                  <View style={styles.col}>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Discount (₹)</Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          color: colors.text,
                          backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                      placeholder="0.00"
                      keyboardType="numeric"
                      placeholderTextColor={colors.textDisabled}
                      value={discountStr}
                      onChangeText={setDiscountStr}
                    />
                  </View>
                  <View style={styles.col}>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Tax (GST/VAT ₹)</Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          color: colors.text,
                          backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                      placeholder="0.00"
                      keyboardType="numeric"
                      placeholderTextColor={colors.textDisabled}
                      value={taxStr}
                      onChangeText={setTaxStr}
                    />
                  </View>
                </View>

                <View
                  style={[
                    styles.finalPayableBox,
                    { backgroundColor: isDarkMode ? '#16283B' : '#EEF2FF' },
                  ]}
                >
                  <Text style={[styles.finalPayableLabel, { color: colors.textSecondary }]}>
                    Final Payable Amount:
                  </Text>
                  <Text style={[styles.finalPayableValue, { color: colors.primary }]}>
                    ₹{formatCurrencyAmountOnly(computedFinalPayable)}
                  </Text>
                </View>

                {/* Optional Initial Payment */}
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Immediate Payment (Optional)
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
                  placeholder="e.g. Advance or Downpayment"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textDisabled}
                  value={initialPaymentStr}
                  onChangeText={setInitialPaymentStr}
                />
              </View>
            )}

            {/* Payment Method Selector */}
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Payment Method</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.methodsRow}>
              {PAYMENT_METHODS.map((pm) => (
                <TouchableOpacity
                  key={pm.id}
                  onPress={() => setPaymentMethod(pm.id)}
                  style={[
                    styles.methodChip,
                    {
                      borderColor: paymentMethod === pm.id ? colors.primary : colors.borderSubtle,
                      backgroundColor:
                        paymentMethod === pm.id
                          ? isDarkMode
                            ? '#1E3A5F'
                            : '#EFF6FF'
                          : isDarkMode
                          ? '#172738'
                          : '#F8FAFC',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.methodChipText,
                      {
                        color: paymentMethod === pm.id ? colors.primary : colors.textSecondary,
                        fontWeight: paymentMethod === pm.id ? '600' : '400',
                      },
                    ]}
                  >
                    {t(pm.labelKey, pm.id.toUpperCase())}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Category Selector */}
            {filteredCategories.length > 0 && mode !== 'payment' && (
              <>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.methodsRow}>
                  {filteredCategories.map((c) => (
                    <TouchableOpacity
                      key={c.id}
                      onPress={() => setSelectedCategoryId(selectedCategoryId === c.id ? null : c.id)}
                      style={[
                        styles.categoryChip,
                        {
                          borderColor: selectedCategoryId === c.id ? c.color : colors.borderSubtle,
                          backgroundColor:
                            selectedCategoryId === c.id
                              ? isDarkMode
                                ? '#1B2C3F'
                                : '#F1F5F9'
                              : 'transparent',
                        },
                      ]}
                    >
                      <View style={[styles.categoryDot, { backgroundColor: c.color }]} />
                      <Text
                        style={[
                          styles.categoryChipText,
                          {
                            color: selectedCategoryId === c.id ? colors.text : colors.textSecondary,
                          },
                        ]}
                      >
                        {c.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}

            {/* Payment Mode Specifics: Reference Number and Allow Advance */}
            {mode === 'payment' && (
              <>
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
                  placeholder="e.g. UTR987654321"
                  placeholderTextColor={colors.textDisabled}
                  value={referenceNo}
                  onChangeText={setReferenceNo}
                />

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
              </>
            )}

            {/* Optional Notes */}
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
              {t('finance.notes', 'Notes (Optional)')}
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
              placeholder={t('finance.notesPlaceholder', 'Add memo, invoice number, or details...')}
              placeholderTextColor={colors.textDisabled}
              multiline
              numberOfLines={2}
              value={notes}
              onChangeText={setNotes}
            />

            {/* Attachment / Receipt Upload (Part 6) */}
            <AttachmentPickerRow
              receiptUri={receiptUri}
              onAttachmentChange={setReceiptUri}
              label={
                mode === 'purchase'
                  ? t('finance.attachments.purchaseInvoice', 'Purchase Invoice / Bill')
                  : mode === 'payment'
                  ? t('finance.attachments.paymentProof', 'Payment Proof / Receipt')
                  : t('finance.attachments.label', 'Receipt / Bill Attachment')
              }
            />
          </ScrollView>

          {/* Sticky Bottom Submit Button Area (Part 2) */}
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
              <Text style={styles.submitBtnText}>
                {isSubmitting ? t('common.saving', 'Saving...') : t('common.saveEntry', 'Save Entry')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  </Modal>
);
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  keyboardAvoid: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 18,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
  },
  tabRow: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 4,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  formContent: {
    paddingBottom: 20,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 10,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  notesInput: {
    height: 60,
    textAlignVertical: 'top',
  },
  methodsRow: {
    flexDirection: 'row',
    marginVertical: 4,
  },
  methodChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
  },
  methodChipText: {
    fontSize: 12,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 8,
    gap: 6,
  },
  categoryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  categoryChipText: {
    fontSize: 12,
  },
  purchaseSection: {
    marginVertical: 4,
  },
  purchaseHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addItemText: {
    fontSize: 12,
    fontWeight: '600',
  },
  lineItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  itemNameInput: {
    flex: 2,
  },
  itemQtyInput: {
    width: 50,
    textAlign: 'center',
  },
  itemPriceInput: {
    flex: 1.2,
  },
  removeBtn: {
    padding: 6,
  },
  subtotalRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 6,
  },
  subtotalLabel: {
    fontSize: 13,
  },
  subtotalVal: {
    fontSize: 13,
    fontWeight: '600',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
  },
  col: {
    flex: 1,
  },
  finalPayableBox: {
    borderRadius: 10,
    padding: 12,
    marginVertical: 12,
    alignItems: 'center',
  },
  finalPayableLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  finalPayableValue: {
    fontSize: 22,
    fontWeight: '700',
  },
  submitBtn: {
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  stickyFooter: {
    paddingHorizontal: 4,
    paddingTop: 12,
    borderTopWidth: 1,
    flexShrink: 0,
  },
  stickySubmitBtn: {
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '600',
  },
  linkedPurchaseBanner: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  linkedPurchaseTitle: {
    fontSize: 15,
  },
  linkedPurchaseMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  linkedPurchaseMetaText: {
    fontSize: 12,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 4,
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
});
