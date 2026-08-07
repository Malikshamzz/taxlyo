/**
 * Offline cache for onboarding draft saves.
 *
 * Every record is namespaced to the authenticated user and tax year. IndexedDB
 * is shared by browser profiles, so a browser-wide `latest` key is not safe:
 * it can show a previous user's tax data to the next signed-in user.
 */

import Dexie, { type Table } from 'dexie';
import type { OnboardingStep } from '@/features/onboarding/types';

export type OnboardingCacheScope = string;

export interface PendingStep {
  /** Auto-incremented primary key used to preserve FIFO order. */
  id?: number;
  /** Authenticated user + tax year that own this pending operation. */
  scope: OnboardingCacheScope;
  step: OnboardingStep;
  formData: Record<string, unknown>;
  mode: 'draft' | 'advance';
  sourceStep?: OnboardingStep;
  /** Unix timestamp (ms), set at enqueue time. */
  enqueuedAt: number;
  /** Incremented on each failed flush attempt; never causes silent deletion. */
  retryCount: number;
}

export interface DraftSnapshot {
  /** Scoped primary key, never a browser-wide shared `latest` record. */
  id: string;
  scope: OnboardingCacheScope;
  step: OnboardingStep;
  formData: Record<string, unknown>;
  /** Unix timestamp (ms) of the most recent local write. */
  savedAt: number;
}

export function createOnboardingCacheScope(userId: string, taxYear: number): OnboardingCacheScope {
  if (!userId.trim()) {
    throw new Error('An authenticated user is required to create an onboarding cache scope.');
  }

  return `user:${userId}:tax-year:${taxYear}`;
}

function snapshotId(scope: OnboardingCacheScope) {
  return `latest:${scope}`;
}

class OnboardingCacheDB extends Dexie {
  pending_steps!: Table<PendingStep>;
  draft_snapshot!: Table<DraftSnapshot>;

  constructor() {
    super('taxlyo_onboarding_cache');

    // Preserve the original schema so Dexie can migrate existing browsers.
    this.version(1).stores({
      pending_steps: '++id, step, enqueuedAt',
      draft_snapshot: 'id',
    });

    // V1 records intentionally have no matching scope after this upgrade and
    // are therefore never hydrated or replayed for another account. We do not
    // guess ownership of unscoped financial data.
    this.version(2).stores({
      pending_steps: '++id, scope, [scope+enqueuedAt], step, enqueuedAt',
      draft_snapshot: 'id, scope, savedAt',
    });
  }
}

/** Singleton database instance, imported only from client-side onboarding code. */
export const onboardingCacheDB = new OnboardingCacheDB();

/** Enqueue a save operation and preserve a current recovery snapshot atomically. */
export async function enqueueOfflineStep(
  scope: OnboardingCacheScope,
  step: OnboardingStep,
  formData: Record<string, unknown>,
  mode: 'draft' | 'advance',
  sourceStep?: OnboardingStep,
): Promise<void> {
  const now = Date.now();

  await onboardingCacheDB.transaction(
    'rw',
    [onboardingCacheDB.pending_steps, onboardingCacheDB.draft_snapshot],
    async () => {
      await onboardingCacheDB.pending_steps.add({
        scope,
        step,
        formData,
        mode,
        sourceStep,
        enqueuedAt: now,
        retryCount: 0,
      });

      await onboardingCacheDB.draft_snapshot.put({
        id: snapshotId(scope),
        scope,
        step,
        formData,
        savedAt: now,
      });
    },
  );
}

/**
 * Stores the latest full draft without adding a network replay operation. This
 * runs on every field change so refresh/browser close still has a recovery
 * point even if the debounced save has not fired yet.
 */
export async function saveLocalDraftSnapshot(
  scope: OnboardingCacheScope,
  step: OnboardingStep,
  formData: Record<string, unknown>,
): Promise<void> {
  await onboardingCacheDB.draft_snapshot.put({
    id: snapshotId(scope),
    scope,
    step,
    formData,
    savedAt: Date.now(),
  });
}

/** Return a recovery snapshot only for the current signed-in user/year. */
export async function getLocalDraftSnapshot(
  scope: OnboardingCacheScope,
): Promise<DraftSnapshot | undefined> {
  return onboardingCacheDB.draft_snapshot.get(snapshotId(scope));
}

/** Return the count of replay operations belonging to a specific profile. */
export async function getPendingQueueLength(scope: OnboardingCacheScope): Promise<number> {
  return onboardingCacheDB.pending_steps.where('scope').equals(scope).count();
}

/** Clear only the successfully finalized user's local onboarding state. */
export async function clearOnboardingCache(scope: OnboardingCacheScope): Promise<void> {
  await onboardingCacheDB.transaction(
    'rw',
    [onboardingCacheDB.pending_steps, onboardingCacheDB.draft_snapshot],
    async () => {
      await onboardingCacheDB.pending_steps.where('scope').equals(scope).delete();
      await onboardingCacheDB.draft_snapshot.delete(snapshotId(scope));
    },
  );
}
