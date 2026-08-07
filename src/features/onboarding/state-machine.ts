import { INPUT_STEP_ORDER, STEP_ORDER, OnboardingStep } from './types';
import { StateTransitionError } from '@/lib/errors';
import type { OnboardingFormRawData } from './schemas';

export type OnboardingPersistenceState =
  | 'Idle'
  | 'Editing'
  | 'Saving'
  | 'Saved'
  | 'Retrying'
  | 'Error'
  | 'Offline'
  | 'Syncing'
  | 'Completed';

export type OnboardingPersistenceEvent =
  | 'EDIT'
  | 'SAVE'
  | 'SAVE_SUCCESS'
  | 'SAVE_FAILURE'
  | 'QUEUE_OFFLINE'
  | 'RETRY'
  | 'SYNC'
  | 'COMPLETE'
  | 'RESET';

const PERSISTENCE_TRANSITIONS: Record<
  OnboardingPersistenceState,
  Partial<Record<OnboardingPersistenceEvent, OnboardingPersistenceState>>
> = {
  Idle: { EDIT: 'Editing', SAVE: 'Saving', QUEUE_OFFLINE: 'Offline', COMPLETE: 'Completed' },
  Editing: { SAVE: 'Saving', QUEUE_OFFLINE: 'Offline', RESET: 'Idle' },
  Saving: { SAVE_SUCCESS: 'Saved', SAVE_FAILURE: 'Error', QUEUE_OFFLINE: 'Offline' },
  Saved: { EDIT: 'Editing', SAVE: 'Saving', SYNC: 'Syncing', COMPLETE: 'Completed' },
  Retrying: { SAVE_SUCCESS: 'Saved', SAVE_FAILURE: 'Error', QUEUE_OFFLINE: 'Offline' },
  Error: { EDIT: 'Editing', RETRY: 'Retrying', SAVE: 'Saving', QUEUE_OFFLINE: 'Offline' },
  Offline: { EDIT: 'Offline', SYNC: 'Syncing', SAVE: 'Saving' },
  Syncing: { SAVE_SUCCESS: 'Saved', SAVE_FAILURE: 'Retrying', QUEUE_OFFLINE: 'Offline' },
  Completed: {},
};

export class OnboardingStateMachine {
  public static transitionPersistence(
    state: OnboardingPersistenceState,
    event: OnboardingPersistenceEvent,
  ): OnboardingPersistenceState {
    return PERSISTENCE_TRANSITIONS[state][event] ?? state;
  }
  
  /**
   * Validates if a transition from current step to next step is allowed.
   */
  public static validateTransition(
    currentStep: OnboardingStep,
    nextStep: OnboardingStep,
    formData?: Partial<OnboardingFormRawData>
  ): void {
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    const nextIndex = STEP_ORDER.indexOf(nextStep);

    if (currentIndex === -1 || nextIndex === -1) {
      throw new StateTransitionError(`Invalid step reference: ${currentStep} -> ${nextStep}`);
    }

    // Allow staying on the same step
    if (currentIndex === nextIndex) {
      return;
    }

    // Allow moving backward
    if (nextIndex < currentIndex) {
      return;
    }

    // Validate that we aren't skipping steps unless conditional skipping bypasses them
    const expectedNext = OnboardingStateMachine.getNextStep(currentStep, formData);
    if (nextStep !== expectedNext) {
      let tempStep = expectedNext;
      while (tempStep !== 'complete' && tempStep !== nextStep) {
        tempStep = OnboardingStateMachine.getNextStep(tempStep, formData);
      }
      if (tempStep !== nextStep) {
        throw new StateTransitionError(`Cannot skip steps. Current: ${currentStep}, Requested: ${nextStep}`);
      }
    }
  }

  /**
   * Gets the next step in the flow, skipping business or rentals if not applicable.
   */
  public static getNextStep(currentStep: OnboardingStep, formData?: Partial<OnboardingFormRawData>): OnboardingStep {
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    if (currentIndex === -1) {
      throw new StateTransitionError(`Invalid current step: ${currentStep}`);
    }
    
    if (currentIndex >= STEP_ORDER.length - 1) {
      return 'complete';
    }

    const nextStep = STEP_ORDER[currentIndex + 1];

    if (nextStep === 'business' && formData) {
      const hasBusinessIncome = formData.income?.sources?.some((source) => {
        if (!source) return false;
        if (source.incomeType === '1099_nec' || source.incomeType === 'self_employment') return true;

        // A 1099-K can describe a personal reimbursement or the receipts of a
        // business. Never infer self-employment from it without the user
        // explicitly classifying it as a business activity.
        const metadata = source.metadata;
        return source.incomeType === '1099_k'
          && typeof metadata === 'object'
          && metadata !== null
          && !Array.isArray(metadata)
          && (metadata as Record<string, unknown>).isBusinessActivity === true;
      });
      if (!hasBusinessIncome) {
        return OnboardingStateMachine.getNextStep('business', formData);
      }
    }

    if (nextStep === 'rentals' && formData) {
      const hasRentalIncome = formData.income?.sources?.some(
        (source) => source && source.incomeType === 'rental'
      );
      if (!hasRentalIncome) {
        return OnboardingStateMachine.getNextStep('rentals', formData);
      }
    }

    // Keep legacy steps valid in the database, but do not stop the user on a
    // page with no inputs. `complete` remains an internal terminal marker;
    // OnboardingFlow finalizes directly from the last real input section.
    if (nextStep === 'special-situations') {
      return OnboardingStateMachine.getNextStep(nextStep, formData);
    }

    return nextStep;
  }

  /**
   * Gets the previous step in the flow, skipping business or rentals if not applicable.
   */
  public static getPreviousStep(currentStep: OnboardingStep, formData?: Partial<OnboardingFormRawData>): OnboardingStep | null {
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    if (currentIndex <= 0) return null;

    const prevStep = STEP_ORDER[currentIndex - 1];

    if (prevStep === 'welcome' || prevStep === 'special-situations') {
      return OnboardingStateMachine.getPreviousStep(prevStep, formData);
    }

    if (prevStep === 'business' && formData) {
      const hasBusinessIncome = formData.income?.sources?.some(
        (source) => source && ['1099_nec', '1099_k', 'self_employment'].includes(source.incomeType || '')
      );
      if (!hasBusinessIncome) {
        return OnboardingStateMachine.getPreviousStep('business', formData);
      }
    }

    if (prevStep === 'rentals' && formData) {
      const hasRentalIncome = formData.income?.sources?.some(
        (source) => source && source.incomeType === 'rental'
      );
      if (!hasRentalIncome) {
        return OnboardingStateMachine.getPreviousStep('rentals', formData);
      }
    }

    return prevStep;
  }

  /** Returns the next user-visible input step, or null when it is time to finalize. */
  public static getNextInputStep(
    currentStep: OnboardingStep,
    formData?: Partial<OnboardingFormRawData>,
  ): OnboardingStep | null {
    const nextStep = OnboardingStateMachine.getNextStep(currentStep, formData);
    return nextStep === 'complete' ? null : nextStep;
  }

  /** User-visible route only; exported for flow progress calculations and tests. */
  public static getReachableInputSteps(
    formData?: Partial<OnboardingFormRawData>,
  ): OnboardingStep[] {
    const steps: OnboardingStep[] = [];
    let current: OnboardingStep = INPUT_STEP_ORDER[0];
    const visited = new Set<OnboardingStep>();

    while (!visited.has(current)) {
      visited.add(current);
      steps.push(current);
      const next = OnboardingStateMachine.getNextInputStep(current, formData);
      if (!next) break;
      current = next;
    }

    return steps;
  }
}
