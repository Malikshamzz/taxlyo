'use client';

import { useEffect, useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTheme } from 'next-themes';
import { settingsSchema, SettingsInput } from '../schemas/settings.schema';
import { updateUserSettings } from '../server/mutations';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2, Check } from 'lucide-react';
import { toast } from 'sonner';
import { useThemeStore, type AppTheme } from '@/store/themeStore';

interface PreferencesFormProps {
  initialSettings: {
    theme: string;
    currency: string;
    preferred_state: string | null;
    notifications: unknown;
  };
}

const US_STATES = [
  { code: '', name: 'No Preferred State' },
  { code: 'AL', name: 'Alabama' },
  { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' },
  { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' },
  { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' },
  { code: 'DE', name: 'Delaware' },
  { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' },
  { code: 'HI', name: 'Hawaii' },
  { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' },
  { code: 'IN', name: 'Indiana' },
  { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' },
  { code: 'KY', name: 'Kentucky' },
  { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' },
  { code: 'MD', name: 'Maryland' },
  { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' },
  { code: 'MN', name: 'Minnesota' },
  { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' },
  { code: 'MT', name: 'Montana' },
  { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' },
  { code: 'NH', name: 'New Hampshire' },
  { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' },
  { code: 'NY', name: 'New York' },
  { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' },
  { code: 'OH', name: 'Ohio' },
  { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' },
  { code: 'PA', name: 'Pennsylvania' },
  { code: 'RI', name: 'Rhode Island' },
  { code: 'SC', name: 'South Carolina' },
  { code: 'SD', name: 'South Dakota' },
  { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' },
  { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' },
  { code: 'VA', name: 'Virginia' },
  { code: 'WA', name: 'Washington' },
  { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' },
  { code: 'WY', name: 'Wyoming' }
];

export function PreferencesForm({ initialSettings }: PreferencesFormProps) {
  const [isPending, startTransition] = useTransition();
  const [success, setSuccess] = useState(false);
  const { setTheme } = useTheme();
  const { appTheme, setAppTheme } = useThemeStore();

  const notificationsObj = (typeof initialSettings.notifications === 'object' && initialSettings.notifications !== null
    ? initialSettings.notifications
    : { email: true, push: false }) as { email?: boolean; push?: boolean };

  const form = useForm<SettingsInput>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      // Use the Zustand store value as the source of truth so the form
      // always opens reflecting the *current* active theme, not a potentially
      // stale DB value (e.g. if the user changed theme via the topbar).
      theme: (appTheme as 'system' | 'light' | 'dark') || (initialSettings.theme as 'system' | 'light' | 'dark') || 'system',
      currency: (initialSettings.currency as 'USD' | 'EUR' | 'GBP' | 'CAD') || 'USD',
      preferred_state: initialSettings.preferred_state || '',
      notifications: {
        email: !!notificationsObj.email,
        push: !!notificationsObj.push,
      },
    },
  });

  // Keep the form field in sync whenever the Zustand store changes
  // (e.g. user toggled theme in the topbar while this form was mounted)
  useEffect(() => {
    form.setValue('theme', appTheme, { shouldDirty: false });
  }, [appTheme, form]);

  const onSubmit = (data: SettingsInput) => {
    setSuccess(false);
    startTransition(async () => {
      try {
        await updateUserSettings(data);
        setSuccess(true);
        toast.success('Preferences updated successfully');
        setTimeout(() => setSuccess(false), 3000);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to update preferences');
      }
    });
  };

  const selectedTheme = useWatch({
    control: form.control,
    name: 'theme',
  });

  // Remove old manual localStorage effects — the themeStore handles persistence.

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
      <div className="space-y-6">
        {/* Theme Settings */}
        <div className="space-y-3">
          <Label className="text-base font-semibold">Appearance Theme</Label>
          <p className="text-sm text-muted-foreground">
            Select the visual theme for your application workspace.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-2">
            {(['light', 'dark', 'system'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  const nextTheme = t as AppTheme;
                  // Update the form field
                  form.setValue('theme', nextTheme, { shouldDirty: true });
                  // Update the Zustand store (bridges topbar ThemeSwitcher)
                  setAppTheme(nextTheme);
                  // Apply the class via next-themes
                  setTheme(nextTheme);
                }}
                className={`relative flex flex-col items-center justify-center rounded-xl border p-4 text-center transition-all hover:bg-accent/40 ${
                  selectedTheme === t
                    ? 'border-primary bg-primary/5 text-primary shadow-sm font-semibold'
                    : 'border-muted bg-background text-muted-foreground'
                }`}
              >
                <span className="capitalize text-sm">{t}</span>
                {selectedTheme === t && (
                  <Check className="absolute top-2 right-2 h-4 w-4 text-primary" />
                )}
              </button>
            ))}
          </div>
        </div>

        <hr className="border-muted" />

        {/* Currency & State */}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="currency" className="text-sm font-semibold">Preferred Currency</Label>
            <p className="text-xs text-muted-foreground">Used for tax estimations and calculations.</p>
            <select
              id="currency"
              {...form.register('currency')}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <option value="USD">USD ($) - US Dollar</option>
              <option value="EUR">EUR (€) - Euro</option>
              <option value="GBP">GBP (£) - British Pound</option>
              <option value="CAD">CAD ($) - Canadian Dollar</option>
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="preferred_state" className="text-sm font-semibold">Filing State</Label>
            <p className="text-xs text-muted-foreground">Select your primary state for tax rules.</p>
            <select
              id="preferred_state"
              {...form.register('preferred_state')}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {US_STATES.map((state) => (
                <option key={state.code} value={state.code}>
                  {state.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <hr className="border-muted" />

        {/* Notifications */}
        <div className="space-y-4">
          <Label className="text-base font-semibold">Notification Channels</Label>
          <p className="text-sm text-muted-foreground">
            Configure how and where you want to receive simulation updates and alerts.
          </p>
          <div className="space-y-4 pt-2">
            <label className="flex items-start space-x-3 cursor-pointer">
              <input
                type="checkbox"
                {...form.register('notifications.email')}
                className="mt-1 h-4 w-4 rounded border-input bg-background text-primary focus:ring-primary"
              />
              <div className="space-y-0.5">
                <span className="text-sm font-medium">Email Alerts</span>
                <p className="text-xs text-muted-foreground">Receive weekly digests, filing deadlines, and tax audit risk reports.</p>
              </div>
            </label>

            <label className="flex items-start space-x-3 cursor-pointer">
              <input
                type="checkbox"
                {...form.register('notifications.push')}
                className="mt-1 h-4 w-4 rounded border-input bg-background text-primary focus:ring-primary"
              />
              <div className="space-y-0.5">
                <span className="text-sm font-medium">Push Notifications</span>
                <p className="text-xs text-muted-foreground">Get real-time browser alerts when simulations are updated or AI deductions are ready.</p>
              </div>
            </label>
          </div>
        </div>
      </div>

      <div className="flex items-center space-x-4 pt-2">
        <Button type="submit" disabled={isPending} className="px-6">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save Preferences
        </Button>
        {success && (
          <span className="text-sm text-green-600 animate-fade-in flex items-center">
            <Check className="mr-1 h-4 w-4" /> Preferences saved!
          </span>
        )}
      </div>
    </form>
  );
}
