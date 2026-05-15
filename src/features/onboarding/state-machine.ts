import { STEP_ORDER, OnboardingStep } from './types';
import { StateTransitionError } from '@/lib/errors';

export class OnboardingStateMachine {
  
  /**
   * Validates if a transition from current step to next step is allowed.
   */
  public static validateTransition(currentStep: OnboardingStep, nextStep: OnboardingStep): void {
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    const nextIndex = STEP_ORDER.indexOf(nextStep);

    if (currentIndex === -1 || nextIndex === -1) {
      throw new StateTransitionError(`Invalid step reference: ${currentStep} -> ${nextStep}`);
    }

    // Allow staying on the same step (saving partial data)
    if (currentIndex === nextIndex) {
      return;
    }

    // Allow moving backward
    if (nextIndex < currentIndex) {
      return;
    }

    // Only allow advancing one step at a time
    if (nextIndex > currentIndex + 1) {
      throw new StateTransitionError(`Cannot skip steps. Current: ${currentStep}, Requested: ${nextStep}`);
    }
  }

  /**
   * Gets the next step in the flow.
   */
  public static getNextStep(currentStep: OnboardingStep): OnboardingStep {
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    if (currentIndex === -1) {
      throw new StateTransitionError(`Invalid current step: ${currentStep}`);
    }
    
    // If at the end, return 'complete'
    if (currentIndex >= STEP_ORDER.length - 1) {
      return 'complete';
    }

    return STEP_ORDER[currentIndex + 1];
  }

  /**
   * Gets the previous step in the flow.
   */
  public static getPreviousStep(currentStep: OnboardingStep): OnboardingStep | null {
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    if (currentIndex <= 0) return null;
    return STEP_ORDER[currentIndex - 1];
  }
}
