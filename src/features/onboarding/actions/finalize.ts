'use server';

import { createClient } from '@/services/supabase/server';
import { AuthenticationError, DatabaseError, StateTransitionError } from '@/lib/errors';
import { createProfileSnapshot, saveModule } from '@/services/profile/profile.service';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import type { Json } from '@/types/database';
import { onboardingSchema } from '../schemas';

export async function finalizeOnboardingAction(formData: Record<string, unknown>) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new AuthenticationError('Authentication required');
  }

  await ensureUserProfile(supabase, user);

  const parsedProfile = onboardingSchema.parse(formData);
  const taxYear = parsedProfile.taxYear;

  const { data: taxProfile, error: taxProfileError } = await supabase
    .from('tax_profiles')
    .select('id')
    .eq('user_id', user.id)
    .eq('tax_year', taxYear)
    .single();

  if (taxProfileError || !taxProfile) {
    throw new DatabaseError(`Failed to load tax profile for completion: ${taxProfileError?.message ?? 'missing profile'}`);
  }

  // 1. Get the current onboarding session
  const { error: sessionError } = await supabase
    .from('onboarding_sessions')
    .select('id')
    .eq('user_id', user.id)
    .eq('tax_profile_id', taxProfile.id)
    .eq('status', 'in_progress')
    .maybeSingle();

  if (sessionError) {
    throw new DatabaseError(`Failed to load onboarding session: ${sessionError.message}`);
  }

  // 2. Run non-draft validation and save of all modules to enforce complete rules
  try {
    await saveModule(supabase, user.id, taxYear, 'personal', parsedProfile.personal, false);
    await saveModule(supabase, user.id, taxYear, 'filing', parsedProfile.filing, false);
    await saveModule(supabase, user.id, taxYear, 'household', parsedProfile.household, false);
    await saveModule(supabase, user.id, taxYear, 'state_residency', parsedProfile.state_residency, false);
    await saveModule(supabase, user.id, taxYear, 'income', parsedProfile.income, false);
    await saveModule(supabase, user.id, taxYear, 'business', parsedProfile.business, false);
    await saveModule(supabase, user.id, taxYear, 'assets', parsedProfile.assets, false);
    await saveModule(supabase, user.id, taxYear, 'investments', parsedProfile.investments, false);
    await saveModule(supabase, user.id, taxYear, 'rentals', parsedProfile.rentals, false);
    await saveModule(supabase, user.id, taxYear, 'deductions', parsedProfile.deductions, false);
    await saveModule(supabase, user.id, taxYear, 'special_situations', parsedProfile.special_situations, false);

    // Save modules in final non-draft mode to enforce validation constraints
    // (module list defined here for reference — actual save is per-step in save-step.ts)

    // 3. Mark the tax_profiles as complete/active
    await supabase
      .from('tax_profiles')
      .update({
        profile_status: 'complete',
        last_reviewed_at: new Date().toISOString(),
      })
      .eq('id', taxProfile.id);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    throw new StateTransitionError(`Validation failed on final check: ${message}`);
  }

  // 4. Update the onboarding session status to completed
  const now = new Date().toISOString();
  await supabase
    .from('onboarding_sessions')
    .update({
      current_step: 'complete',
      status: 'completed',
      completed_at: now,
      updated_at: now,
      payload: parsedProfile as unknown as Json,
    })
    .eq('user_id', user.id)
    .eq('tax_profile_id', taxProfile.id);

  // 5. Update user profile to mark onboarding as completed
  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      onboarding_status: 'completed',
    })
    .eq('id', user.id);

  if (profileError) {
    throw new DatabaseError(`Failed to update profile onboarding status: ${profileError.message}`);
  }

  // 6. Create the initial version snapshot of the full profile state
  try {
    await createProfileSnapshot(supabase, user.id, taxYear, 'Initial profile setup via onboarding');
  } catch (err) {
    console.error('Failed to create initial profile version snapshot:', err);
  }

  return {
    success: true,
    redirectUrl: '/dashboard',
  };
}
