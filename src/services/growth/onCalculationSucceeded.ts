import { adsService } from '../ads/AdsService';
import { engagementService } from './engagementService';

/** Delay so the user sees their result before any review sheet appears. */
const REVIEW_PROMPT_DELAY_MS = 1500;

/**
 * Single hook for "a calculation finished successfully".
 * Updates the ad counter, lifetime usage, and may request an in-app review.
 */
export function onCalculationSucceeded() {
  adsService.onCalculationCompleted();
  engagementService.recordCalculation();

  setTimeout(() => {
    if (adsService.isShowingInterstitial()) return;
    engagementService.maybeRequestReview();
  }, REVIEW_PROMPT_DELAY_MS);
}
