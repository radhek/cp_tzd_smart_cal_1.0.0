/**
 * Pure, platform-free rules for new-user ad grace period and in-app review prompts.
 * Kept free of React Native imports so it can be unit tested with plain Node.
 */

export interface EngagementState {
  /** Epoch ms of the first app open recorded on this device. */
  firstOpenAt: number;
  /** Successful calculations completed since install. */
  lifetimeCalculations: number;
  /** How many times the native review prompt has been requested. */
  reviewRequestCount: number;
  /** Epoch ms of the last review prompt request (0 = never). */
  lastReviewRequestAt: number;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** New users see no interstitial ads until BOTH limits have passed. */
export const GRACE_PERIOD_MS = 48 * HOUR_MS;
export const GRACE_PERIOD_MIN_CALCULATIONS = 10;

/** Ask for a review after this many successful calculations. */
export const REVIEW_MIN_CALCULATIONS = 5;
/** Never ask more than this many times in total. */
export const REVIEW_MAX_REQUESTS = 3;
/** Minimum gap between two review requests. */
export const REVIEW_MIN_INTERVAL_MS = 60 * DAY_MS;

export function createInitialEngagementState(now: number): EngagementState {
  return {
    firstOpenAt: now,
    lifetimeCalculations: 0,
    reviewRequestCount: 0,
    lastReviewRequestAt: 0,
  };
}

/** Restores a persisted state, repairing missing or corrupted fields. */
export function normalizeEngagementState(raw: unknown, now: number): EngagementState {
  const fallback = createInitialEngagementState(now);
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, def: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : def;
  return {
    firstOpenAt: num(r.firstOpenAt, now),
    lifetimeCalculations: Math.floor(num(r.lifetimeCalculations, 0)),
    reviewRequestCount: Math.floor(num(r.reviewRequestCount, 0)),
    lastReviewRequestAt: num(r.lastReviewRequestAt, 0),
  };
}

/**
 * True while the user is still new: interstitial ads must not be shown.
 * When state is unknown (not yet loaded) we stay on the safe side and block interstitials.
 */
export function isInNewUserGracePeriod(state: EngagementState | null, now: number): boolean {
  if (!state) return true;
  const ageMs = now - state.firstOpenAt;
  return ageMs < GRACE_PERIOD_MS || state.lifetimeCalculations < GRACE_PERIOD_MIN_CALCULATIONS;
}

/** True when it is a good moment to request the native in-app review prompt. */
export function shouldRequestReview(state: EngagementState | null, now: number): boolean {
  if (!state) return false;
  if (state.lifetimeCalculations < REVIEW_MIN_CALCULATIONS) return false;
  if (state.reviewRequestCount >= REVIEW_MAX_REQUESTS) return false;
  if (state.lastReviewRequestAt > 0 && now - state.lastReviewRequestAt < REVIEW_MIN_INTERVAL_MS) {
    return false;
  }
  return true;
}
