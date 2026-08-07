'use client';

/**
 * Replays offline onboarding writes in FIFO order for one authenticated profile.
 * Failed entries are retained indefinitely (with a retry counter) rather than
 * being silently discarded after an arbitrary number of attempts.
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { useOnlineStatus } from '@/hooks/use-online-status';
import {
  onboardingCacheDB,
  getPendingQueueLength,
  type OnboardingCacheScope,
} from '@/lib/offline/onboarding-cache';
import { saveStepAction } from '../actions/save-step';

interface UseOfflineSyncOptions {
  cacheScope: OnboardingCacheScope;
}

export function useOfflineSync({ cacheScope }: UseOfflineSyncOptions) {
  const isOnline = useOnlineStatus();
  const [isFlushingQueue, setIsFlushingQueue] = useState(false);
  const [queueLength, setQueueLength] = useState(0);
  const isFlushingRef = useRef(false);

  const refreshQueueLength = useCallback(async () => {
    const count = await getPendingQueueLength(cacheScope);
    setQueueLength(count);
  }, [cacheScope]);

  const flushQueue = useCallback(async () => {
    if (isFlushingRef.current || !isOnline) return;

    isFlushingRef.current = true;
    setIsFlushingQueue(true);

    try {
      const pending = await onboardingCacheDB.pending_steps
        .where('scope')
        .equals(cacheScope)
        .sortBy('enqueuedAt');

      if (pending.length === 0) return;

      let successCount = 0;

      for (const item of pending) {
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

      const remaining = await getPendingQueueLength(cacheScope);
      setQueueLength(remaining);

      if (successCount > 0 && remaining === 0) {
        toast.success('Your offline progress has been synced successfully.');
      } else if (remaining > 0) {
        toast.warning(`${remaining} change(s) still need to sync. Your local draft is preserved.`);
      }
    } finally {
      isFlushingRef.current = false;
      setIsFlushingQueue(false);
    }
  }, [cacheScope, isOnline]);

  useEffect(() => {
    if (isOnline) void flushQueue();
  }, [flushQueue, isOnline]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => {
      void refreshQueueLength();
    }, 0);
    const interval = window.setInterval(() => {
      void refreshQueueLength();
    }, 5_000);

    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(interval);
    };
  }, [refreshQueueLength]);

  return { isFlushingQueue, queueLength, flushQueue };
}
