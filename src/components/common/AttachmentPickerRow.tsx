import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ActionSheetIOS,
  Platform,
  Image,
  Modal,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { AttachmentService, StoredAttachment } from '../../services/storage/attachmentService';
import {
  Paperclip,
  Image as ImageIcon,
  FileText,
  Eye,
  Trash2,
  CheckCircle2,
  X,
  Share2,
  RefreshCw,
} from 'lucide-react-native';

export interface AttachmentPickerRowProps {
  receiptUri?: string | null;
  onAttachmentChange: (newUri: string | null) => void;
  label?: string;
  disabled?: boolean;
}

export const AttachmentPickerRow: React.FC<AttachmentPickerRowProps> = ({
  receiptUri,
  onAttachmentChange,
  label,
  disabled = false,
}) => {
  const { colors, typography, isDarkMode } = useAppTheme();
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(false);
  const [isViewerVisible, setIsViewerVisible] = useState(false);
  const [imageError, setImageError] = useState(false);

  const displayLabel = label || t('finance.attachments.label', 'Receipt / Invoice Attachment');
  const fileName = receiptUri ? AttachmentService.getDisplayName(receiptUri) : '';
  const displayUri = AttachmentService.getDisplayUri(receiptUri);
  const isPdf = AttachmentService.isPdf(receiptUri);
  const isImg = AttachmentService.isImage(receiptUri);

  const handlePick = async (type: 'camera' | 'gallery' | 'document') => {
    try {
      setIsLoading(true);
      setImageError(false);
      let res: StoredAttachment | null = null;
      if (type === 'camera') {
        res = await AttachmentService.pickFromCamera();
      } else if (type === 'gallery') {
        res = await AttachmentService.pickFromGallery();
      } else {
        res = await AttachmentService.pickDocument();
      }

      if (res && res.uri) {
        onAttachmentChange(res.uri);
      }
    } catch (err: any) {
      Alert.alert(t('common.error', 'Error'), err?.message || 'Failed to select attachment');
    } finally {
      setIsLoading(false);
    }
  };

  const showAttachmentOptions = () => {
    if (disabled) return;

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [
            t('common.cancel', 'Cancel'),
            t('finance.attachments.camera', 'Take Photo (Camera)'),
            t('finance.attachments.gallery', 'Choose from Photo Library'),
            t('finance.attachments.document', 'Choose Document (PDF/File)'),
          ],
          cancelButtonIndex: 0,
        },
        (buttonIndex) => {
          if (buttonIndex === 1) handlePick('camera');
          else if (buttonIndex === 2) handlePick('gallery');
          else if (buttonIndex === 3) handlePick('document');
        }
      );
    } else {
      Alert.alert(
        displayLabel,
        t('finance.attachments.selectSource', 'Select source:'),
        [
          { text: t('common.cancel', 'Cancel'), style: 'cancel' },
          {
            text: t('finance.attachments.camera', 'Camera'),
            onPress: () => handlePick('camera'),
          },
          {
            text: t('finance.attachments.gallery', 'Gallery'),
            onPress: () => handlePick('gallery'),
          },
          {
            text: t('finance.attachments.document', 'Document'),
            onPress: () => handlePick('document'),
          },
        ]
      );
    }
  };

  const handleRemove = () => {
    Alert.alert(
      t('finance.attachments.removeConfirmTitle', 'Remove Attachment?'),
      t('finance.attachments.removeConfirmDesc', 'Are you sure you want to remove this attached receipt?'),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.remove', 'Remove'),
          style: 'destructive',
          onPress: () => {
            AttachmentService.deleteAttachment(receiptUri);
            onAttachmentChange(null);
          },
        },
      ]
    );
  };

  const handleView = () => {
    if (!receiptUri) return;
    AttachmentService.viewOrShareAttachment(receiptUri, fileName);
  };

  return (
    <View style={styles.container}>
      <Text
        style={[
          styles.label,
          { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
        ]}
      >
        {displayLabel}
      </Text>

      {receiptUri ? (
        <View
          style={[
            styles.attachedCard,
            {
              backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <View style={styles.fileInfoRow}>
            {isImg && !imageError ? (
              <TouchableOpacity
                onPress={() => setIsViewerVisible(true)}
                activeOpacity={0.8}
                style={styles.thumbnailWrap}
              >
                <Image
                  source={{ uri: displayUri }}
                  style={styles.thumbnail}
                  resizeMode="cover"
                  onError={() => setImageError(true)}
                />
              </TouchableOpacity>
            ) : isPdf ? (
              <View style={[styles.iconBox, { backgroundColor: '#EF444415' }]}>
                <FileText size={22} color="#EF4444" />
              </View>
            ) : (
              <View style={[styles.iconBox, { backgroundColor: '#3B82F615' }]}>
                <ImageIcon size={22} color="#3B82F6" />
              </View>
            )}
            <View style={styles.fileDetails}>
              <Text
                style={[
                  styles.fileNameText,
                  { color: colors.text, fontFamily: typography.fontFamily.medium },
                ]}
                numberOfLines={1}
                ellipsizeMode="middle"
              >
                {fileName}
              </Text>
              <View style={styles.statusPill}>
                <CheckCircle2 size={12} color="#10B981" />
                <Text style={styles.statusText}>
                  {t('finance.attachments.savedLocally', 'Saved locally')}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity
              onPress={() => {
                if (isImg && !imageError) {
                  setIsViewerVisible(true);
                } else {
                  handleView();
                }
              }}
              style={[styles.actionBtn, { backgroundColor: '#3B82F618' }]}
              accessibilityRole="button"
              accessibilityLabel="View attachment"
            >
              <Eye size={15} color="#3B82F6" />
              <Text style={[styles.actionBtnText, { color: '#3B82F6' }]}>
                {t('common.view', 'View')}
              </Text>
            </TouchableOpacity>

            {!disabled && (
              <TouchableOpacity
                onPress={showAttachmentOptions}
                style={[styles.actionBtn, { backgroundColor: '#10B98118' }]}
                accessibilityRole="button"
                accessibilityLabel="Replace attachment"
              >
                <RefreshCw size={13} color="#10B981" />
                <Text style={[styles.actionBtnText, { color: '#10B981' }]}>
                  {t('common.replace', 'Replace')}
                </Text>
              </TouchableOpacity>
            )}

            {!disabled && (
              <TouchableOpacity
                onPress={handleRemove}
                style={[styles.actionBtn, { backgroundColor: '#EF444418' }]}
                accessibilityRole="button"
                accessibilityLabel="Remove attachment"
              >
                <Trash2 size={15} color="#EF4444" />
                <Text style={[styles.actionBtnText, { color: '#EF4444' }]}>
                  {t('common.remove', 'Remove')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ) : (
        <TouchableOpacity
          onPress={showAttachmentOptions}
          disabled={disabled || isLoading}
          activeOpacity={0.7}
          style={[
            styles.uploadBtn,
            {
              backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <>
              <Paperclip size={18} color={colors.primary} style={styles.iconMargin} />
              <Text
                style={[
                  styles.uploadBtnText,
                  { color: colors.primary, fontFamily: typography.fontFamily.semiBold },
                ]}
              >
                {t('finance.attachments.addAttachment', '+ Attach Receipt / Invoice')}
              </Text>
            </>
          )}
        </TouchableOpacity>
      )}

      {/* Full Screen Image Viewer Modal */}
      {isImg && (
        <Modal
          visible={isViewerVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setIsViewerVisible(false)}
        >
          <View style={styles.viewerOverlay}>
            <View style={styles.viewerHeader}>
              <Text style={styles.viewerTitle} numberOfLines={1}>
                {fileName || 'Receipt Preview'}
              </Text>
              <View style={styles.viewerHeaderActions}>
                <TouchableOpacity
                  onPress={() => AttachmentService.viewOrShareAttachment(displayUri, fileName)}
                  style={styles.viewerIconBtn}
                  hitSlop={8}
                >
                  <Share2 size={20} color="#FFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setIsViewerVisible(false)}
                  style={styles.viewerIconBtn}
                  hitSlop={8}
                >
                  <X size={22} color="#FFF" />
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.viewerImageWrap}>
              <Image
                source={{ uri: displayUri }}
                style={styles.viewerFullImage}
                resizeMode="contain"
              />
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 6,
  },
  label: {
    fontSize: 13,
    marginBottom: 6,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    minHeight: 46,
  },
  uploadBtnText: {
    fontSize: 13,
  },
  iconMargin: {
    marginRight: 8,
  },
  attachedCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  fileInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  thumbnailWrap: {
    width: 48,
    height: 48,
    borderRadius: 8,
    overflow: 'hidden',
    marginRight: 10,
    backgroundColor: '#00000020',
  },
  thumbnail: {
    width: 48,
    height: 48,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  fileDetails: {
    flex: 1,
  },
  fileNameText: {
    fontSize: 13,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  statusText: {
    fontSize: 11,
    color: '#10B981',
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  viewerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'space-between',
  },
  viewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingBottom: 16,
    paddingHorizontal: 18,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  viewerTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
    marginRight: 12,
  },
  viewerHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  viewerIconBtn: {
    padding: 4,
  },
  viewerImageWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  viewerFullImage: {
    width: '100%',
    height: '100%',
  },
});