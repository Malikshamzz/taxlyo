'use server';

import { createClient } from '@/services/supabase/server';
import { unstable_rethrow } from 'next/navigation';
import { AuthenticationError, DatabaseError, StateTransitionError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { saveModule } from '@/services/profile/profile.service';
import { STEP_ORDER, type OnboardingStep } from '../types';
import { OnboardingStateMachine } from '../state-machine';
import type { Json } from '@/types/database';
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

function assertOnboardingStep(step: string): asserts step is OnboardingStep {
  if (!STEP_ORDER.includes(step as OnboardingStep)) {
    throw new StateTransitionError(`Invalid onboarding step: ${step}`);
  }
}

export async function saveStepAction(
  targetStep: OnboardingStep,
  formData: Record<string, unknown>
): Promise<SaveStepResult> {
  try {
    assertOnboardingStep(targetStep);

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
    OnboardingStateMachine.validateTransition(currentStep, targetStep, formData);

    if (currentStep === 'personal' && formData?.personal) {
      await saveModule(supabase, user.id, taxYear, 'personal', formData.personal, true);
    } else if (currentStep === 'filing' && formData?.filing) {
      await saveModule(supabase, user.id, taxYear, 'filing', formData.filing, true);
    } else if (currentStep === 'household' && formData?.household) {
      await saveModule(supabase, user.id, taxYear, 'household', formData.household, true);
    } else if (currentStep === 'state-residency' && formData?.state_residency) {
      await saveModule(supabase, user.id, taxYear, 'state_residency', formData.state_residency, true);
    } else if (currentStep === 'income' && formData?.income) {
      await saveModule(supabase, user.id, taxYear, 'income', formData.income, true);
    } else if (currentStep === 'business' && formData?.business) {
      await saveModule(supabase, user.id, taxYear, 'business', formData.business, true);
    } else if (currentStep === 'assets-investments') {
      if (formData?.assets) {
        await saveModule(supabase, user.id, taxYear, 'assets', formData.assets, true);
      }
      if (formData?.investments) {
        await saveModule(supabase, user.id, taxYear, 'investments', formData.investments, true);
      }
    } else if (currentStep === 'rentals' && formData?.rentals) {
      await saveModule(supabase, user.id, taxYear, 'rentals', formData.rentals, true);
    } else if (currentStep === 'deductions' && formData?.deductions) {
      await saveModule(supabase, user.id, taxYear, 'deductions', formData.deductions, true);
    } else if (currentStep === 'special-situations' && formData?.special_situations) {
      await saveModule(supabase, user.id, taxYear, 'special_situations', formData.special_situations, true);
    }

    const nextVersion = session.version + 1;
    const { error: updateError } = await supabase
      .from('onboarding_sessions')
      .update({
        current_step: targetStep,
        version: nextVersion,
        payload: (formData || {}) as Json,
        updated_at: now,
        completed_at: targetStep === 'complete' ? now : session.completed_at,
        status: targetStep === 'complete' ? 'completed' : 'in_progress',
      })
      .eq('id', session.id);

    if (updateError) {
      throw new DatabaseError(`Failed to save onboarding session state: ${updateError.message}`);
    }

    return {
      success: true,
      currentStep: targetStep,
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
