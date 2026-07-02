import Link from 'next/link';
import { redirect, unstable_rethrow } from 'next/navigation';
import { BrandLogo } from '@/components/brand/brand-logo';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import { OnboardingFlow } from '@/features/onboarding/components/OnboardingFlow';
import { onboardingDraftSchema } from '@/features/onboarding/schemas';
import { STEP_ORDER, type OnboardingStep } from '@/features/onboarding/types';
import { createClient } from '@/services/supabase/server';
import type { Database } from '@/types/database';

type OnboardingSession = Pick<
  Database['public']['Tables']['onboarding_sessions']['Row'],
  'current_step' | 'payload' | 'status' | 'version'
>;

function getSavedStep(step: string | undefined): OnboardingStep {
  if (step && STEP_ORDER.includes(step as OnboardingStep)) {
    return step as OnboardingStep;
  }

  return 'welcome';
}

function OnboardingSetupIssue() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-8 text-center shadow-sm">
        <BrandLogo className="mb-8 justify-center" priority />
        <h1 className="text-2xl font-semibold">Onboarding is temporarily unavailable</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          We could not load the profile setup data needed to continue. Please try again, or sign in again if your session expired.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link
            href="/onboarding"
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Retry
          </Link>
          <Link
            href="/auth/login?redirect=/onboarding"
            className="rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-secondary"
          >
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}

export default async function OnboardingPage() {
  let supabase;
  try {
    supabase = await createClient();
  } catch (error) {
    unstable_rethrow(error);
    console.error('[Onboarding] Supabase client bootstrap failed:', error);
    return <OnboardingSetupIssue />;
  }

  let authResult;
  try {
    authResult = await supabase.auth.getUser();
  } catch (error) {
    unstable_rethrow(error);
    console.error('[Onboarding] User lookup failed:', error);
    return <OnboardingSetupIssue />;
  }

  const {
    data: { user },
    error: authError,
  } = authResult;

  if (authError) {
    console.error('[Onboarding] Auth session failed:', authError);
  }

  if (!user) {
    redirect('/auth/login?redirect=/onboarding');
  }

  let profile;
  try {
    profile = await ensureUserProfile(supabase, user);
  } catch (error) {
    console.error('[Onboarding] Profile bootstrap failed:', error);
    return <OnboardingSetupIssue />;
  }

  if (profile.onboarding_status === 'completed') {
    redirect('/dashboard');
  }

  let sessionResult;
  try {
    sessionResult = await supabase
      .from('onboarding_sessions')
      .select('current_step, payload, status, version')
      .eq('user_id', user.id)
      .neq('status', 'abandoned')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
  } catch (error) {
    unstable_rethrow(error);
    console.error('[Onboarding] Session load failed:', error);
    return <OnboardingSetupIssue />;
  }

  const { data: session, error: sessionError } = sessionResult;

  if (sessionError) {
    console.error('[Onboarding] Session load failed:', sessionError);
    return <OnboardingSetupIssue />;
  }

  const onboardingSession = session as OnboardingSession | null;

  const savedStep = onboardingSession?.status === 'completed'
    ? 'complete'
    : getSavedStep(onboardingSession?.current_step);
  const parsedMetadata = onboardingDraftSchema.safeParse(onboardingSession?.payload ?? {});
  const metadata = parsedMetadata.success ? parsedMetadata.data : {};

  return (
    <OnboardingFlow
      initialStep={savedStep}
      initialVersion={onboardingSession?.version ?? 1}
      initialData={metadata}
    />
  );
}
