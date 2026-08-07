'use server';

import { createClient } from '@/services/supabase/server';
import { unstable_rethrow } from 'next/navigation';
import { AuthenticationError, DatabaseError, StateTransitionError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import { STEP_ORDER, type OnboardingStep } from '../types';
import { OnboardingStateMachine } from '../state-machine';
import type { OnboardingFormRawData } from '../schemas';
import type { Database, Json } from '@/types/database';
import { buildOnboardingProfilePatch } from '../sync-profile';
import { getCompletedStepsForSave, getCompletionPercentage } from '../progress';
import { saveOnboardingCheckpoint } from '../server/progress';
import { syncOnboardingStepToCanonicalModules } from '../server/sync-canonical-modules';
import {
  describeActionError,
  toOnboardingActionFailure,
  type OnboardingActionFailure,
} from './action-result';

export type SaveStepSuccess = {
  success: true;
  currentStep: OnboardingStep;
  version: number;
};

export type SaveStepResult = SaveStepSuccess | OnboardingActionFailure;

export type SaveStepOptions = {
  mode?: 'advance' | 'draft';
  sourceStep?: OnboardingStep;
};

type OnboardingProgressRow = Pick<
  Database['public']['Tables']['onboarding_progress']['Row'],
  'current_step' | 'completed_steps' | 'version'
>;

function assertOnboardingStep(step: string): asserts step is OnboardingStep {
  if (!STEP_ORDER.includes(step as OnboardingStep)) {
    throw new StateTransitionError(`Invalid onboarding step: ${step}`);
  }
}

function toJson(value: unknown): Json {
  return value === undefined ? null : value as Json;
}

function getTaxYear(formData: Record<string, unknown>) {
  const taxYear = formData.taxYear;
  return typeof taxYear === 'number' && Number.isInteger(taxYear) ? taxYear : 2026;
}

export async function saveStepAction(
  targetStep: OnboardingStep,
  formData: Record<string, unknown>,
  options: SaveStepOptions = {},
): Promise<SaveStepResult> {
  try {
    assertOnboardingStep(targetStep);
    if (options.sourceStep) {
      assertOnboardingStep(options.sourceStep);
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new AuthenticationError('Authentication required');
    }

    await ensureUserProfile(supabase, user);

    const { data: progress, error: progressError } = await supabase
      .from('onboarding_progress')
      .select('current_step, completed_steps, version')
      .eq('user_id', user.id)
      .maybeSingle();

    if (progressError) {
      throw new DatabaseError(`Failed to load onboarding progress: ${progressError.message}`);
    }

    const existingProgress = progress as OnboardingProgressRow | null;
    const currentStep = existingProgress?.current_step && STEP_ORDER.includes(existingProgress.current_step as OnboardingStep)
      ? existingProgress.current_step as OnboardingStep
      : 'welcome';
    const mode = options.mode ?? 'advance';
    const sourceStep = options.sourceStep ?? (mode === 'draft' ? targetStep : currentStep);

    if (mode === 'advance') {
      OnboardingStateMachine.validateTransition(currentStep, targetStep, formData);
    }

    const canonicalProfile = mode === 'advance'
      ? await syncOnboardingStepToCanonicalModules(
        supabase,
        user.id,
        getTaxYear(formData),
        sourceStep,
        formData as OnboardingFormRawData,
      )
      : null;

    const completedSteps = getCompletedStepsForSave(
      existingProgress?.completed_steps,
      sourceStep,
      targetStep,
      mode,
    );
    // A wizard position is not a factual profile-completion score. When a
    // normalized module was saved, persist the score calculated from that
    // canonical contract; otherwise retain progress-only information for the
    // checkpoint without claiming the profile is complete.
    const completionPercentage = canonicalProfile?.completeness.overallScore
      ?? getCompletionPercentage(completedSteps, targetStep);
    const profilePatch = buildOnboardingProfilePatch(formData);
    const checkpoint = await saveOnboardingCheckpoint(supabase, {
      step: mode === 'draft' ? currentStep : targetStep,
      completedSteps,
      completionPercentage,
      // All durable onboarding values live in profiles.profile_data. The progress
      // record deliberately stores only a small resume marker, not a second copy.
      draftData: toJson({ lastEditedStep: sourceStep }),
      profilePatch,
      eventType: mode === 'draft' ? 'AUTO_SAVE' : 'STEP_COMPLETED',
      eventMetadata: {
        mode,
        sourceStep,
        targetStep,
        idempotencyKey: `${user.id}:${mode}:${sourceStep}:${targetStep}:${Date.now()}`,
      },
      isCompleted: false,
    });

    return {
      success: true,
      currentStep: checkpoint.currentStep,
      version: checkpoint.version,
    };
  } catch (error) {
    unstable_rethrow(error);
    logger.error('[Onboarding] Failed to save step.', {
      targetStep,
      error: describeActionError(error),
    });

    return toOnboardingActionFailure(
      error,
      'Database unavailable. Your draft is saved locally and will retry.'
    );
  }
}
