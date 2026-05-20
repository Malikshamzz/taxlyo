/* eslint-disable @typescript-eslint/no-explicit-any */
import { redirect } from 'next/navigation';
import { createClient } from '@/services/supabase/server';
import { OnboardingFlow } from '@/features/onboarding/components/OnboardingFlow';
import { type OnboardingStep, type RawOnboardingMetadata } from '@/features/onboarding/types';
import type { Database } from '@/types/database';

type OnboardingProgress = Database['public']['Tables']['onboarding_progress']['Row'];

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Check if onboarding is already completed
  const { data: profile } = await supabase
    .from('profiles')
    .select('onboarding_status')
    .eq('id', user.id)
    .single();

  const currentProfile = profile as { onboarding_status: string } | null;

  if (currentProfile?.onboarding_status === 'completed') {
    redirect('/dashboard');
  }

  // Fetch saved progress for optimistic initialization
  const { data: progress } = await supabase
    .from('onboarding_progress')
    .select('current_step, metadata')
    .eq('user_id', user.id)
    .single();

  // Explicit cast to handle TypeScript inference issue
  const onboardingProgress = progress as unknown as Pick<OnboardingProgress, 'current_step' | 'metadata'> | null;

  const savedStep = (onboardingProgress?.current_step as OnboardingStep) || 'welcome';
  const metadata = (onboardingProgress?.metadata as RawOnboardingMetadata) || {};

  return (
    <OnboardingFlow
      initialStep={savedStep}
      initialData={metadata as any}
    />
  );
}
