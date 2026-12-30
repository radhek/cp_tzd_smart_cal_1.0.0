import { Linking, Platform, Share } from 'react-native';
import type { TFunction } from 'i18next';
import { analyticsService } from '../analytics/AnalyticsService';

export const ANDROID_PACKAGE = 'com.tenzed.smartcalcapp';
export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;

/**
 * App Store listing URL. Leave empty until the iOS app is live on the App Store;
 * while empty, "Rate Us" is hidden on iOS and shared links point to Google Play.
 */
export const IOS_APP_STORE_URL: string = '';

/** Download link included in shared messages. */
export function getAppDownloadUrl(): string {
  if (Platform.OS === 'ios' && IOS_APP_STORE_URL) return IOS_APP_STORE_URL;
  return PLAY_STORE_URL;
}

/** Appends the "made with Smart Calculator" line and download link to a shared message. */
export function withShareFooter(message: string, t: TFunction): string {
  const tagline = t('growth.shareFooter', 'Calculated with Smart Calculator, free app:');
  return `${message.trimEnd()}\n\n${tagline}\n${getAppDownloadUrl()}`;
}

/** Opens the system share sheet with an invitation to download the app. */
export async function shareApp(t: TFunction): Promise<void> {
  const message = t(
    'growth.shareAppMessage',
    'I use Smart Calculator for GST, EMI, loans and udhaar (money owed) tracking. It is free and works offline. Try it:'
  );
  try {
    const result = await Share.share({ message: `${message}\n${getAppDownloadUrl()}` });
    if (result.action === Share.sharedAction) {
      analyticsService.trackEvent('app_shared', { source: 'settings' });
    }
  } catch (e) {
    console.warn('[Growth] Share app failed:', e);
  }
}

/** Whether a "Rate Us" store link is available on this platform. */
export function canOpenStoreReviewPage(): boolean {
  if (Platform.OS === 'android') return true;
  if (Platform.OS === 'ios') return !!IOS_APP_STORE_URL;
  return false;
}

/** Opens the store page so the user can write a review (used by the explicit "Rate Us" button). */
export async function openStoreReviewPage(): Promise<void> {
  analyticsService.trackEvent('rate_app_clicked', { source: 'settings' });
  try {
    if (Platform.OS === 'android') {
      const marketUrl = `market://details?id=${ANDROID_PACKAGE}&showAllReviews=true`;
      try {
        await Linking.openURL(marketUrl);
        return;
      } catch {
        // Play Store app missing: fall back to the web listing.
      }
      await Linking.openURL(`${PLAY_STORE_URL}&showAllReviews=true`);
      return;
    }
    if (Platform.OS === 'ios' && IOS_APP_STORE_URL) {
      const sep = IOS_APP_STORE_URL.includes('?') ? '&' : '?';
      await Linking.openURL(`${IOS_APP_STORE_URL}${sep}action=write-review`);
    }
  } catch (e) {
    console.warn('[Growth] Could not open store page:', e);
  }
}
