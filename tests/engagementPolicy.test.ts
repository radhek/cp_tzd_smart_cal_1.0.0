import { test } from 'node:test';
import assert from 'node:assert';
import {
  createInitialEngagementState,
  normalizeEngagementState,
  isInNewUserGracePeriod,
  shouldRequestReview,
  GRACE_PERIOD_MS,
  GRACE_PERIOD_MIN_CALCULATIONS,
  REVIEW_MIN_CALCULATIONS,
  REVIEW_MAX_REQUESTS,
  REVIEW_MIN_INTERVAL_MS,
} from '../src/services/growth/engagementPolicy';

const T0 = 1_800_000_000_000;

test('grace period: unknown state blocks interstitials', () => {
  assert.strictEqual(isInNewUserGracePeriod(null, T0), true);
});

test('grace period: brand-new user is protected', () => {
  const s = createInitialEngagementState(T0);
  assert.strictEqual(isInNewUserGracePeriod(s, T0), true);
});

test('grace period: heavy use on day one stays protected until 48h pass', () => {
  const s = { ...createInitialEngagementState(T0), lifetimeCalculations: 50 };
  assert.strictEqual(isInNewUserGracePeriod(s, T0 + GRACE_PERIOD_MS - 1), true);
  assert.strictEqual(isInNewUserGracePeriod(s, T0 + GRACE_PERIOD_MS), false);
});

test('grace period: old install with few calculations stays protected', () => {
  const s = { ...createInitialEngagementState(T0), lifetimeCalculations: GRACE_PERIOD_MIN_CALCULATIONS - 1 };
  assert.strictEqual(isInNewUserGracePeriod(s, T0 + 30 * GRACE_PERIOD_MS), true);
  const s2 = { ...s, lifetimeCalculations: GRACE_PERIOD_MIN_CALCULATIONS };
  assert.strictEqual(isInNewUserGracePeriod(s2, T0 + 30 * GRACE_PERIOD_MS), false);
});

test('review: not before minimum calculations', () => {
  const s = { ...createInitialEngagementState(T0), lifetimeCalculations: REVIEW_MIN_CALCULATIONS - 1 };
  assert.strictEqual(shouldRequestReview(s, T0), false);
  assert.strictEqual(shouldRequestReview({ ...s, lifetimeCalculations: REVIEW_MIN_CALCULATIONS }, T0), true);
});

test('review: respects interval and lifetime cap', () => {
  const base = { ...createInitialEngagementState(T0), lifetimeCalculations: 20 };
  const asked = { ...base, reviewRequestCount: 1, lastReviewRequestAt: T0 };
  assert.strictEqual(shouldRequestReview(asked, T0 + REVIEW_MIN_INTERVAL_MS - 1), false);
  assert.strictEqual(shouldRequestReview(asked, T0 + REVIEW_MIN_INTERVAL_MS), true);
  const capped = { ...asked, reviewRequestCount: REVIEW_MAX_REQUESTS };
  assert.strictEqual(shouldRequestReview(capped, T0 + 10 * REVIEW_MIN_INTERVAL_MS), false);
  assert.strictEqual(shouldRequestReview(null, T0), false);
});

test('normalize: repairs corrupted persisted state', () => {
  assert.deepStrictEqual(normalizeEngagementState(null, T0), createInitialEngagementState(T0));
  assert.deepStrictEqual(normalizeEngagementState('junk', T0), createInitialEngagementState(T0));
  const s = normalizeEngagementState(
    { firstOpenAt: 'x', lifetimeCalculations: 7.9, reviewRequestCount: -2, lastReviewRequestAt: NaN },
    T0
  );
  assert.deepStrictEqual(s, { firstOpenAt: T0, lifetimeCalculations: 7, reviewRequestCount: 0, lastReviewRequestAt: 0 });
  const kept = normalizeEngagementState(
    { firstOpenAt: 123, lifetimeCalculations: 4, reviewRequestCount: 1, lastReviewRequestAt: 456 },
    T0
  );
  assert.deepStrictEqual(kept, { firstOpenAt: 123, lifetimeCalculations: 4, reviewRequestCount: 1, lastReviewRequestAt: 456 });
});
