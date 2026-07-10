/**
 * Offline cache for onboarding step saves.
 *
 * Uses Dexie (IndexedDB) to queue save operations when the browser is offline.
 * The `useOfflineSync` hook flushes the `pending_steps` table in FIFO order
 * when connectivity is restored via `window.online` events.
 *
 * Tables:
 *  - pending_steps   : FIFO queue of saveStepAction payloads
 *  - draft_snapshot  : The latest full form state for fast recovery on page reload
 */

import Dexie, { type Table } from 'dexie';
import type { OnboardingStep } from '@/features/onboarding/types';

// ---------------------------------------------------------------------------
// Table row shapes
// ---------------------------------------------------------------------------

export interface PendingStep {
  /** Auto-incremented primary key – used to preserve FIFO order */
  id?: number;
  step: OnboardingStep;
  formData: Record<string, unknown>;
  mode: 'draft' | 'advance';
  sourceStep?: OnboardingStep;
  /** Unix timestamp (ms) – set at enqueue time */
  enqueuedAt: number;
  /** Incremented on each failed flush attempt */
  retryCount: number;
}

export interface DraftSnapshot {
  /** Always stored under the key `'latest'` */
  id: string;
  step: OnboardingStep;
  formData: Record<string, unknown>;
  /** Unix timestamp (ms) of last local write */
  savedAt: number;
}

// ---------------------------------------------------------------------------
// Database class
// ---------------------------------------------------------------------------

class OnboardingCacheDB extends Dexie {
  pending_steps!: Table<PendingStep>;
  draft_snapshot!: Table<DraftSnapshot>;

  constructor() {
    super('taxlyo_onboarding_cache');
    this.version(1).stores({
      // `++id` → auto-increment PK, indexed on step and enqueuedAt for ordering
      pending_steps: '++id, step, enqueuedAt',
      // `id` is the PK; always a single row with id='latest'
      draft_snapshot: 'id',
    });
  }
}

/** Singleton DB instance – safe to import anywhere in client code */
export const onboardingCacheDB = new OnboardingCacheDB();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Enqueue a save operation for later sync.
 * Also updates the draft_snapshot with the latest form state.
 */
export async function enqueueOfflineStep(
  step: OnboardingStep,
  formData: Record<string, unknown>,
  mode: 'draft' | 'advance',
  sourceStep?: OnboardingStep,
): Promise<void> {
  await onboardingCacheDB.transaction(
    'rw',
    [onboardingCacheDB.pending_steps, onboardingCacheDB.draft_snapshot],
    async () => {
      await onboardingCacheDB.pending_steps.add({
        step,
        formData,
        mode,
        sourceStep,
        enqueuedAt: Date.now(),
        retryCount: 0,
      });

      await onboardingCacheDB.draft_snapshot.put({
        id: 'latest',
        step,
        formData,
        savedAt: Date.now(),
      });
    },
  );
}

/**
 * Stores the latest full draft without adding a sync operation.
 * This is used on every field change so refresh/browser close has a local
 * recovery point even if the debounced network save has not fired yet.
 */
export async function saveLocalDraftSnapshot(
  step: OnboardingStep,
  formData: Record<string, unknown>,
): Promise<void> {
  await onboardingCacheDB.draft_snapshot.put({
    id: 'latest',
    step,
    formData,
    savedAt: Date.now(),
  });
}

/**
 * Returns the locally cached draft snapshot, if any.
 * Used to seed the form on page load when the server session is unavailable.
 */
export async function getLocalDraftSnapshot(): Promise<DraftSnapshot | undefined> {
  return onboardingCacheDB.draft_snapshot.get('latest');
}

/**
 * Returns the count of operations waiting to be synced.
 */
export async function getPendingQueueLength(): Promise<number> {
  return onboardingCacheDB.pending_steps.count();
}

/**
 * Clears all offline state (call after a successful finalize).
 */
export async function clearOnboardingCache(): Promise<void> {
  await onboardingCacheDB.transaction(
    'rw',
    [onboardingCacheDB.pending_steps, onboardingCacheDB.draft_snapshot],
    async () => {
      await onboardingCacheDB.pending_steps.clear();
      await onboardingCacheDB.draft_snapshot.clear();
    },
  );
}
