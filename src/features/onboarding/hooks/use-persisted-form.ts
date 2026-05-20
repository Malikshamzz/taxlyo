/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect, useTransition } from 'react';
import type { UseFormWatch } from 'react-hook-form';
import { saveStepAction } from '../actions/save-step';
import type { OnboardingStep } from '../types';
import type { OnboardingFormData } from '../schemas';

interface UsePersistedFormOptions {
  initialStep: OnboardingStep;
  watch: UseFormWatch<OnboardingFormData>;
}

export function usePersistedForm({ initialStep, watch }: UsePersistedFormOptions) {
  const [currentStep, setCurrentStep] = useState<OnboardingStep>(initialStep);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Auto-save draft effect
  useEffect(() => {
    const subscription = watch((value) => {
      const saveData = async () => {
        setIsSavingDraft(true);
        try {
          await saveStepAction(currentStep, value as any, 1);
        } catch (error) {
          console.error('Failed to save draft:', error);
        } finally {
          setIsSavingDraft(false);
        }
      };
      // Debounce saving draft by 1000ms
      const timeoutId = setTimeout(saveData, 1000);
      return () => clearTimeout(timeoutId);
    });
    return () => subscription.unsubscribe();
  }, [watch, currentStep]);

  const saveStep = async (step: OnboardingStep, data: Partial<OnboardingFormData>) => {
    setIsSavingDraft(true);
    try {
      await saveStepAction(step, data as any, 1);
    } catch (error) {
      console.error('Failed to save step:', error);
    } finally {
      setIsSavingDraft(false);
    }
  };

  return {
    currentStep,
    setCurrentStep,
    isSavingDraft,
    isPending,
    startTransition,
    saveStep,
  };
}
