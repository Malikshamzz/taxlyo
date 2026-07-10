'use server';

import { createClient } from '@/services/supabase/server';
import { revalidatePath } from 'next/cache';
import { loadFullProfile, saveModule } from '@/services/profile/profile.service';
import type { ProfileModuleName } from '@/types/profile.types';
import { buildOnboardingProfilePatch } from '@/features/onboarding/sync-profile';

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  // Parse household metadata safely
  const household = (() => {
    const value = formData.get('household_metadata') as string | null;
    if (!value) return [];
    const trimmed = value.trim();
    if (trimmed === '' || trimmed === '[]') return [];
    try {
      return JSON.parse(trimmed);
    } catch (e) {
      console.error('Failed to parse household_metadata JSON:', e);
      return [];
    }
  })();

  // Update basic profile fields
  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      full_name: formData.get('full_name') as string,
      avatar_url: formData.get('avatar_url') as string | null,
      state: formData.get('state') as string | null,
      business_type: formData.get('business_type') as string | null,
      income_range: formData.get('income_range') as string | null,
    } as never)
    .eq('id', user.id);

  if (profileError) {
    console.error('Supabase profile update error:', profileError);
    throw profileError;
  }

    // Update household metadata in tax_profiles (linked by user_id)
  const { error: householdError } = await supabase
    .from('tax_profiles')
    .update({ household_metadata: household })
    .eq('user_id', user.id);


  if (householdError) {
    console.error('Supabase household metadata update error:', householdError);
    throw householdError;
  }

  const taxProfilePayload = formData.get('tax_profile_payload');
  if (typeof taxProfilePayload === 'string' && taxProfilePayload.trim()) {
    let parsedPayload: {
      taxYear?: number;
      personal?: unknown;
      filing?: unknown;
      household?: unknown;
      state_residency?: unknown;
      income?: unknown;
      business?: unknown;
      assets?: unknown;
    };

    try {
      parsedPayload = JSON.parse(taxProfilePayload);
    } catch {
      throw new Error('Invalid tax profile payload');
    }

    const taxYear = Number(parsedPayload.taxYear || 2026);
    const personal = parsedPayload.personal as { firstName?: string; lastName?: string; phone?: string } | undefined;
    const filing = parsedPayload.filing as { filingStatus?: string } | undefined;
    const profilePatch = buildOnboardingProfilePatch(parsedPayload as Record<string, unknown>);
    const { data: existingSourceProfile } = await supabase
      .from('profiles')
      .select('profile_data')
      .eq('id', user.id)
      .maybeSingle();
    const existingProfileData =
      existingSourceProfile?.profile_data &&
      typeof existingSourceProfile.profile_data === 'object' &&
      !Array.isArray(existingSourceProfile.profile_data)
        ? existingSourceProfile.profile_data as Record<string, unknown>
        : {};
    const mergedProfileData = {
      ...existingProfileData,
      ...(profilePatch as Record<string, unknown>),
    };

    const { error: profileSyncError } = await supabase
      .from('profiles')
      .update({
        first_name: personal?.firstName || null,
        last_name: personal?.lastName || null,
        phone: personal?.phone || null,
        filing_status: filing?.filingStatus || null,
        profile_data: mergedProfileData,
        profile_completion: 100,
      } as never)
      .eq('id', user.id);

    if (profileSyncError) {
      console.error('Supabase profile source sync error:', profileSyncError);
      throw profileSyncError;
    }

    await loadFullProfile(supabase, user.id, taxYear);

    const modules: Array<[ProfileModuleName, unknown]> = [
      ['personal', parsedPayload.personal],
      ['filing', parsedPayload.filing],
      ['household', parsedPayload.household],
      ['state_residency', parsedPayload.state_residency],
      ['income', parsedPayload.income],
      ['business', parsedPayload.business],
      ['assets', parsedPayload.assets],
    ];

    for (const [moduleName, payload] of modules) {
      if (payload !== undefined) {
        await saveModule(supabase, user.id, taxYear, moduleName, payload, true);
      }
    }
  }

  revalidatePath('/settings/profile');
  revalidatePath('/dashboard');
  revalidatePath('/income');
}

export async function updatePassword(formData: FormData) {
  const supabase = await createClient();
  const newPassword = formData.get('new_password') as string;

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

import { settingsSchema, SettingsInput } from '../schemas/settings.schema';

export async function updateUserSettings(settings: SettingsInput) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const parsed = settingsSchema.parse(settings);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase.from('user_settings') as any)
    .update({
      theme: parsed.theme,
      currency: parsed.currency,
      preferred_state: parsed.preferred_state || null,
      notifications: parsed.notifications,
    })
    .eq('user_id', user.id);

  if (error) throw error;
  revalidatePath('/settings');
}
