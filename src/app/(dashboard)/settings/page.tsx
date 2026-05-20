import { getUserSettings } from '@/features/settings';
import { PreferencesForm } from '@/features/settings/components/preferences-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
        <h1 className="text-2xl font-semibold tracking-tight">How should TaxLayer work for me?</h1>
        <p className="text-sm text-muted-foreground">
          Manage profile, preferences, notifications, theme, and security from one calm settings surface.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        {['Profile', 'Preferences', 'Notifications', 'Security'].map((section) => (
          <Card key={section} className="rounded-lg">
            <CardHeader><CardTitle>{section}</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {section === 'Preferences' ? 'Current section' : 'Available from the settings navigation'}
            </CardContent>
          </Card>
        ))}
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
