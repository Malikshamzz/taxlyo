import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import type { UseFormWatch } from 'react-hook-form';
import { saveStepAction, type SaveStepResult } from '../actions/save-step';
import type { OnboardingStep } from '../types';
import type { OnboardingFormData, OnboardingFormRawData } from '../schemas';
import { useOnlineStatus } from '@/hooks/use-online-status';
import {
  enqueueOfflineStep,
  saveLocalDraftSnapshot,
  type OnboardingCacheScope,
} from '@/lib/offline/onboarding-cache';
import {
  OnboardingStateMachine,
  type OnboardingPersistenceEvent,
  type OnboardingPersistenceState,
} from '../state-machine';

interface UsePersistedFormOptions {
  initialStep: OnboardingStep;
  initialVersion: number;
  cacheScope: OnboardingCacheScope;
  watch: UseFormWatch<OnboardingFormRawData>;
}

const AUTO_SAVE_DELAY_MS = 700;

export function usePersistedForm({ initialStep, initialVersion, cacheScope, watch }: UsePersistedFormOptions) {
  const [currentStep, setCurrentStep] = useState<OnboardingStep>(initialStep);
  const [version, setVersion] = useState(initialVersion);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<OnboardingPersistenceState>('Idle');
  const [isPending, startTransition] = useTransition();
  const versionRef = useRef(initialVersion);
  const autoSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestValueRef = useRef<Record<string, unknown> | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const isOnline = useOnlineStatus();

  const runInSaveOrder = useCallback(<T,>(operation: () => Promise<T>) => {
    const next = saveQueueRef.current.then(operation, operation);
    saveQueueRef.current = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }, []);

  const transitionSaveState = useCallback((event: OnboardingPersistenceEvent) => {
    setSaveState((state) => OnboardingStateMachine.transitionPersistence(state, event));
  }, []);

  const applySavedResult = useCallback((result: SaveStepResult) => {
    if (!result.success) {
      setSaveError(result.error);
      transitionSaveState('SAVE_FAILURE');
      throw new Error(result.error);
    }

    versionRef.current = result.version;
    setVersion(result.version);
    setSaveError(null);
    transitionSaveState('SAVE_SUCCESS');
  }, [transitionSaveState]);

  const queueOffline = useCallback(async (
    step: OnboardingStep,
    value: Record<string, unknown>,
    mode: 'draft' | 'advance',
    sourceStep?: OnboardingStep,
  ) => {
    await enqueueOfflineStep(cacheScope, step, value, mode, sourceStep);
    setSaveError(null);
    transitionSaveState('QUEUE_OFFLINE');
  }, [cacheScope, transitionSaveState]);

  const saveDraftNow = useCallback(async (
    value: Record<string, unknown> | null = latestValueRef.current,
  ) => {
    if (!value) return;

    latestValueRef.current = value;
    await saveLocalDraftSnapshot(cacheScope, currentStep, value);
    setIsSavingDraft(true);

    try {
      await runInSaveOrder(async () => {
        if (isOnline) {
          transitionSaveState('SAVE');
          const result = await saveStepAction(
            currentStep,
            value,
            { mode: 'draft', sourceStep: currentStep },
          );
          applySavedResult(result);
          return;
        }

        await queueOffline(currentStep, value, 'draft', currentStep);
      });
    } catch (error) {
      console.error('[usePersistedForm] Draft save failed, queuing offline:', error);
      transitionSaveState('RETRY');
      try {
        await queueOffline(currentStep, value, 'draft', currentStep);
      } catch (queueError) {
        transitionSaveState('SAVE_FAILURE');
        setSaveError(
          queueError instanceof Error ? queueError.message : 'Failed to save draft locally',
        );
      }
    } finally {
      setIsSavingDraft(false);
    }
  }, [applySavedResult, cacheScope, currentStep, isOnline, queueOffline, runInSaveOrder, transitionSaveState]);

  useEffect(() => {
    const subscription = watch((value) => {
      const draftValue = value as Record<string, unknown>;
      latestValueRef.current = draftValue;
      transitionSaveState(isOnline ? 'EDIT' : 'QUEUE_OFFLINE');
      void saveLocalDraftSnapshot(cacheScope, currentStep, draftValue);

      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }

      autoSaveTimeoutRef.current = setTimeout(() => {
        void saveDraftNow(draftValue);
      }, AUTO_SAVE_DELAY_MS);
    });

    return () => {
      subscription.unsubscribe();
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }
    };
  }, [cacheScope, currentStep, isOnline, saveDraftNow, transitionSaveState, watch]);

  useEffect(() => {
    const flushLatestDraft = () => {
      const latestValue = latestValueRef.current;
      if (!latestValue) return;

      void saveLocalDraftSnapshot(cacheScope, currentStep, latestValue);
      void saveDraftNow(latestValue);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushLatestDraft();
      }
    };

    window.addEventListener('pagehide', flushLatestDraft);
    window.addEventListener('beforeunload', flushLatestDraft);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', flushLatestDraft);
      window.removeEventListener('beforeunload', flushLatestDraft);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [cacheScope, currentStep, saveDraftNow]);

  const saveStep = async (
    step: OnboardingStep,
    data: Partial<OnboardingFormRawData> | Partial<OnboardingFormData>,
    sourceStep?: OnboardingStep,
  ) => {
    const saveData = data as Record<string, unknown>;
    latestValueRef.current = saveData;
    setIsSavingDraft(true);

    try {
      await saveLocalDraftSnapshot(cacheScope, step, saveData);

      return await runInSaveOrder(async () => {
        if (isOnline) {
          transitionSaveState('SAVE');
          const result = await saveStepAction(step, saveData, {
            mode: 'advance',
            sourceStep,
          });
          applySavedResult(result);
          return result;
        }

        await queueOffline(step, saveData, 'advance', sourceStep);
        return {
          success: true as const,
          currentStep: step,
          version: versionRef.current,
        };
      });
    } catch (error) {
      try {
        await queueOffline(step, saveData, 'advance', sourceStep);
        return {
          success: true as const,
          currentStep: step,
          version: versionRef.current,
        };
      } catch {
        const message = error instanceof Error
          ? error.message
          : 'Failed to save onboarding progress';
        setSaveError(message);
        transitionSaveState('SAVE_FAILURE');
        console.error('[usePersistedForm] saveStep failed:', error);
        throw error;
      }
    } finally {
      setIsSavingDraft(false);
    }
  };

  const markCompleted = useCallback(() => {
    transitionSaveState('COMPLETE');
  }, [transitionSaveState]);

  return {
    currentStep,
    setCurrentStep,
    version,
    isSavingDraft,
    saveError,
    setSaveError,
    saveState,
    isPending,
    startTransition,
    saveStep,
    flushDraft: saveDraftNow,
    markCompleted,
  };
}
