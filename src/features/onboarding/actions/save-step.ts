'use server';

import { createClient } from '@/services/supabase/server';
import { unstable_rethrow } from 'next/navigation';
import { AuthenticationError, DatabaseError, StateTransitionError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import { loadFullProfile, saveModule } from '@/services/profile/profile.service';
import { STEP_ORDER, type OnboardingStep } from '../types';
import { OnboardingStateMachine } from '../state-machine';
import type { Database, Json } from '@/types/database';
import { buildOnboardingProfilePatch } from '../sync-profile';
import { getCompletedStepsForSave, getCompletionPercentage } from '../progress';
import { saveOnboardingCheckpoint } from '../server/progress';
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

async function saveStepModule(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  taxYear: number,
  step: OnboardingStep,
  formData: Record<string, unknown>,
) {
  if (step === 'personal' && formData?.personal) {
    await saveModule(supabase, userId, taxYear, 'personal', formData.personal, true);
  } else if (step === 'filing' && formData?.filing) {
    await saveModule(supabase, userId, taxYear, 'filing', formData.filing, true);
  } else if (step === 'household' && formData?.household) {
    await saveModule(supabase, userId, taxYear, 'household', formData.household, true);
  } else if (step === 'state-residency' && formData?.state_residency) {
    await saveModule(supabase, userId, taxYear, 'state_residency', formData.state_residency, true);
  } else if (step === 'income' && formData?.income) {
    await saveModule(supabase, userId, taxYear, 'income', formData.income, true);
  } else if (step === 'business' && formData?.business) {
    await saveModule(supabase, userId, taxYear, 'business', formData.business, true);
  } else if (step === 'assets-investments') {
    if (formData?.assets) {
      await saveModule(supabase, userId, taxYear, 'assets', formData.assets, true);
    }
    if (formData?.investments) {
      await saveModule(supabase, userId, taxYear, 'investments', formData.investments, true);
    }
  } else if (step === 'rentals' && formData?.rentals) {
    await saveModule(supabase, userId, taxYear, 'rentals', formData.rentals, true);
  } else if (step === 'deductions' && formData?.deductions) {
    await saveModule(supabase, userId, taxYear, 'deductions', formData.deductions, true);
  } else if (step === 'special-situations' && formData?.special_situations) {
    await saveModule(supabase, userId, taxYear, 'special_situations', formData.special_situations, true);
  }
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

    const taxYear = Number(formData?.taxYear || 2026);
    await loadFullProfile(supabase, user.id, taxYear);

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

    await saveStepModule(supabase, user.id, taxYear, sourceStep, formData);

    const completedSteps = getCompletedStepsForSave(
      existingProgress?.completed_steps,
      sourceStep,
      targetStep,
      mode,
    );
    const completionPercentage = getCompletionPercentage(completedSteps, targetStep);
    const profilePatch = buildOnboardingProfilePatch(formData);
    const checkpoint = await saveOnboardingCheckpoint(supabase, {
      step: mode === 'draft' ? currentStep : targetStep,
      completedSteps,
      completionPercentage,
      draftData: toJson(formData),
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
