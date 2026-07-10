import { useMemo } from 'react';
import { OnboardingStateMachine } from '../state-machine';
import { STEP_ORDER, type OnboardingStep } from '../types';
import type { OnboardingFormRawData } from '../schemas';

export function useProgress(currentStep: OnboardingStep, formData?: Partial<OnboardingFormRawData>) {
  return useMemo(() => {
    const reachableSteps: OnboardingStep[] = ['welcome'];
    const visited = new Set<OnboardingStep>();
    let step: OnboardingStep = 'welcome';

    while (step !== 'complete' && !visited.has(step)) {
      visited.add(step);
      step = OnboardingStateMachine.getNextStep(step, formData);
      reachableSteps.push(step);
    }

    const reachableIndex = reachableSteps.indexOf(currentStep);
    const fallbackIndex = STEP_ORDER.indexOf(currentStep);
    const index = reachableIndex >= 0 ? reachableIndex : fallbackIndex;
    const count = reachableIndex >= 0 ? reachableSteps.length : STEP_ORDER.length;

    return {
      reachableSteps,
      currentIndex: index,
      totalSteps: count,
      percentage: ((index + 1) / count) * 100,
    };
  }, [currentStep, formData]);
}
