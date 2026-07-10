'use server';

import { createClient } from '@/services/supabase/server';
import { unstable_rethrow } from 'next/navigation';
import { AuthenticationError, StateTransitionError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { createProfileSnapshot, loadFullProfile, saveModule } from '@/services/profile/profile.service';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import type { Json } from '@/types/database';
import { onboardingSchema } from '../schemas';
import { STEP_ORDER } from '../types';
import { buildOnboardingProfilePatch } from '../sync-profile';
import { saveOnboardingCheckpoint } from '../server/progress';
import {
  describeActionError,
  toOnboardingActionFailure,
  type OnboardingActionFailure,
} from './action-result';

export type FinalizeOnboardingResult =
  | { success: true; redirectUrl: string }
  | OnboardingActionFailure;

function toJson(value: unknown): Json {
  return value === undefined ? null : value as Json;
}

export async function finalizeOnboardingAction(
  formData: Record<string, unknown>
): Promise<FinalizeOnboardingResult> {
  try {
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

    await loadFullProfile(supabase, user.id, taxYear);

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
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new StateTransitionError(`Validation failed on final check: ${message}`);
    }

    await saveOnboardingCheckpoint(supabase, {
      step: 'complete',
      completedSteps: [...STEP_ORDER],
      completionPercentage: 100,
      draftData: toJson(parsedProfile),
      profilePatch: buildOnboardingProfilePatch(parsedProfile),
      eventType: 'ONBOARDING_FINISHED',
      eventMetadata: {
        mode: 'finalize',
        sourceStep: 'special-situations',
        targetStep: 'complete',
        idempotencyKey: `${user.id}:finalize:${taxYear}:${Date.now()}`,
      },
      isCompleted: true,
    });

    try {
      await createProfileSnapshot(supabase, user.id, taxYear, 'Initial profile setup via onboarding');
    } catch (err) {
      console.error('Failed to create initial profile version snapshot:', err);
    }

    return {
      success: true,
      redirectUrl: '/dashboard',
    };
  } catch (error) {
    unstable_rethrow(error);
    logger.error('[Onboarding] Failed to finalize onboarding.', {
      error: describeActionError(error),
    });

    return toOnboardingActionFailure(
      error,
      'Failed to complete onboarding. Please review the highlighted fields and retry.'
    );
  }
}
