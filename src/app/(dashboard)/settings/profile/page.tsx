import { getProfile } from '@/features/settings';
import { ProfileForm } from '@/features/settings/components/profile-form';
import { Phase1TaxFactsWorkspace } from '@/features/settings/components/phase1-tax-facts-workspace';
import { getTaxIntelligenceProfile } from '@/features/settings/server/queries';
import { Suspense } from 'react';

export const metadata = {
  title: 'Profile Settings | Taxlyo',
  description: 'Update your personal profile information',
};

async function ProfileContent() {
  const [profile, taxProfile] = await Promise.all([
    getProfile(),
    getTaxIntelligenceProfile(2026),
  ]);

  return (
    <div className="space-y-6">
      <Phase1TaxFactsWorkspace
        initialProfile={taxProfile}
        fallbackName={{ firstName: profile.first_name ?? '', lastName: profile.last_name ?? '' }}
      />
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

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="h-48 flex items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      }
    >
      <ProfileContent />
    </Suspense>
  );
}
