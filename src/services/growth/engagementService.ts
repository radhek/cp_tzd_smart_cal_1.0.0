import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { analyticsService } from '../analytics/AnalyticsService';
import {
  EngagementState,
  createInitialEngagementState,
  isInNewUserGracePeriod,
  normalizeEngagementState,
  shouldRequestReview,
} from './engagementPolicy';

const STORAGE_KEY = 'smart-calc-engagement-v1';

/**
 * Tracks lifetime usage on this device to:
 * - keep interstitial ads away from brand-new users, and
 * - ask for an in-app review at a good moment (never from a button press).
 */
class EngagementService {
  private state: EngagementState | null = null;
  private loadPromise: Promise<void> | null = null;

  initialize(): Promise<void> {
    if (!this.loadPromise) {
      this.loadPromise = this.load();
    }
    return this.loadPromise;
  }

  private async load() {
    const now = Date.now();
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      this.state = raw ? normalizeEngagementState(JSON.parse(raw), now) : createInitialEngagementState(now);
    } catch (e) {
      console.warn('[Engagement] Failed to load state, starting fresh:', e);
      this.state = createInitialEngagementState(now);
    }
    this.persist();
  }

  private persist() {
    if (!this.state) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)).catch((e) => {
      console.warn('[Engagement] Failed to save state:', e);
    });
  }

  /** True while interstitial ads must be suppressed for a new user. */
  isInNewUserGracePeriod(): boolean {
    return isInNewUserGracePeriod(this.state, Date.now());
  }

  /** Records one successful calculation. */
  recordCalculation() {
    if (!this.state) return;
    this.state = { ...this.state, lifetimeCalculations: this.state.lifetimeCalculations + 1 };
    this.persist();
  }

  /**
   * Requests the native review sheet if the policy allows it.
   * The OS decides whether the sheet is actually displayed (it is quota-limited).
   */
  async maybeRequestReview(): Promise<boolean> {
    if (!shouldRequestReview(this.state, Date.now())) return false;
    try {
      if (!(await StoreReview.isAvailableAsync())) return false;
      if (!(await StoreReview.hasAction())) return false;

      // Record before requesting so a crash or dismissal never causes repeated prompts.
      const now = Date.now();
      this.state = {
        ...this.state!,
        reviewRequestCount: this.state!.reviewRequestCount + 1,
        lastReviewRequestAt: now,
      };
      this.persist();

      analyticsService.trackEvent('review_prompt_requested', {
        request_number: this.state.reviewRequestCount,
        lifetime_calculations: this.state.lifetimeCalculations,
      });
      await StoreReview.requestReview();
      return true;
    } catch (e) {
      console.warn('[Engagement] Review request failed:', e);
      return false;
    }
  }

  getStateSnapshot(): EngagementState | null {
    return this.state ? { ...this.state } : null;
  }
}

export const engagementService = new EngagementService();
