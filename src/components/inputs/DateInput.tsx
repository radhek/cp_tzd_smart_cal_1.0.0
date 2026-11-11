import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Modal } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useAppTheme } from '../../theme/useAppTheme';
import { useTranslation } from 'react-i18next';
import { Calendar } from 'lucide-react-native';

export interface DateInputProps {
  labelKey: string;
  value: Date;
  onChange: (val: Date) => void;
  errorKey?: string;
  minimumDate?: Date;
  maximumDate?: Date;
}

export function DateInput({ labelKey, value, onChange, errorKey, minimumDate, maximumDate }: DateInputProps) {
  const { colors, typography, radius, spacing } = useAppTheme();
  const { t, i18n } = useTranslation();
  const [show, setShow] = useState(false);
  const [tempDate, setTempDate] = useState<Date>(value);

  const openPicker = () => {
    setTempDate(value);
    setShow(true);
  };

  const onAndroidDateChange = (event: any, selectedDate?: Date) => {
    setShow(false);
    if (event.type === 'set' && selectedDate) {
      onChange(selectedDate);
    }
  };

  const onIosDateChange = (_event: any, selectedDate?: Date) => {
    if (selectedDate) {
      setTempDate(selectedDate);
    }
  };

  const handleIosDone = () => {
    onChange(tempDate);
    setShow(false);
  };

  const handleIosCancel = () => {
    setShow(false);
  };

  const formattedDate = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(value);

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
        {t(labelKey)}
      </Text>
      <TouchableOpacity 
        activeOpacity={0.7}
        onPress={openPicker}
        style={[
          styles.inputContainer,
          {
            backgroundColor: colors.inputBackground,
            borderColor: errorKey ? colors.error : colors.inputBorder,
            borderRadius: radius.md,
            paddingHorizontal: spacing.md,
          }
        ]}
      >
        <Calendar size={18} color={colors.textSecondary} style={styles.icon} />
        <Text style={[styles.dateText, { color: colors.text, fontFamily: typography.fontFamily.medium }]}>
          {formattedDate}
        </Text>
      </TouchableOpacity>
      
      {errorKey && (
        <Text style={[styles.errorText, { color: colors.error, fontFamily: typography.fontFamily.regular }]}>
          {t(errorKey)}
        </Text>
      )}

      {show && Platform.OS === 'android' && (
        <DateTimePicker
          value={value}
          mode="date"
          display="default"
          onChange={onAndroidDateChange}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
        />
      )}

      {show && Platform.OS === 'ios' && (
        <Modal
          transparent
          animationType="fade"
          visible={show}
          onRequestClose={handleIosCancel}
        >
          <View style={styles.iosModalOverlay}>
            <TouchableOpacity 
              style={StyleSheet.absoluteFill} 
              activeOpacity={1} 
              onPress={handleIosCancel} 
            />
            <View style={[styles.iosModalContent, { backgroundColor: colors.surface, borderTopColor: colors.borderSubtle }]}>
              <View style={[styles.iosToolbar, { borderBottomColor: colors.borderSubtle }]}>
                <TouchableOpacity onPress={handleIosCancel} style={styles.iosToolbarButton}>
                  <Text style={[styles.iosCancelText, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                    {t('common.cancel', 'Cancel')}
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.iosToolbarTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                  {t(labelKey)}
                </Text>
                <TouchableOpacity onPress={handleIosDone} style={styles.iosToolbarButton}>
                  <Text style={[styles.iosDoneText, { color: colors.primary, fontFamily: typography.fontFamily.bold }]}>
                    {t('common.done', 'Done')}
                  </Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={tempDate}
                mode="date"
                display="spinner"
                onChange={onIosDateChange}
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                textColor={colors.text}
                style={styles.iosPicker}
              />
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    marginBottom: 8,
    letterSpacing: 0.2,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    height: 52,
  },
  icon: {
    marginRight: 12,
  },
  dateText: {
    fontSize: 15,
    flex: 1,
  },
  errorText: {
    marginTop: 6,
    fontSize: 12,
  },
  iosModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  iosModalContent: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    paddingBottom: 24,
  },
  iosToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  iosToolbarButton: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  iosToolbarTitle: {
    fontSize: 15,
  },
  iosCancelText: {
    fontSize: 15,
  },
  iosDoneText: {
    fontSize: 15,
  },
  iosPicker: {
    height: 200,
    width: '100%',
  },
});
