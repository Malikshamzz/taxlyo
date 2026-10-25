import { getProfile } from '@/features/settings';
import { ProfileForm } from '@/features/settings/components/profile-form';
import { Phase1TaxFactsWorkspace } from '@/features/settings/components/phase1-tax-facts-workspace';
import { getTaxIntelligenceProfile } from '@/features/settings/server/queries';
import { Suspense } from 'react';
import { DashboardTaxYearAlert, DashboardTaxYearSelector } from '@/features/dashboard/components/dashboard-tax-year-selector';
import { resolveDashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';

export const metadata = {
  title: 'Profile Settings | Taxlyo',
  description: 'Update your personal profile information',
};

async function ProfileContent({ searchParams }: {
  readonly searchParams: Promise<{ readonly taxYear?: string | string[] }>;
}) {
  const selection = resolveDashboardTaxYear((await searchParams).taxYear);
  const profile = await getProfile();
  const taxProfile = selection.status === 'selected'
    ? await getTaxIntelligenceProfile(selection.taxYear)
    : null;

  return (
    <div className="space-y-6">
      <DashboardTaxYearSelector selectedTaxYear={selection.status === 'selected' ? selection.taxYear : null} basePath="/settings/profile" />
      {selection.status === 'invalid' ? <DashboardTaxYearAlert message={selection.message} /> : taxProfile ? (
        <Phase1TaxFactsWorkspace
          key={selection.taxYear}
          initialProfile={taxProfile}
          fallbackName={{ firstName: profile.first_name ?? '', lastName: profile.last_name ?? '' }}
        />
      ) : null}
      <div>
        <h2 className="text-xl font-semibold">Personal Profile</h2>
        <p className="text-sm text-muted-foreground">
          Update the permanent profile Taxlyo uses for planning and personalization.
        </p>
      </div>
      <ProfileForm initialProfile={profile} />
    </div>
  );
}

export default function ProfilePage({ searchParams }: {
  readonly searchParams: Promise<{ readonly taxYear?: string | string[] }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-48 flex items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      }
    >
      <ProfileContent searchParams={searchParams} />
    </Suspense>
  );
}
