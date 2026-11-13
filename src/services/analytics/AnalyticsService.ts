import {
  Analytics,
  getAnalytics,
  logEvent,
  setAnalyticsCollectionEnabled,
} from '@react-native-firebase/analytics';
import { AnalyticsEventName, BaseEventParams } from './events';

class AnalyticsService {
  private isInitialized = false;
  private analyticsInstance: Analytics | null = null;

  async initialize() {
    try {
      const analyticsInstance = getAnalytics();
      // Firebase Analytics auto-initializes, but we can configure settings here
      await setAnalyticsCollectionEnabled(analyticsInstance, true);
      this.analyticsInstance = analyticsInstance;
      this.isInitialized = true;
      if (__DEV__) {
        console.log('[Analytics] Initialized in DEV mode');
      }
    } catch (e) {
      console.warn('[Analytics] Failed to initialize', e);
    }
  }

  async trackEvent<T extends BaseEventParams>(name: AnalyticsEventName, params?: T) {
    if (!this.isInitialized || !this.analyticsInstance) return;

    try {
      // Filter out any undefined values just in case
      const cleanParams: { [key: string]: any } = {};
      if (params) {
        for (const key in params) {
          if (params[key] !== undefined) {
            cleanParams[key] = params[key];
          }
        }
      }

      if (__DEV__) {
        console.log(`[Analytics] Event: ${name}`, cleanParams);
      }
      
      logEvent(this.analyticsInstance, name as string, cleanParams);
    } catch (e) {
      console.warn(`[Analytics] Failed to track event ${name}`, e);
    }
  }
}

export const analyticsService = new AnalyticsService();
