'use server';

import { createClient } from '@/services/supabase/server';
import { unstable_rethrow } from 'next/navigation';
import { AuthenticationError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import type { Json } from '@/types/database';
import { onboardingSchema } from '../schemas';
import { STEP_ORDER } from '../types';
import { buildOnboardingProfilePatch } from '../sync-profile';
import { saveOnboardingCheckpoint } from '../server/progress';
import { syncFinalOnboardingToCanonicalModules } from '../server/sync-canonical-modules';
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

    const canonicalProfile = await syncFinalOnboardingToCanonicalModules(
      supabase,
      user.id,
      taxYear,
      parsedProfile,
    );

    if (canonicalProfile.completeness.missingRequiredFields.length > 0) {
      return {
        success: false,
        code: 'PROFILE_INCOMPLETE',
        error: `Finish the required planning information before continuing: ${canonicalProfile.completeness.missingRequiredFields.join('; ')}.`,
      };
    }

    await saveOnboardingCheckpoint(supabase, {
      step: 'complete',
      completedSteps: [...STEP_ORDER],
      completionPercentage: canonicalProfile.completeness.overallScore,
      draftData: toJson({ finalizedTaxYear: taxYear }),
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
