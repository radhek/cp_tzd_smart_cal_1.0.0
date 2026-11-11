import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

export interface StoredAttachment {
  uri: string;
  name: string;
  size?: number;
  mimeType?: string;
}

const ATTACHMENTS_DIR = `${FileSystem.documentDirectory}attachments/`;
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB limit

export class AttachmentService {
  /**
   * Ensures the persistent attachments directory exists.
   */
  static async ensureDirectoryExists(): Promise<void> {
    try {
      const dirInfo = await FileSystem.getInfoAsync(ATTACHMENTS_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(ATTACHMENTS_DIR, { intermediates: true });
      }
    } catch (error) {
      console.warn('[AttachmentService] Directory check error:', error);
    }
  }

  /**
   * Pick an image using the Camera.
   */
  static async pickFromCamera(): Promise<StoredAttachment | null> {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Permission Required',
          'Camera access is required to capture photos of receipts or bills.'
        );
        return null;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return null;
      }

      const asset = result.assets[0];
      return await this.saveFileToPermanentStorage(
        asset.uri,
        asset.fileName || `receipt_cam_${Date.now()}.jpg`,
        asset.mimeType || 'image/jpeg',
        asset.fileSize
      );
    } catch (err: any) {
      console.error('[AttachmentService] pickFromCamera error:', err);
      Alert.alert('Error', err?.message || 'Failed to capture photo');
      return null;
    }
  }

  /**
   * Pick an image from the Photo Gallery.
   */
  static async pickFromGallery(): Promise<StoredAttachment | null> {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Permission Required',
          'Photo library access is required to attach receipt images.'
        );
        return null;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.85,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return null;
      }

      const asset = result.assets[0];
      return await this.saveFileToPermanentStorage(
        asset.uri,
        asset.fileName || `receipt_img_${Date.now()}.jpg`,
        asset.mimeType || 'image/jpeg',
        asset.fileSize
      );
    } catch (err: any) {
      console.error('[AttachmentService] pickFromGallery error:', err);
      Alert.alert('Error', err?.message || 'Failed to choose image');
      return null;
    }
  }

  /**
   * Pick a document (PDF, DOC, Images) via system Document Picker.
   */
  static async pickDocument(): Promise<StoredAttachment | null> {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return null;
      }

      const asset = result.assets[0];
      if (asset.size && asset.size > MAX_FILE_SIZE_BYTES) {
        Alert.alert(
          'File Too Large',
          'Selected file exceeds the maximum 25 MB limit. Please select a smaller file.'
        );
        return null;
      }

      return await this.saveFileToPermanentStorage(
        asset.uri,
        asset.name || `receipt_doc_${Date.now()}`,
        asset.mimeType || 'application/octet-stream',
        asset.size
      );
    } catch (err: any) {
      console.error('[AttachmentService] pickDocument error:', err);
      Alert.alert('Error', err?.message || 'Failed to pick document');
      return null;
    }
  }

  /**
   * Copies a temporary picker URI (Android content:// or cache file)
   * into the app's persistent documentDirectory.
   */
  static async saveFileToPermanentStorage(
    sourceUri: string,
    originalName: string,
    mimeType?: string,
    size?: number
  ): Promise<StoredAttachment | null> {
    try {
      await this.ensureDirectoryExists();

      // Sanitize filename
      const ext = originalName.includes('.')
        ? originalName.split('.').pop()?.toLowerCase() || 'jpg'
        : mimeType === 'application/pdf'
        ? 'pdf'
        : 'jpg';
      
      const cleanBase = originalName
        .replace(/\.[^/.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30);
      
      const uniqueFileName = `${cleanBase}_${Date.now()}.${ext}`;
      const destinationUri = `${ATTACHMENTS_DIR}${uniqueFileName}`;

      // Check file size if available
      if (size && size > MAX_FILE_SIZE_BYTES) {
        Alert.alert('File Too Large', 'Maximum allowed attachment size is 25 MB.');
        return null;
      }

      // Copy file into persistent application document directory
      await FileSystem.copyAsync({
        from: sourceUri,
        to: destinationUri,
      });

      // Verify copied file exists
      const info = await FileSystem.getInfoAsync(destinationUri);
      if (!info.exists) {
        throw new Error('Failed to copy file to persistent storage');
      }

      return {
        uri: destinationUri,
        name: originalName,
        size: info.size ?? size,
        mimeType: mimeType,
      };
    } catch (error: any) {
      console.error('[AttachmentService] saveFileToPermanentStorage error:', error);
      Alert.alert('Storage Error', 'Could not save attachment to permanent storage.');
      return null;
    }
  }

  /**
   * Returns a displayable/loadable URI, re-anchoring to current documentDirectory if necessary
   * (e.g. across iOS container UUID rotations or app updates).
   */
  static getDisplayUri(uri: string | null | undefined): string {
    if (!uri) return '';
    if (uri.startsWith('content://') || uri.startsWith('http://') || uri.startsWith('https://')) {
      return uri;
    }
    if (uri.includes('/attachments/')) {
      const filename = uri.split('/attachments/').pop();
      if (filename) {
        return `${ATTACHMENTS_DIR}${decodeURIComponent(filename)}`;
      }
    }
    return uri;
  }

  /**
   * Resolves the actual existing file URI on device.
   */
  static async resolveUri(uri: string | null | undefined): Promise<string | null> {
    if (!uri) return null;
    const reanchored = this.getDisplayUri(uri);
    try {
      const info = await FileSystem.getInfoAsync(reanchored);
      if (info.exists) return reanchored;
      if (reanchored !== uri) {
        const origInfo = await FileSystem.getInfoAsync(uri);
        if (origInfo.exists) return uri;
      }
    } catch (e) {
      console.warn('[AttachmentService] resolveUri error:', e);
    }
    return reanchored;
  }

  /**
   * Checks whether a URI refers to an image file.
   */
  static isImage(uriOrName: string | null | undefined): boolean {
    if (!uriOrName) return false;
    const lower = uriOrName.toLowerCase().split('?')[0];
    return (
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.png') ||
      lower.endsWith('.webp') ||
      lower.endsWith('.gif') ||
      lower.endsWith('.bmp') ||
      lower.endsWith('.heic')
    );
  }

  /**
   * Checks whether a URI refers to a PDF file.
   */
  static isPdf(uriOrName: string | null | undefined): boolean {
    if (!uriOrName) return false;
    const lower = uriOrName.toLowerCase().split('?')[0];
    return lower.endsWith('.pdf');
  }

  /**
   * Opens / previews the attachment using native sharing or viewer.
   */
  static async viewOrShareAttachment(uri: string, title?: string): Promise<void> {
    try {
      const resolved = (await this.resolveUri(uri)) || this.getDisplayUri(uri);
      const info = await FileSystem.getInfoAsync(resolved);
      if (!info.exists) {
        Alert.alert('File Missing', 'The attached file is no longer available on this device.');
        return;
      }

      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        const isPdfFile = this.isPdf(resolved);
        await Sharing.shareAsync(resolved, {
          dialogTitle: title || 'View Attachment',
          mimeType: isPdfFile ? 'application/pdf' : 'image/jpeg',
          UTI: isPdfFile ? 'com.adobe.pdf' : 'public.image',
        });
      } else {
        Alert.alert('Not Supported', 'Viewing attachments is not supported on this platform.');
      }
    } catch (err: any) {
      console.error('[AttachmentService] viewOrShareAttachment error:', err);
      Alert.alert('Error', err?.message || 'Failed to open attachment');
    }
  }

  /**
   * Safely deletes an attachment file from disk.
   */
  static async deleteAttachment(uri: string | null | undefined): Promise<void> {
    if (!uri) return;
    try {
      const resolved = (await this.resolveUri(uri)) || this.getDisplayUri(uri);
      const info = await FileSystem.getInfoAsync(resolved);
      if (info.exists) {
        await FileSystem.deleteAsync(resolved, { idempotent: true });
      }
      if (resolved !== uri) {
        const origInfo = await FileSystem.getInfoAsync(uri);
        if (origInfo.exists) {
          await FileSystem.deleteAsync(uri, { idempotent: true });
        }
      }
    } catch (err) {
      console.warn('[AttachmentService] deleteAttachment warning:', err);
    }
  }

  /**
   * Extracts clean display name from URI.
   */
  static getDisplayName(uri: string): string {
    if (!uri) return '';
    const parts = uri.split('/');
    const raw = parts[parts.length - 1];
    return decodeURIComponent(raw);
  }
}
