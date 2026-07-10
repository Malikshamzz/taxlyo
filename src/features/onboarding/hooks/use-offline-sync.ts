'use client';

/**
 * useOfflineSync
 *
 * Listens for `window.online` events via the existing `useOnlineStatus` hook
 * and flushes the IndexedDB `pending_steps` queue in FIFO order by replaying
 * each queued `saveStepAction` call.
 *
 * Returns:
 *  - `isFlushingQueue`  – true while a flush is in progress
 *  - `queueLength`      – current number of pending operations
 *  - `flushQueue`       – imperative trigger (optional, auto-fires on reconnect)
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { useOnlineStatus } from '@/hooks/use-online-status';
import {
  onboardingCacheDB,
  getPendingQueueLength,
} from '@/lib/offline/onboarding-cache';
import { saveStepAction } from '../actions/save-step';

const MAX_RETRY_COUNT = 5;

export function useOfflineSync() {
  const isOnline = useOnlineStatus();
  const [isFlushingQueue, setIsFlushingQueue] = useState(false);
  const [queueLength, setQueueLength] = useState(0);
  // Guard against concurrent flush attempts
  const isFlushingRef = useRef(false);

  /** Refresh the queue length counter from IndexedDB */
  const refreshQueueLength = useCallback(async () => {
    const count = await getPendingQueueLength();
    setQueueLength(count);
  }, []);

  /**
   * Flush all pending steps in FIFO order.
   * Failed items have their retryCount incremented; items that exceed
   * MAX_RETRY_COUNT are dropped to prevent infinite loops.
   */
  const flushQueue = useCallback(async () => {
    if (isFlushingRef.current) return;
    isFlushingRef.current = true;
    setIsFlushingQueue(true);

    try {
      const pending = await onboardingCacheDB.pending_steps
        .orderBy('enqueuedAt')
        .toArray();

      if (pending.length === 0) return;

      let successCount = 0;

      for (const item of pending) {
        // Drop permanently failed items
        if (item.retryCount >= MAX_RETRY_COUNT) {
          await onboardingCacheDB.pending_steps.delete(item.id!);
          continue;
        }

        try {
          const result = await saveStepAction(item.step, item.formData, {
            mode: item.mode,
            sourceStep: item.sourceStep,
          });

          if (result.success) {
            await onboardingCacheDB.pending_steps.delete(item.id!);
            successCount++;
          } else {
            await onboardingCacheDB.pending_steps.update(item.id!, {
              retryCount: item.retryCount + 1,
            });
          }
        } catch {
          await onboardingCacheDB.pending_steps.update(item.id!, {
            retryCount: item.retryCount + 1,
          });
        }
      }

      const remaining = await getPendingQueueLength();
      setQueueLength(remaining);

      if (successCount > 0 && remaining === 0) {
        toast.success('Your offline progress has been synced successfully.');
      } else if (remaining > 0) {
        toast.warning(`${remaining} change(s) could not be synced. Will retry on next reconnect.`);
      }
    } finally {
      isFlushingRef.current = false;
      setIsFlushingQueue(false);
    }
  }, []);

  // Auto-flush when network is restored
  useEffect(() => {
    if (isOnline) {
      flushQueue();
    }
  }, [isOnline, flushQueue]);

  // Poll queue length every 5 seconds so the UI badge stays current
  useEffect(() => {
    const initialRefresh = window.setTimeout(() => {
      void refreshQueueLength();
    }, 0);
    const interval = setInterval(refreshQueueLength, 5_000);
    return () => {
      window.clearTimeout(initialRefresh);
      clearInterval(interval);
    };
  }, [refreshQueueLength]);

  return { isFlushingQueue, queueLength, flushQueue };
}
