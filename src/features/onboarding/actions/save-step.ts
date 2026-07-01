'use server';

import { createClient } from '@/services/supabase/server';
import { AuthenticationError, DatabaseError, StateTransitionError } from '@/lib/errors';
import { saveModule } from '@/services/profile/profile.service';
import { OnboardingStep, STEP_ORDER } from '../types';
import { OnboardingStateMachine } from '../state-machine';
import type { Json } from '@/types/database';

export type SaveStepResult = {
  success: true;
  currentStep: OnboardingStep;
  version: number;
};

function assertOnboardingStep(step: string): asserts step is OnboardingStep {
  if (!STEP_ORDER.includes(step as OnboardingStep)) {
    throw new StateTransitionError(`Invalid onboarding step: ${step}`);
  }
}

export async function saveStepAction(
  targetStep: OnboardingStep,
  formData: Record<string, unknown>
): Promise<SaveStepResult> {
  assertOnboardingStep(targetStep);

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new AuthenticationError('Authentication required');
  }

  // Ensure tax profile exists for user for default tax year (2026)
  const taxYear = Number(formData?.taxYear || 2026);

  // 1. Get or create tax profile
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

    if (createError) {
      throw new DatabaseError(`Failed to initialize tax profile: ${createError.message}`);
    }
    taxProfile = newProfile;
  }

  const taxProfileId = taxProfile!.id;

  // 2. Load or create onboarding session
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
    // Create new session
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
      throw new DatabaseError(`Failed to create onboarding session: ${createSessionError?.message}`);
    }
    session = newSession;
  }

  // 3. Validate step transition
  const currentStep = session.current_step as OnboardingStep;
  OnboardingStateMachine.validateTransition(currentStep, targetStep, formData);

  // 4. Save step-specific module data to normalized profile tables
  // Map step name to corresponding module names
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

  // 5. Update session step progress and payload cache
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
}
