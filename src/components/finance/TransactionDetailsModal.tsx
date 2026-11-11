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
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useFinanceStore } from '../../store/useFinanceStore';
import {
  FinanceTransaction,
  TransactionType,
  PaymentMethod,
} from '../../types/finance';
import {
  parseCurrencyInput,
  formatCurrency,
  formatCurrencyAmountOnly,
} from '../../utils/currencyUtils';
import { AttachmentService } from '../../services/storage/attachmentService';
import { AttachmentPickerRow } from '../common/AttachmentPickerRow';
import {
  X,
  TrendingDown,
  TrendingUp,
  RotateCw,
  Edit2,
  Trash2,
  Ban,
  Check,
  Eye,
  Paperclip,
  Calendar,
  CreditCard,
  Tag,
  User,
  Share2,
} from 'lucide-react-native';

export interface TransactionDetailsModalProps {
  visible: boolean;
  transaction: FinanceTransaction | null;
  onClose: () => void;
  onSuccess?: () => void;
  initialMode?: 'view' | 'edit';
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

export const TransactionDetailsModal: React.FC<TransactionDetailsModalProps> = ({
  visible,
  transaction,
  onClose,
  onSuccess,
  initialMode = 'view',
}) => {
  if (!visible || !transaction) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <TransactionDetailsContent
        key={`${transaction.id}_${initialMode}`}
        transaction={transaction}
        onClose={onClose}
        onSuccess={onSuccess}
        initialMode={initialMode}
      />
    </Modal>
  );
};

interface ContentProps {
  transaction: FinanceTransaction;
  onClose: () => void;
  onSuccess?: () => void;
  initialMode: 'view' | 'edit';
}

const TransactionDetailsContent: React.FC<ContentProps> = ({
  transaction,
  onClose,
  onSuccess,
  initialMode,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const {
    categories,
    people,
    updateTransaction,
    voidTransaction,
    deleteTransaction,
  } = useFinanceStore();

  const [mode, setMode] = useState<'view' | 'edit'>(initialMode);

  // Edit form states
  const [title, setTitle] = useState(transaction.title);
  const [amountStr, setAmountStr] = useState(() =>
    formatCurrencyAmountOnly(transaction.amount)
  );
  const [type, setType] = useState<TransactionType>(transaction.type);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    transaction.paymentMethod
  );
  const [categoryId, setCategoryId] = useState<string | null>(
    transaction.categoryId || null
  );
  const [personId, setPersonId] = useState<string | null>(
    transaction.personId || null
  );
  const [referenceNo, setReferenceNo] = useState(transaction.referenceNo || '');
  const [notes, setNotes] = useState(transaction.notes || '');
  const [receiptUri, setReceiptUri] = useState<string | null>(
    transaction.receiptUri || null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Image viewer state
  const [isImageViewerVisible, setIsImageViewerVisible] = useState(false);

  const category = useMemo(() => {
    return categories.find((c) => c.id === (mode === 'edit' ? categoryId : transaction.categoryId));
  }, [categories, categoryId, transaction.categoryId, mode]);

  const person = useMemo(() => {
    return people.find((p) => p.id === (mode === 'edit' ? personId : transaction.personId));
  }, [people, personId, transaction.personId, mode]);

  const isIncome =
    (mode === 'edit' ? type : transaction.type) === 'income' ||
    (mode === 'edit' ? type : transaction.type) === 'money_received';

  const typeColor = isIncome ? '#10B981' : '#EF4444';

  const handleSave = async () => {
    if (isSubmittingRef.current || isSubmitting) return;

    if (!title.trim()) {
      Alert.alert(t('common.error', 'Error'), 'Please enter a title');
      return;
    }
    const minorAmount = parseCurrencyInput(amountStr);
    if (minorAmount <= 0) {
      Alert.alert(t('common.error', 'Error'), 'Please enter a valid amount greater than 0');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      await updateTransaction(transaction.id, {
        title: title.trim(),
        amount: minorAmount,
        type,
        paymentMethod,
        categoryId,
        personId,
        referenceNo: referenceNo.trim() || null,
        notes: notes.trim(),
        receiptUri: receiptUri || null,
      });

      onSuccess?.();
      setMode('view');
    } catch (err: any) {
      Alert.alert(t('common.error', 'Error'), err?.message || 'Failed to update transaction');
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const handleVoid = () => {
    Alert.alert(
      'Void Transaction',
      `Are you sure you want to void "${transaction.title}"? This will cancel its financial effect.`,
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: 'Void',
          style: 'destructive',
          onPress: async () => {
            try {
              await voidTransaction(transaction.id);
              onSuccess?.();
              onClose();
            } catch (err: any) {
              Alert.alert(t('common.error', 'Error'), err?.message || 'Failed to void transaction');
            }
          },
        },
      ]
    );
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete Transaction',
      `Are you sure you want to permanently delete "${transaction.title}" and its attached receipt? This cannot be undone.`,
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.delete', 'Delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              if (receiptUri) {
                await AttachmentService.deleteAttachment(receiptUri);
              }
              await deleteTransaction(transaction.id);
              onSuccess?.();
              onClose();
            } catch (err: any) {
              Alert.alert(t('common.error', 'Error'), err?.message || 'Failed to delete transaction');
            }
          },
        },
      ]
    );
  };

  const handleQuickAddAttachment = async () => {
    try {
      const res = await AttachmentService.pickFromGallery();
      if (res && res.uri) {
        setReceiptUri(res.uri);
        await updateTransaction(transaction.id, { receiptUri: res.uri });
        onSuccess?.();
      }
    } catch (err: any) {
      Alert.alert(t('common.error', 'Error'), err?.message || 'Failed to attach image');
    }
  };

  const handleQuickRemoveAttachment = () => {
    Alert.alert(
      t('finance.attachments.removeConfirmTitle', 'Remove Attachment?'),
      t('finance.attachments.removeConfirmDesc', 'Are you sure you want to remove this attached receipt?'),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.remove', 'Remove'),
          style: 'destructive',
          onPress: async () => {
            if (receiptUri) {
              await AttachmentService.deleteAttachment(receiptUri);
            }
            setReceiptUri(null);
            await updateTransaction(transaction.id, { receiptUri: null });
            onSuccess?.();
          },
        },
      ]
    );
  };

  const displayUri = AttachmentService.getDisplayUri(receiptUri);
  const isImg = AttachmentService.isImage(receiptUri);
  const isPdf = AttachmentService.isPdf(receiptUri);
  const fileName = receiptUri ? AttachmentService.getDisplayName(receiptUri) : '';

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
            <View
              style={[
                styles.headerIconBubble,
                { backgroundColor: isIncome ? '#10B98118' : '#EF444418' },
              ]}
            >
              {isIncome ? (
                <TrendingUp size={18} color="#10B981" />
              ) : (
                <TrendingDown size={18} color="#EF4444" />
              )}
            </View>
            <View>
              <Text
                style={[
                  styles.headerTitle,
                  { color: colors.text, fontFamily: typography.fontFamily.bold },
                ]}
              >
                {mode === 'edit'
                  ? t('finance.transactions.editTitle', 'Edit Transaction')
                  : t('finance.transactions.detailsTitle', 'Transaction Details')}
              </Text>
              <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
                {transaction.type.replace(/_/g, ' ').toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.headerRightActions}>
            {mode === 'view' && !transaction.isVoid && (
              <TouchableOpacity
                onPress={() => setMode('edit')}
                style={[styles.headerIconBtn, { backgroundColor: colors.primary + '18' }]}
                accessibilityLabel="Edit transaction"
              >
                <Edit2 size={16} color={colors.primary} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={onClose}
              style={styles.headerCloseBtn}
              accessibilityLabel="Close modal"
            >
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Content Body */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(30, insets.bottom + 20) }]}
        >
          {mode === 'view' ? (
            <>
              {/* Amount & Status Hero Card */}
              <View
                style={[
                  styles.heroCard,
                  {
                    backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                    borderColor: colors.borderSubtle,
                  },
                ]}
              >
                <View style={styles.heroRow}>
                  <Text style={[styles.heroLabel, { color: colors.textSecondary }]}>
                    {isIncome ? 'TOTAL INCOME / RECEIVED' : 'TOTAL EXPENSE / PAID'}
                  </Text>
                  <View
                    style={[
                      styles.statusBadge,
                      {
                        backgroundColor: transaction.isVoid
                          ? '#EF444420'
                          : '#10B98120',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        {
                          color: transaction.isVoid ? '#EF4444' : '#10B981',
                          fontFamily: typography.fontFamily.bold,
                        },
                      ]}
                    >
                      {transaction.isVoid ? 'VOIDED' : 'RECORDED'}
                    </Text>
                  </View>
                </View>

                <Text
                  style={[
                    styles.heroAmount,
                    {
                      color: typeColor,
                      fontFamily: typography.fontFamily.bold,
                      textDecorationLine: transaction.isVoid ? 'line-through' : 'none',
                    },
                  ]}
                >
                  {isIncome ? '+' : '-'}
                  {formatCurrency(transaction.amount, transaction.currencyCode)}
                </Text>

                <Text
                  style={[
                    styles.heroTitle,
                    { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                  ]}
                >
                  {transaction.title}
                </Text>
              </View>

              {/* Transaction Metadata Grid */}
              <View
                style={[
                  styles.detailsCard,
                  {
                    backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                    borderColor: colors.borderSubtle,
                  },
                ]}
              >
                {/* Date */}
                <View style={styles.detailRow}>
                  <View style={styles.detailLeft}>
                    <Calendar size={16} color={colors.textSecondary} />
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                      Date & Time
                    </Text>
                  </View>
                  <Text style={[styles.detailVal, { color: colors.text }]}>
                    {new Date(transaction.transactionDate).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </Text>
                </View>

                {/* Payment Method */}
                <View style={[styles.detailRow, { borderTopColor: colors.borderSubtle }]}>
                  <View style={styles.detailLeft}>
                    <CreditCard size={16} color={colors.textSecondary} />
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                      Payment Method
                    </Text>
                  </View>
                  <View style={styles.methodBadge}>
                    <Text style={[styles.methodBadgeText, { color: colors.primary }]}>
                      {transaction.paymentMethod.toUpperCase()}
                    </Text>
                  </View>
                </View>

                {/* Category */}
                {category && (
                  <View style={[styles.detailRow, { borderTopColor: colors.borderSubtle }]}>
                    <View style={styles.detailLeft}>
                      <Tag size={16} color={category.color || colors.primary} />
                      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                        Category
                      </Text>
                    </View>
                    <View style={styles.catWrap}>
                      <View style={[styles.catDot, { backgroundColor: category.color }]} />
                      <Text style={[styles.detailVal, { color: colors.text }]}>
                        {category.name}
                      </Text>
                    </View>
                  </View>
                )}

                {/* Person */}
                {person && (
                  <View style={[styles.detailRow, { borderTopColor: colors.borderSubtle }]}>
                    <View style={styles.detailLeft}>
                      <User size={16} color={colors.textSecondary} />
                      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                        Contact
                      </Text>
                    </View>
                    <Text style={[styles.detailVal, { color: colors.text }]}>
                      {person.name} ({person.role})
                    </Text>
                  </View>
                )}

                {/* Reference No */}
                {transaction.referenceNo ? (
                  <View style={[styles.detailRow, { borderTopColor: colors.borderSubtle }]}>
                    <View style={styles.detailLeft}>
                      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                        Ref / UTR
                      </Text>
                    </View>
                    <Text style={[styles.detailVal, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
                      {transaction.referenceNo}
                    </Text>
                  </View>
                ) : null}

                {/* Notes */}
                {transaction.notes ? (
                  <View style={[styles.notesSection, { borderTopColor: colors.borderSubtle }]}>
                    <Text style={[styles.notesLabel, { color: colors.textSecondary }]}>
                      Notes & Remarks
                    </Text>
                    <Text style={[styles.notesBody, { color: colors.text }]}>
                      {transaction.notes}
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* ATTACHMENT SECTION (VIEW MODE) */}
              <View style={styles.attachmentSection}>
                <View style={styles.attachmentHeader}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                    ]}
                  >
                    Receipt / Attachment
                  </Text>
                  {receiptUri ? (
                    <TouchableOpacity
                      onPress={handleQuickRemoveAttachment}
                      style={styles.removeLink}
                    >
                      <Trash2 size={13} color="#EF4444" />
                      <Text style={[styles.removeLinkText, { color: "#EF4444" }]}>
                        Remove
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {receiptUri ? (
                  <View
                    style={[
                      styles.attachmentCard,
                      {
                        backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                        borderColor: colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={styles.attachmentCardTop}>
                      {isImg ? (
                        <TouchableOpacity
                          onPress={() => setIsImageViewerVisible(true)}
                          style={styles.attachmentThumbBox}
                        >
                          <Image
                            source={{ uri: displayUri }}
                            style={styles.attachmentThumb}
                            resizeMode="cover"
                          />
                        </TouchableOpacity>
                      ) : isPdf ? (
                        <View style={[styles.attachmentIconBox, { backgroundColor: '#EF444420' }]}>
                          <Paperclip size={24} color="#EF4444" />
                        </View>
                      ) : (
                        <View style={[styles.attachmentIconBox, { backgroundColor: '#3B82F620' }]}>
                          <Paperclip size={24} color="#3B82F6" />
                        </View>
                      )}

                      <View style={styles.attachmentMeta}>
                        <Text
                          style={[
                            styles.attachmentFileName,
                            { color: colors.text, fontFamily: typography.fontFamily.medium },
                          ]}
                          numberOfLines={1}
                          ellipsizeMode="middle"
                        >
                          {fileName}
                        </Text>
                        <Text style={[styles.attachmentStatus, { color: '#10B981' }]}>
                          Attached to transaction
                        </Text>
                      </View>
                    </View>

                    <View style={styles.attachmentCardBottom}>
                      <TouchableOpacity
                        onPress={() => {
                          if (isImg) {
                            setIsImageViewerVisible(true);
                          } else {
                            AttachmentService.viewOrShareAttachment(receiptUri, fileName);
                          }
                        }}
                        style={[styles.attachActionBtn, { backgroundColor: '#3B82F618' }]}
                      >
                        <Eye size={14} color="#3B82F6" />
                        <Text style={[styles.attachActionBtnText, { color: '#3B82F6' }]}>
                          View Full Receipt
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => AttachmentService.viewOrShareAttachment(receiptUri, fileName)}
                        style={[styles.attachActionBtn, { backgroundColor: colors.surface }]}
                      >
                        <Share2 size={14} color={colors.textSecondary} />
                        <Text style={[styles.attachActionBtnText, { color: colors.textSecondary }]}>
                          Share / Open
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={handleQuickAddAttachment}
                    style={[
                      styles.noAttachmentBox,
                      {
                        backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                        borderColor: colors.borderSubtle,
                      },
                    ]}
                  >
                    <Paperclip size={18} color={colors.primary} />
                    <Text style={[styles.noAttachmentText, { color: colors.primary }]}>
                      + Attach Receipt or Invoice
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Bottom Actions (View Mode) */}
              <View style={styles.viewActionsRow}>
                {!transaction.isVoid && (
                  <TouchableOpacity
                    onPress={handleVoid}
                    style={[styles.secondaryActionBtn, { borderColor: '#F59E0B' }]}
                  >
                    <Ban size={15} color="#F59E0B" />
                    <Text style={[styles.secondaryActionText, { color: '#F59E0B' }]}>
                      Void
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={handleDelete}
                  style={[styles.secondaryActionBtn, { borderColor: '#EF4444' }]}
                >
                  <Trash2 size={15} color="#EF4444" />
                  <Text style={[styles.secondaryActionText, { color: '#EF4444' }]}>
                    Delete
                  </Text>
                </TouchableOpacity>

                {!transaction.isVoid && (
                  <TouchableOpacity
                    onPress={() => setMode('edit')}
                    style={[styles.primaryActionBtn, { backgroundColor: colors.primary }]}
                  >
                    <Edit2 size={15} color="#FFF" />
                    <Text style={styles.primaryActionText}>
                      Edit Details
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </>
          ) : (
            <>
              {/* EDIT MODE FORM */}
              {/* Type Switcher */}
              <View style={styles.editInputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Transaction Type
                </Text>
                <View style={styles.typeTabRow}>
                  <TouchableOpacity
                    onPress={() => setType('expense')}
                    style={[
                      styles.typeTabBtn,
                      type === 'expense' && { backgroundColor: '#EF4444' },
                    ]}
                  >
                    <TrendingDown size={14} color={type === 'expense' ? '#FFF' : colors.textSecondary} />
                    <Text
                      style={[
                        styles.typeTabText,
                        { color: type === 'expense' ? '#FFF' : colors.textSecondary },
                      ]}
                    >
                      Expense
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setType('income')}
                    style={[
                      styles.typeTabBtn,
                      type === 'income' && { backgroundColor: '#10B981' },
                    ]}
                  >
                    <TrendingUp size={14} color={type === 'income' ? '#FFF' : colors.textSecondary} />
                    <Text
                      style={[
                        styles.typeTabText,
                        { color: type === 'income' ? '#FFF' : colors.textSecondary },
                      ]}
                    >
                      Income
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setType('transfer')}
                    style={[
                      styles.typeTabBtn,
                      type === 'transfer' && { backgroundColor: '#3B82F6' },
                    ]}
                  >
                    <RotateCw size={14} color={type === 'transfer' ? '#FFF' : colors.textSecondary} />
                    <Text
                      style={[
                        styles.typeTabText,
                        { color: type === 'transfer' ? '#FFF' : colors.textSecondary },
                      ]}
                    >
                      Transfer
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Title Input */}
              <View style={styles.editInputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Title / Description *
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                      color: colors.text,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Office Supplies, Groceries"
                  placeholderTextColor={colors.textDisabled}
                />
              </View>

              {/* Amount Input */}
              <View style={styles.editInputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Amount ({transaction.currencyCode}) *
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                      color: colors.text,
                      borderColor: colors.borderSubtle,
                      fontSize: 16,
                      fontWeight: '600',
                    },
                  ]}
                  value={amountStr}
                  onChangeText={setAmountStr}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={colors.textDisabled}
                />
              </View>

              {/* Payment Method */}
              <View style={styles.editInputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Payment Method
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                  {PAYMENT_METHODS.map((pm) => {
                    const isSelected = paymentMethod === pm.id;
                    return (
                      <TouchableOpacity
                        key={pm.id}
                        onPress={() => setPaymentMethod(pm.id)}
                        style={[
                          styles.chipBtn,
                          {
                            borderColor: isSelected ? colors.primary : colors.borderSubtle,
                            backgroundColor: isSelected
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
                            styles.chipBtnText,
                            {
                              color: isSelected ? colors.primary : colors.textSecondary,
                              fontWeight: isSelected ? '600' : '400',
                            },
                          ]}
                        >
                          {t(pm.labelKey, pm.id.toUpperCase())}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* Category Selector */}
              {categories.length > 0 && (
                <View style={styles.editInputGroup}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                    Category
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                    {categories.map((c) => {
                      const isSelected = categoryId === c.id;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          onPress={() => setCategoryId(isSelected ? null : c.id)}
                          style={[
                            styles.chipBtn,
                            {
                              borderColor: isSelected ? c.color : colors.borderSubtle,
                              backgroundColor: isSelected
                                ? isDarkMode
                                  ? '#1B2C3F'
                                  : '#F1F5F9'
                                : 'transparent',
                            },
                          ]}
                        >
                          <View style={[styles.catDot, { backgroundColor: c.color }]} />
                          <Text
                            style={[
                              styles.chipBtnText,
                              { color: isSelected ? colors.text : colors.textSecondary },
                            ]}
                          >
                            {c.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {/* Person / Contact Selector */}
              {people.length > 0 && (
                <View style={styles.editInputGroup}>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                    Contact / Person
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                    {people.map((p) => {
                      const isSelected = personId === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          onPress={() => setPersonId(isSelected ? null : p.id)}
                          style={[
                            styles.chipBtn,
                            {
                              borderColor: isSelected ? colors.primary : colors.borderSubtle,
                              backgroundColor: isSelected
                                ? isDarkMode
                                  ? '#1E3A5F'
                                  : '#EFF6FF'
                                : 'transparent',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipBtnText,
                              { color: isSelected ? colors.primary : colors.textSecondary },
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

              {/* Reference No */}
              <View style={styles.editInputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Reference / UTR / Cheque No.
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                      color: colors.text,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                  value={referenceNo}
                  onChangeText={setReferenceNo}
                  placeholder="e.g. UTR987654321"
                  placeholderTextColor={colors.textDisabled}
                />
              </View>

              {/* Notes */}
              <View style={styles.editInputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Notes / Remarks
                </Text>
                <TextInput
                  style={[
                    styles.textArea,
                    {
                      backgroundColor: isDarkMode ? '#172738' : '#F8FAFC',
                      color: colors.text,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                  value={notes}
                  onChangeText={setNotes}
                  multiline
                  numberOfLines={3}
                  placeholder="Additional details..."
                  placeholderTextColor={colors.textDisabled}
                />
              </View>

              {/* Full Attachment Picker & Manager in Edit Mode */}
              <View style={styles.editInputGroup}>
                <AttachmentPickerRow
                  receiptUri={receiptUri}
                  onAttachmentChange={setReceiptUri}
                  label={t('finance.attachments.label', 'Receipt / Invoice Attachment')}
                />
              </View>

              {/* Edit Mode Footer Buttons */}
              <View style={styles.editActionsRow}>
                <TouchableOpacity
                  onPress={() => setMode('view')}
                  style={[styles.cancelBtn, { borderColor: colors.borderSubtle }]}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleSave}
                  disabled={isSubmitting}
                  style={[styles.saveBtn, { backgroundColor: colors.primary }]}
                >
                  <Check size={16} color="#FFF" />
                  <Text style={styles.saveBtnText}>
                    {isSubmitting ? 'Saving...' : 'Save Changes'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </ScrollView>
      </View>

      {/* Interactive Full Screen Image Viewer Modal */}
      {isImg && (
        <Modal
          visible={isImageViewerVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setIsImageViewerVisible(false)}
        >
          <View style={styles.fullViewerOverlay}>
            <View style={styles.fullViewerHeader}>
              <Text style={styles.fullViewerTitle} numberOfLines={1}>
                {fileName || 'Receipt Preview'}
              </Text>
              <View style={styles.fullViewerActions}>
                <TouchableOpacity
                  onPress={() => AttachmentService.viewOrShareAttachment(displayUri, fileName)}
                  style={styles.viewerActionIcon}
                  hitSlop={8}
                >
                  <Share2 size={20} color="#FFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setIsImageViewerVisible(false)}
                  style={styles.viewerActionIcon}
                  hitSlop={8}
                >
                  <X size={22} color="#FFF" />
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.fullViewerImageContainer}>
              <Image
                source={{ uri: displayUri }}
                style={styles.fullViewerImage}
                resizeMode="contain"
              />
            </View>
          </View>
        </Modal>
      )}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIconBubble: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
  },
  headerSubtitle: {
    fontSize: 11,
    letterSpacing: 0.5,
    marginTop: 1,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    padding: 8,
    borderRadius: 8,
  },
  headerCloseBtn: {
    padding: 6,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  heroCard: {
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
  },
  heroAmount: {
    fontSize: 28,
    marginBottom: 6,
  },
  heroTitle: {
    fontSize: 15,
  },
  detailsCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  detailLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailLabel: {
    fontSize: 13,
  },
  detailVal: {
    fontSize: 13,
    fontWeight: '500',
  },
  methodBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#3B82F618',
  },
  methodBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  catWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  catDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  notesSection: {
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  notesLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  notesBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  attachmentSection: {
    marginBottom: 20,
  },
  attachmentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
  },
  removeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  removeLinkText: {
    fontSize: 12,
    fontWeight: '500',
  },
  attachmentCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  attachmentCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  attachmentThumbBox: {
    width: 50,
    height: 50,
    borderRadius: 8,
    overflow: 'hidden',
    marginRight: 12,
    backgroundColor: '#00000020',
  },
  attachmentThumb: {
    width: 50,
    height: 50,
  },
  attachmentIconBox: {
    width: 48,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  attachmentMeta: {
    flex: 1,
  },
  attachmentFileName: {
    fontSize: 13,
    marginBottom: 2,
  },
  attachmentStatus: {
    fontSize: 11,
    fontWeight: '500',
  },
  attachmentCardBottom: {
    flexDirection: 'row',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#00000015',
    paddingTop: 10,
  },
  attachActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
  },
  attachActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  noAttachmentBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  noAttachmentText: {
    fontSize: 13,
    fontWeight: '600',
  },
  viewActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  secondaryActionBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  primaryActionBtn: {
    flex: 1.5,
    height: 44,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryActionText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
  editInputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 6,
  },
  typeTabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  typeTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#00000010',
  },
  typeTabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  textInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 70,
  },
  horizontalScroll: {
    flexDirection: 'row',
  },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 8,
  },
  chipBtnText: {
    fontSize: 12,
  },
  editActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
  },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  saveBtn: {
    flex: 2,
    height: 46,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
  fullViewerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'space-between',
  },
  fullViewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingBottom: 16,
    paddingHorizontal: 18,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  fullViewerTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
    marginRight: 12,
  },
  fullViewerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  viewerActionIcon: {
    padding: 4,
  },
  fullViewerImageContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  fullViewerImage: {
    width: '100%',
    height: '100%',
  },
});