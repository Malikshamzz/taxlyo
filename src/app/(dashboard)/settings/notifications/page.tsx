import { getUserSettings } from '@/features/settings';
import { PreferencesForm } from '@/features/settings/components/preferences-form';
import { Suspense } from 'react';

export const metadata = {
  title: 'Notifications Settings | TaxLayer',
  description: 'Manage your notification channels and email digest preferences',
};

async function NotificationsContent() {
  const settings = await getUserSettings();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Notification Preferences</h2>
        <p className="text-sm text-muted-foreground">
          Control how you receive alerts, summaries, and tax filing notifications.
        </p>
      </div>
      <PreferencesForm initialSettings={settings} />
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <Suspense
      fallback={
        <div className="h-48 flex items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      }
    >
      <NotificationsContent />
    </Suspense>
  );
}
