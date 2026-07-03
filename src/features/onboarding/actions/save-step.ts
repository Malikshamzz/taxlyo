'use server';

import { createClient } from '@/services/supabase/server';
import { unstable_rethrow } from 'next/navigation';
import { AuthenticationError, DatabaseError, StateTransitionError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { saveModule } from '@/services/profile/profile.service';
import { STEP_ORDER, type OnboardingStep } from '../types';
import { OnboardingStateMachine } from '../state-machine';
import type { Database, Json } from '@/types/database';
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

function assertOnboardingStep(step: string): asserts step is OnboardingStep {
  if (!STEP_ORDER.includes(step as OnboardingStep)) {
    throw new StateTransitionError(`Invalid onboarding step: ${step}`);
  }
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

    const taxYear = Number(formData?.taxYear || 2026);

    const { data: initialTaxProfile, error: profileError } = await supabase
      .from('tax_profiles')
      .select('id')
      .eq('user_id', user.id)
      .eq('tax_year', taxYear)
      .maybeSingle();

    if (profileError) {
      throw new DatabaseError(`Failed to load tax profile: ${profileError.message}`);
    }

    let taxProfile = initialTaxProfile;
    if (!taxProfile) {
      const { data: newProfile, error: createError } = await supabase
        .from('tax_profiles')
        .insert({
          user_id: user.id,
          tax_year: taxYear,
          filing_status: 'single',
          primary_state_code: 'US',
          status: 'draft',
          currency: 'USD',
        })
        .select()
        .single();

      if (createError || !newProfile) {
        throw new DatabaseError(
          `Failed to initialize tax profile: ${createError?.message ?? 'No data returned'}`
        );
      }
      taxProfile = newProfile;
    }

    const taxProfileId = taxProfile.id;

    const { data: initialSession, error: sessionError } = await supabase
      .from('onboarding_sessions')
      .select('*')
      .eq('user_id', user.id)
      .eq('tax_profile_id', taxProfileId)
      .maybeSingle();

    if (sessionError) {
      throw new DatabaseError(`Failed to load onboarding session: ${sessionError.message}`);
    }

    let session = initialSession;
    const now = new Date().toISOString();
    if (!session) {
      const { data: newSession, error: createSessionError } = await supabase
        .from('onboarding_sessions')
        .insert({
          user_id: user.id,
          tax_profile_id: taxProfileId,
          current_step: 'welcome',
          status: 'in_progress',
          version: 1,
          payload: (formData || {}) as Json,
          started_at: now,
          updated_at: now,
        })
        .select()
        .single();

      if (createSessionError || !newSession) {
        throw new DatabaseError(
          `Failed to create onboarding session: ${createSessionError?.message ?? 'No data returned'}`
        );
      }
      session = newSession;
    }

    const currentStep = session.current_step as OnboardingStep;
    const mode = options.mode ?? 'advance';
    const sourceStep = options.sourceStep ?? (mode === 'draft' ? targetStep : currentStep);

    if (mode === 'advance') {
      OnboardingStateMachine.validateTransition(currentStep, targetStep, formData);
    }

    await saveStepModule(supabase, user.id, taxYear, sourceStep, formData);

    const nextVersion = session.version + 1;
    const updatePayload: Database['public']['Tables']['onboarding_sessions']['Update'] = mode === 'draft'
      ? {
          version: nextVersion,
          payload: (formData || {}) as Json,
          updated_at: now,
          status: session.status === 'completed' ? 'completed' : 'in_progress',
        }
      : {
          current_step: targetStep,
          version: nextVersion,
          payload: (formData || {}) as Json,
          updated_at: now,
          completed_at: session.completed_at,
          status: 'in_progress',
        };

    const { error: updateError } = await supabase
      .from('onboarding_sessions')
      .update(updatePayload)
      .eq('id', session.id);

    if (updateError) {
      throw new DatabaseError(`Failed to save onboarding session state: ${updateError.message}`);
    }

    return {
      success: true,
      currentStep: mode === 'draft' ? currentStep : targetStep,
      version: nextVersion,
    };
  } catch (error) {
    unstable_rethrow(error);
    logger.error('[Onboarding] Failed to save step.', {
      targetStep,
      error: describeActionError(error),
    });

    return toOnboardingActionFailure(
      error,
      'Failed to save onboarding progress. Please try again.'
    );
  }
}
