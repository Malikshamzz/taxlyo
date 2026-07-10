import { useMemo } from 'react';
import { buildOnboardingProfilePatch } from '../sync-profile';
import type { OnboardingFormRawData } from '../schemas';

export function useProfileSync(formData: Partial<OnboardingFormRawData>) {
  return useMemo(() => buildOnboardingProfilePatch(formData), [formData]);
}
