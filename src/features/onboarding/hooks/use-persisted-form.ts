import { useState, useEffect, useRef, useTransition } from 'react';
import type { UseFormWatch } from 'react-hook-form';
import { saveStepAction, type SaveStepResult } from '../actions/save-step';
import type { OnboardingStep } from '../types';
import type { OnboardingFormData, OnboardingFormRawData } from '../schemas';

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

  const applySavedResult = (result: SaveStepResult) => {
    if (!result.success) {
      setSaveError(result.error);
      return;
    }

    versionRef.current = result.version;
    setVersion(result.version);
    setSaveError(null);
  };

  // Auto-save draft effect
  useEffect(() => {
    const subscription = watch((value) => {
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }

      const saveData = async () => {
        setIsSavingDraft(true);
        try {
          const result = await saveStepAction(currentStep, value, {
            mode: 'draft',
            sourceStep: currentStep,
          });
          applySavedResult(result);
        } catch (error) {
          setSaveError(error instanceof Error ? error.message : 'Failed to save draft');
          console.error('Failed to save draft:', error);
        } finally {
          setIsSavingDraft(false);
        }
      };

      // Debounce saving draft by 1000ms
      autoSaveTimeoutRef.current = setTimeout(saveData, 1000);
    });

    return () => {
      subscription.unsubscribe();
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }
    };
  }, [watch, currentStep]);

  const saveStep = async (
    step: OnboardingStep,
    data: Partial<OnboardingFormRawData> | Partial<OnboardingFormData>,
    sourceStep?: OnboardingStep,
  ) => {
    setIsSavingDraft(true);
    try {
      const result = await saveStepAction(step, data, {
        mode: 'advance',
        sourceStep,
      });
      if (!result.success) {
        setSaveError(result.error);
        throw new Error(result.error);
      }

      applySavedResult(result);
      return result;
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to save onboarding progress');
      console.error('Failed to save step:', error);
      throw error;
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
