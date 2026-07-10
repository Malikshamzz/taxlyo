import { STEP_ORDER, type OnboardingStep } from './types';

export const ONBOARDING_TOTAL_STEPS = STEP_ORDER.length;

export function normalizeCompletedSteps(steps: readonly string[] | null | undefined): OnboardingStep[] {
  const seen = new Set<OnboardingStep>();

  for (const step of steps ?? []) {
    if (STEP_ORDER.includes(step as OnboardingStep)) {
      seen.add(step as OnboardingStep);
    }
  }

  return STEP_ORDER.filter((step) => seen.has(step));
}

export function getCompletedStepsForSave(
  existingSteps: readonly string[] | null | undefined,
  sourceStep: OnboardingStep,
  targetStep: OnboardingStep,
  mode: 'advance' | 'draft',
): OnboardingStep[] {
  const completed = new Set(normalizeCompletedSteps(existingSteps));

  if (mode === 'advance') {
    completed.add(sourceStep);

    if (targetStep === 'complete') {
      for (const step of STEP_ORDER) {
        completed.add(step);
      }
    }
  }

  return STEP_ORDER.filter((step) => completed.has(step));
}

export function getCompletionPercentage(completedSteps: readonly OnboardingStep[], currentStep: OnboardingStep) {
  if (currentStep === 'complete') {
    return 100;
  }

  const completedCount = completedSteps.filter((step) => step !== 'complete').length;
  const totalBeforeComplete = STEP_ORDER.filter((step) => step !== 'complete').length;

  return Math.min(99, Math.round((completedCount / totalBeforeComplete) * 100));
}
