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
import { FinancePerson, PersonRole, CurrencyCode } from '../../types/finance';
import { X, Check, UserPlus, UserCheck } from 'lucide-react-native';

interface AddEditPersonModalProps {
  visible: boolean;
  onClose: () => void;
  personToEdit?: FinancePerson | null;
  onSuccess?: (person: FinancePerson) => void;
}

const ROLES: { id: PersonRole; labelKey: string }[] = [
  { id: 'friend', labelKey: 'finance.people.roles.friend' },
  { id: 'family', labelKey: 'finance.people.roles.family' },
  { id: 'customer', labelKey: 'finance.people.roles.customer' },
  { id: 'vendor', labelKey: 'finance.people.roles.vendor' },
  { id: 'supplier', labelKey: 'finance.people.roles.supplier' },
  { id: 'business_contact', labelKey: 'finance.people.roles.business_contact' },
  { id: 'other', labelKey: 'finance.people.roles.other' },
];

const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD'];

interface AddEditPersonContentProps {
  personToEdit?: FinancePerson | null;
  onClose: () => void;
  onSuccess?: (person: FinancePerson) => void;
}

const AddEditPersonContent: React.FC<AddEditPersonContentProps> = ({
  personToEdit,
  onClose,
  onSuccess,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { createPerson, updatePerson } = useFinanceStore();

  const [name, setName] = useState(personToEdit?.name || '');
  const [phone, setPhone] = useState(personToEdit?.phone || '');
  const [email, setEmail] = useState(personToEdit?.email || '');
  const [address, setAddress] = useState(personToEdit?.address || '');
  const [role, setRole] = useState<PersonRole>(personToEdit?.role || 'friend');
  const [currencyPreference, setCurrencyPreference] = useState<CurrencyCode>(
    personToEdit?.currencyPreference || 'INR'
  );
  const [notes, setNotes] = useState(personToEdit?.notes || '');
  const [isActive, setIsActive] = useState<boolean>(personToEdit ? personToEdit.isActive : true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const isEditing = !!personToEdit;

  const handleSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting) return;

    if (!name.trim()) {
      Alert.alert(t('common.error', 'Error'), t('finance.people.nameRequired', 'Please enter a name.'));
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (isEditing && personToEdit) {
        const updated = await updatePerson(personToEdit.id, {
          name: name.trim(),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          address: address.trim() || undefined,
          role,
          currencyPreference,
          notes: notes.trim() || undefined,
          isActive,
        });
        if (updated) {
          onSuccess?.(updated);
        }
      } else {
        const created = await createPerson({
          name: name.trim(),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          address: address.trim() || undefined,
          role,
          currencyPreference,
          notes: notes.trim() || undefined,
          isActive: true,
        });
        onSuccess?.(created);
      }
      onClose();
    } catch (err: any) {
      Alert.alert(t('common.error', 'Error'), err?.message || 'Failed to save contact.');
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
            {isEditing ? (
              <UserCheck size={20} color={colors.primary} />
            ) : (
              <UserPlus size={20} color={colors.primary} />
            )}
            <Text
              style={[
                styles.modalTitle,
                { color: colors.text, fontFamily: typography.fontFamily.semiBold },
              ]}
            >
              {isEditing
                ? t('finance.people.editPerson', 'Edit Contact')
                : t('finance.people.addPerson', 'Add New Contact')}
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
          {/* Contact Name */}
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {t('finance.people.name', 'Full Name')} *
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
              placeholder={t('finance.people.namePlaceholder', 'e.g. Rahul Sharma or ABC Electronics')}
              placeholderTextColor={colors.textDisabled}
              value={name}
              onChangeText={setName}
              autoFocus={!isEditing}
            />
          </View>

          {/* Contact Role */}
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {t('finance.people.role', 'Contact Type')}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillsScroll}>
              <View style={styles.pillsRow}>
                {ROLES.map((r) => {
                  const isSelected = role === r.id;
                  return (
                    <TouchableOpacity
                      key={r.id}
                      onPress={() => setRole(r.id)}
                      style={[
                        styles.rolePill,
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
                          styles.rolePillText,
                          {
                            color: isSelected ? '#FFFFFF' : colors.textSecondary,
                            fontFamily: isSelected
                              ? typography.fontFamily.semiBold
                              : typography.fontFamily.regular,
                          },
                        ]}
                      >
                        {t(r.labelKey, r.id)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          {/* Phone & Email Row */}
          <View style={styles.twoColRow}>
            <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
              <Text
                style={[
                  styles.label,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                ]}
              >
                {t('finance.people.phone', 'Phone / Mobile')}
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
                placeholder="+91 98765 43210"
                placeholderTextColor={colors.textDisabled}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
            </View>

            <View style={[styles.inputGroup, { flex: 1, marginLeft: 8 }]}>
              <Text
                style={[
                  styles.label,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                ]}
              >
                {t('finance.people.email', 'Email (Optional)')}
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
                placeholder="email@example.com"
                placeholderTextColor={colors.textDisabled}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
          </View>

          {/* Address */}
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {t('finance.people.address', 'Address / City')}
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
              placeholder={t('finance.people.addressPlaceholder', 'e.g. Shop 12, Main Market')}
              placeholderTextColor={colors.textDisabled}
              value={address}
              onChangeText={setAddress}
            />
          </View>

          {/* Preferred Currency */}
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {t('finance.people.currencyPreference', 'Preferred Currency')}
            </Text>
            <View style={styles.currencyRow}>
              {CURRENCIES.map((c) => {
                const isSelected = currencyPreference === c;
                return (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setCurrencyPreference(c)}
                    style={[
                      styles.currencyPill,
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
                        styles.currencyPillText,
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
          </View>

          {/* Active / Inactive Status (When Editing) */}
          {isEditing && (
            <View style={styles.inputGroup}>
              <Text
                style={[
                  styles.label,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                ]}
              >
                {t('finance.people.status', 'Status')}
              </Text>
              <View style={styles.statusRow}>
                <TouchableOpacity
                  onPress={() => setIsActive(true)}
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: isActive
                        ? '#00D09C20'
                        : isDarkMode
                        ? '#132A3E'
                        : colors.surfaceElevated,
                      borderColor: isActive ? '#00D09C' : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      {
                        color: isActive ? '#00D09C' : colors.textSecondary,
                        fontFamily: isActive
                          ? typography.fontFamily.semiBold
                          : typography.fontFamily.regular,
                      },
                    ]}
                  >
                    {t('finance.people.active', 'Active')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setIsActive(false)}
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: !isActive
                        ? '#FF6B6B20'
                        : isDarkMode
                        ? '#132A3E'
                        : colors.surfaceElevated,
                      borderColor: !isActive ? '#FF6B6B' : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      {
                        color: !isActive ? '#FF6B6B' : colors.textSecondary,
                        fontFamily: !isActive
                          ? typography.fontFamily.semiBold
                          : typography.fontFamily.regular,
                      },
                    ]}
                  >
                    {t('finance.people.inactive', 'Inactive / Archived')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Notes */}
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {t('finance.people.notes', 'Notes')}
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
              placeholder={t('finance.people.notesPlaceholder', 'Add relevant notes or references...')}
              placeholderTextColor={colors.textDisabled}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={3}
            />
          </View>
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
            disabled={isSubmitting}
            style={[
              styles.submitBtn,
              { backgroundColor: colors.primary, opacity: isSubmitting ? 0.7 : 1 },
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
                ? t('common.saving', 'Saving...')
                : isEditing
                ? t('common.save', 'Save Changes')
                : t('common.save', 'Add Contact')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export const AddEditPersonModal: React.FC<AddEditPersonModalProps> = ({
  visible,
  onClose,
  personToEdit,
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
      <AddEditPersonContent
        key={personToEdit ? personToEdit.id : 'new-person'}
        personToEdit={personToEdit}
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
    maxHeight: '90%',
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
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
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
    minHeight: 70,
    textAlignVertical: 'top',
  },
  twoColRow: {
    flexDirection: 'row',
  },
  pillsScroll: {
    flexDirection: 'row',
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rolePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  rolePillText: {
    fontSize: 12,
  },
  currencyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  currencyPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  currencyPillText: {
    fontSize: 13,
  },
  statusRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statusPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 13,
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
