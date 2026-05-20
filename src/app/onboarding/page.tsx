import { redirect } from 'next/navigation';
import { createClient } from '@/services/supabase/server';
import { OnboardingFlow } from '@/features/onboarding/components/OnboardingFlow';
import { onboardingSchema } from '@/features/onboarding/schemas';
import { STEP_ORDER, type OnboardingStep } from '@/features/onboarding/types';
import type { Database } from '@/types/database';

type OnboardingProgress = Database['public']['Tables']['onboarding_progress']['Row'];

function getSavedStep(step: string | undefined): OnboardingStep {
  if (step && STEP_ORDER.includes(step as OnboardingStep)) {
    return step as OnboardingStep;
  }

  return 'welcome';
}

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/sign-in?redirect=/onboarding');
  }

  // Check if onboarding is already completed
  const { data: profile } = await supabase
    .from('profiles')
    .select('onboarding_status')
    .eq('id', user.id)
    .maybeSingle();

  const currentProfile = profile as { onboarding_status: string } | null;

  if (currentProfile?.onboarding_status === 'completed') {
    redirect('/dashboard');
  }

  // Fetch saved progress for optimistic initialization
  const { data: progress } = await supabase
    .from('onboarding_progress')
    .select('current_step, metadata, version')
    .eq('user_id', user.id)
    .maybeSingle();

  const onboardingProgress = progress as unknown as Pick<OnboardingProgress, 'current_step' | 'metadata' | 'version'> | null;

  const savedStep = getSavedStep(onboardingProgress?.current_step);
  const parsedMetadata = onboardingSchema.partial().safeParse(onboardingProgress?.metadata ?? {});
  const metadata = parsedMetadata.success ? parsedMetadata.data : {};

  return (
    <OnboardingFlow
      initialStep={savedStep}
      initialVersion={onboardingProgress?.version ?? 1}
      initialData={metadata}
    />
  );
}
