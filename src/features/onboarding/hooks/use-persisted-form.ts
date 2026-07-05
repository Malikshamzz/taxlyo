import { useState, useEffect, useRef, useTransition } from 'react';
import type { UseFormWatch } from 'react-hook-form';
import { saveStepAction, type SaveStepResult } from '../actions/save-step';
import type { OnboardingStep } from '../types';
import type { OnboardingFormData, OnboardingFormRawData } from '../schemas';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { enqueueOfflineStep } from '@/lib/offline/onboarding-cache';

interface UsePersistedFormOptions {
  initialStep: OnboardingStep;
  initialVersion: number;
  watch: UseFormWatch<OnboardingFormRawData>;
}

export function usePersistedForm({ initialStep, initialVersion, watch }: UsePersistedFormOptions) {
  const [currentStep, setCurrentStep] = useState<OnboardingStep>(initialStep);
  const [version, setVersion] = useState(initialVersion);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const versionRef = useRef(initialVersion);
  const autoSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reactive network status — used to branch between online save and offline queue
  const isOnline = useOnlineStatus();

  const applySavedResult = (result: SaveStepResult) => {
    if (!result.success) {
      setSaveError(result.error);
      return;
    }

    versionRef.current = result.version;
    setVersion(result.version);
    setSaveError(null);
  };

  // Auto-save draft effect (debounced 1 s)
  useEffect(() => {
    const subscription = watch((value) => {
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }

      const saveData = async () => {
        setIsSavingDraft(true);
        try {
          if (isOnline) {
            // ── Online path: persist directly to Supabase via server action ──
            const result = await saveStepAction(
              currentStep,
              value as Record<string, unknown>,
              { mode: 'draft', sourceStep: currentStep },
            );
            applySavedResult(result);
          } else {
            // ── Offline path: queue to IndexedDB for later sync ──
            await enqueueOfflineStep(
              currentStep,
              value as Record<string, unknown>,
              'draft',
              currentStep,
            );
            // Clear any previous error — the data is safely queued locally
            setSaveError(null);
          }
        } catch (error) {
          // Fallback: if the online request itself throws (e.g. flaky connection),
          // still queue to IndexedDB so data isn't lost.
          console.error('[usePersistedForm] Draft save failed, queuing offline:', error);
          try {
            await enqueueOfflineStep(
              currentStep,
              value as Record<string, unknown>,
              'draft',
              currentStep,
            );
            setSaveError(null);
          } catch (queueError) {
            setSaveError(
              queueError instanceof Error ? queueError.message : 'Failed to save draft',
            );
          }
        } finally {
          setIsSavingDraft(false);
        }
      };

      // Debounce: wait for 1 s of inactivity before writing
      autoSaveTimeoutRef.current = setTimeout(saveData, 1000);
    });

    return () => {
      subscription.unsubscribe();
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watch, currentStep, isOnline]);

  const saveStep = async (
    step: OnboardingStep,
    data: Partial<OnboardingFormRawData> | Partial<OnboardingFormData>,
    sourceStep?: OnboardingStep,
  ) => {
    setIsSavingDraft(true);
    try {
      if (isOnline) {
        // ── Online path: advance step in Supabase ──
        const result = await saveStepAction(step, data as Record<string, unknown>, {
          mode: 'advance',
          sourceStep,
        });
        if (!result.success) {
          setSaveError(result.error);
          throw new Error(result.error);
        }
        applySavedResult(result);
        return result;
      } else {
        // ── Offline path: queue the step advance for later sync ──
        await enqueueOfflineStep(
          step,
          data as Record<string, unknown>,
          'advance',
          sourceStep,
        );
        setSaveError(null);
        // Return a synthetic success so the UI can still advance
        return {
          success: true as const,
          currentStep: step,
          version: versionRef.current,
        };
      }
    } catch (error) {
      // Last-resort fallback: queue offline rather than blocking the user
      try {
        await enqueueOfflineStep(
          step,
          data as Record<string, unknown>,
          'advance',
          sourceStep,
        );
        setSaveError(null);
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
        console.error('[usePersistedForm] saveStep failed:', error);
        throw error;
      }
    } finally {
      setIsSavingDraft(false);
    }
  };

  return {
    currentStep,
    setCurrentStep,
    version,
    isSavingDraft,
    saveError,
    setSaveError,
    isPending,
    startTransition,
    saveStep,
  };
}
