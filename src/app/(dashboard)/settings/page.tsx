import { getUserSettings } from '@/features/settings';
import { PreferencesForm } from '@/features/settings/components/preferences-form';
import { Suspense } from 'react';

export const metadata = {
  title: 'Preferences Settings | TaxLayer',
  description: 'Manage your theme, currency, state, and notifications preferences',
};

async function PreferencesContent() {
  const settings = await getUserSettings();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">General Preferences</h2>
        <p className="text-sm text-muted-foreground">
          Customize your experience, reporting currency, and alert methods.
        </p>
      </div>
      <PreferencesForm initialSettings={settings} />
    </div>
  );
}

export default function PreferencesPage() {
  return (
    <Suspense
      fallback={
        <div className="h-48 flex items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      }
    >
      <PreferencesContent />
    </Suspense>
  );
}
