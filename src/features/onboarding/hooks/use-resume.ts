import { useCallback, useState } from 'react';
import { getLocalDraftSnapshot } from '@/lib/offline/onboarding-cache';
import type { OnboardingStep } from '../types';

export function useResume() {
  const [isLoadingResume, setIsLoadingResume] = useState(false);

  const loadLocalResume = useCallback(async (): Promise<{
    step: OnboardingStep;
    formData: Record<string, unknown>;
    savedAt: number;
  } | null> => {
    setIsLoadingResume(true);
    try {
      const snapshot = await getLocalDraftSnapshot();
      return snapshot
        ? { step: snapshot.step, formData: snapshot.formData, savedAt: snapshot.savedAt }
        : null;
    } finally {
      setIsLoadingResume(false);
    }
  }, []);

  return { isLoadingResume, loadLocalResume };
}
