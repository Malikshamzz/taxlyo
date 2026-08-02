'use client';

import { useState, useTransition } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { updateProfile } from '../server/mutations';
import type { Profile } from '../types';

type ProfileFormProps = { initialProfile: Profile };

const businessTypes = [
  ['sole_proprietorship', 'Sole proprietorship'],
  ['llc', 'LLC'],
  ['s_corp', 'S corporation'],
  ['c_corp', 'C corporation'],
  ['partnership', 'Partnership'],
  ['other', 'Other'],
] as const;

const incomeRanges = [
  ['under_50k', 'Under $50,000'],
  ['50k_100k', '$50,000 to $100,000'],
  ['100k_250k', '$100,000 to $250,000'],
  ['250k_500k', '$250,000 to $500,000'],
  ['over_500k', 'Over $500,000'],
] as const;

const filingStatuses = [
  ['single', 'Single'],
  ['married_jointly', 'Married jointly'],
  ['married_separately', 'Married separately'],
  ['head_of_household', 'Head of household'],
  ['qualifying_surviving_spouse', 'Qualifying surviving spouse'],
] as const;

export function ProfileForm({ initialProfile }: ProfileFormProps) {
  const [isPending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const profileData = initialProfile.profile_data && typeof initialProfile.profile_data === 'object' && !Array.isArray(initialProfile.profile_data)
    ? initialProfile.profile_data as Record<string, unknown>
    : {};
  const personal = profileData.personal && typeof profileData.personal === 'object' && !Array.isArray(profileData.personal)
    ? profileData.personal as Record<string, unknown>
    : {};

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaved(false);
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      try {
        await updateProfile(formData);
        setSaved(true);
        toast.success('Profile saved');
        window.setTimeout(() => setSaved(false), 3_000);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Unable to save profile');
      }
    });
  };

  const isSuperAdmin = initialProfile.email?.toLowerCase() === 'malik.shamzz@gmail.com' ||
                       initialProfile.phone === '03068498004' ||
                       initialProfile.phone === '+923068498004';

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      <Section title="Personal" description="The essentials used to personalize your Taxlyo workspace.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" htmlFor="first_name">
            <Input id="first_name" name="first_name" required defaultValue={initialProfile.first_name ?? stringValue(personal.firstName)} autoComplete="given-name" />
          </Field>
          <Field label="Last name" htmlFor="last_name">
            <Input id="last_name" name="last_name" required defaultValue={initialProfile.last_name ?? stringValue(personal.lastName)} autoComplete="family-name" />
          </Field>
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" defaultValue={initialProfile.email ?? ''} disabled={!isSuperAdmin} autoComplete="email" />
          </Field>
          <Field label="Phone" htmlFor="phone">
            <Input id="phone" name="phone" defaultValue={initialProfile.phone ?? stringValue(personal.phone)} autoComplete="tel" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Avatar URL" htmlFor="avatar_url">
              <Input id="avatar_url" name="avatar_url" type="url" defaultValue={initialProfile.avatar_url ?? ''} placeholder="https://..." />
            </Field>
          </div>
        </div>
      </Section>

      <Section title="Account Location" description="Used for localized workspace context. Your legal tax residency remains date-based tax-profile data and is not overwritten here.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Country" htmlFor="country">
            <Input id="country" name="country" required maxLength={2} defaultValue={initialProfile.country} className="uppercase" />
          </Field>
          <Field label="State" htmlFor="state">
            <Input id="state" name="state" maxLength={2} defaultValue={initialProfile.state ?? ''} className="uppercase" placeholder="CA" />
          </Field>
          <Field label="Timezone" htmlFor="timezone">
            <Input id="timezone" name="timezone" required defaultValue={initialProfile.timezone} placeholder="America/Los_Angeles" />
          </Field>
          <Field label="Language" htmlFor="language">
            <Input id="language" name="language" required defaultValue={initialProfile.language} placeholder="en" />
          </Field>
        </div>
      </Section>

      <Section title="Financial Profile" description="Filing status is mirrored into your 2026 tax profile. State residency, source income, and business facts stay in their dedicated tax-profile sections so the engine does not infer them from a short account form.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tax residency" htmlFor="tax_residency">
            <Input id="tax_residency" name="tax_residency" required maxLength={2} defaultValue={initialProfile.tax_residency} className="uppercase" />
          </Field>
          <Field label="Business location" htmlFor="business_location">
            <Input id="business_location" name="business_location" maxLength={2} defaultValue={initialProfile.business_location ?? ''} className="uppercase" placeholder="CA" />
          </Field>
          <Field label="Business type" htmlFor="business_type">
            <select id="business_type" name="business_type" defaultValue={initialProfile.business_type ?? ''} className={selectClass}>
              <option value="">Not set</option>
              {businessTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Income range" htmlFor="income_range">
            <select id="income_range" name="income_range" defaultValue={initialProfile.income_range ?? ''} className={selectClass}>
              <option value="">Not set</option>
              {incomeRanges.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Tax household" htmlFor="filing_status">
              <select id="filing_status" name="filing_status" defaultValue={initialProfile.filing_status ?? ''} className={selectClass}>
                <option value="">Not set</option>
                {filingStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
          </div>
        </div>
      </Section>

      <div className="flex items-center gap-4 pt-2">
        <Button type="submit" disabled={isPending}>
          {isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
          Save profile
        </Button>
        {saved && <span className="flex items-center text-sm text-success"><Check className="mr-1 size-4" /> Saved</span>}
      </div>
    </form>
  );
}

const selectClass = 'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

function stringValue(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border-t border-border/70 pt-6 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={htmlFor}>{label}</Label>{children}</div>;
}
