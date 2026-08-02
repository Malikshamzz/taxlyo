import Link from 'next/link';
import { redirect, unstable_rethrow } from 'next/navigation';
import { BrandLogo } from '@/components/brand/brand-logo';
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap';
import { OnboardingFlow } from '@/features/onboarding/components/OnboardingFlow';
import { onboardingDraftSchema } from '@/features/onboarding/schemas';
import { buildOnboardingEditDraft } from '@/features/onboarding/sync-profile';
import { STEP_ORDER, type OnboardingStep } from '@/features/onboarding/types';
import { loadFullProfile } from '@/services/profile/profile.service';
import { createClient } from '@/services/supabase/server';
import type { Database } from '@/types/database';

type OnboardingSession = Pick<
  Database['public']['Tables']['onboarding_progress']['Row'],
  'current_step' | 'draft_data' | 'is_completed' | 'version'
>;

function getSavedStep(step: string | undefined): OnboardingStep {
  if (step && STEP_ORDER.includes(step as OnboardingStep)) {
    return step as OnboardingStep;
  }

  return 'welcome';
}

function getSingleSearchParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function getEditStep(step: string | undefined): OnboardingStep {
  if (step && STEP_ORDER.includes(step as OnboardingStep) && step !== 'welcome' && step !== 'complete') {
    return step as OnboardingStep;
  }

  return 'personal';
}

function isSchemaOutOfDate(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : error && typeof error === 'object' && 'message' in error
      ? String(error.message)
      : String(error);

  return /PGRST202|PGRST204|does not exist|schema cache/i.test(message);
}

function OnboardingSetupIssue({ schemaOutOfDate = false }: { schemaOutOfDate?: boolean }) {
  const isDevelopment = process.env.NODE_ENV === 'development';

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-8 text-center shadow-sm">
        <BrandLogo className="mb-8 justify-center" priority />
        <h1 className="text-2xl font-semibold">
          {schemaOutOfDate ? 'Onboarding database update required' : 'Onboarding is temporarily unavailable'}
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {schemaOutOfDate
            ? isDevelopment
              ? 'The connected Supabase project is missing the current onboarding schema. Apply migrations 20260711000000 through 20260711020000, then retry.'
              : 'The profile service needs a database update. Please try again shortly.'
            : 'We could not load the profile setup data needed to continue. Please try again, or sign in again if your session expired.'}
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

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string | string[]; step?: string | string[] }>;
}) {
  const query = await searchParams;
  const isEditMode = getSingleSearchParam(query.edit) === '1';
  const requestedEditStep = getEditStep(getSingleSearchParam(query.step));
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
    return <OnboardingSetupIssue schemaOutOfDate={isSchemaOutOfDate(error)} />;
  }

  if ((profile.onboarding_completed || profile.onboarding_status === 'completed') && !isEditMode) {
    redirect('/dashboard');
  }

  let progressResult;
  try {
    progressResult = await supabase
      .from('onboarding_progress')
      .select('current_step, draft_data, is_completed, version')
      .eq('user_id', user.id)
      .maybeSingle();
  } catch (error) {
    unstable_rethrow(error);
    console.error('[Onboarding] Progress load failed:', error);
    return <OnboardingSetupIssue schemaOutOfDate={isSchemaOutOfDate(error)} />;
  }

  const { data: progress, error: progressError } = progressResult;

  if (progressError) {
    console.error('[Onboarding] Progress load failed:', progressError);
    return <OnboardingSetupIssue schemaOutOfDate={isSchemaOutOfDate(progressError)} />;
  }

  const onboardingSession = progress as OnboardingSession | null;

  const savedStep = isEditMode
    ? requestedEditStep
    : onboardingSession?.is_completed
      ? 'complete'
      : getSavedStep(onboardingSession?.current_step);
  const profileSource = profile.profile_data;
  const legacyDraftSource = onboardingSession?.draft_data ?? {};
  let parsedMetadata;
  if (isEditMode) {
    try {
      parsedMetadata = {
        success: true as const,
        data: buildOnboardingEditDraft(await loadFullProfile(supabase, user.id, 2026)),
      };
    } catch (error) {
      console.error('[Onboarding] Canonical edit-profile load failed:', error);
      return <OnboardingSetupIssue schemaOutOfDate={isSchemaOutOfDate(error)} />;
    }
  } else {
    parsedMetadata = onboardingDraftSchema.safeParse(
      profileSource && typeof profileSource === 'object' && !Array.isArray(profileSource)
        ? profileSource
        : legacyDraftSource,
    );
  }
  const metadata = parsedMetadata.success ? parsedMetadata.data : {};

  return (
    <OnboardingFlow
      initialStep={savedStep}
      initialVersion={onboardingSession?.version ?? 1}
      initialData={metadata}
      editMode={isEditMode}
    />
  );
}
