import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../theme/useAppTheme';
import { X } from 'lucide-react-native';

export interface ResponsiveModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  animationType?: 'none' | 'slide' | 'fade';
  maxHeightRatio?: number; // 0.5 to 0.95
}

export const ResponsiveModal: React.FC<ResponsiveModalProps> = ({
  visible,
  onClose,
  title,
  icon,
  children,
  footer,
  animationType = 'slide',
  maxHeightRatio = 0.90,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  if (!visible) return null;

  const modalMaxHeight = Math.min(windowHeight * maxHeightRatio, windowHeight - insets.top - 16);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={animationType}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardAvoid}
        >
          <View
            style={[
              styles.contentCard,
              {
                maxHeight: modalMaxHeight,
                backgroundColor: isDarkMode ? '#0F1E2E' : colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            {/* Modal Header */}
            <View style={[styles.header, { borderBottomColor: colors.borderSubtle }]}>
              <View style={styles.headerLeft}>
                {icon && <View style={styles.iconBox}>{icon}</View>}
                <Text
                  style={[
                    styles.title,
                    { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                  ]}
                  numberOfLines={1}
                >
                  {title}
                </Text>
              </View>
              <TouchableOpacity
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close modal"
              >
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Scrollable Form Body */}
            <ScrollView
              style={styles.bodyScroll}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>

            {/* Sticky Bottom Actions */}
            {footer && (
              <View
                style={[
                  styles.footerWrap,
                  {
                    borderTopColor: colors.borderSubtle,
                    backgroundColor: isDarkMode ? '#0A1826' : colors.surface,
                    paddingBottom: Math.max(14, insets.bottom + 8),
                  },
                ]}
              >
                {footer}
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  keyboardAvoid: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  contentCard: {
    width: '100%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    flexShrink: 0,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  iconBox: {
    marginRight: 10,
  },
  title: {
    fontSize: 18,
    flexShrink: 1,
  },
  closeBtn: {
    padding: 4,
  },
  bodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  footerWrap: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    flexShrink: 0,
  },
});
