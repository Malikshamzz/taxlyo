'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/services/supabase/server';
import { loadFullProfile, saveModule } from '@/services/profile/profile.service';
import { resetPasswordSchema } from '@/schemas/auth.schema';
import { profileSettingsSchema, settingsSchema, type SettingsInput } from '../schemas/settings.schema';

function textValue(value: FormDataEntryValue | null) {
  return typeof value === 'string' ? value : '';
}

function asJsonObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function normalizePhone(phone: string): string {
  let cleaned = phone.replace(/\s+/g, '').replace(/[-\(\)]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '+92' + cleaned.substring(1);
  } else if (!cleaned.startsWith('+')) {
    if (cleaned.startsWith('3') && cleaned.length === 10) {
      cleaned = '+92' + cleaned;
    } else {
      cleaned = '+' + cleaned;
    }
  }
  return cleaned;
}

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required. Please sign in again.');

  const parsed = profileSettingsSchema.parse({
    first_name: textValue(formData.get('first_name')),
    last_name: textValue(formData.get('last_name')),
    phone: textValue(formData.get('phone')) || null,
    email: textValue(formData.get('email')) || null,
    avatar_url: textValue(formData.get('avatar_url')),
    country: textValue(formData.get('country')),
    timezone: textValue(formData.get('timezone')),
    language: textValue(formData.get('language')),
    state: textValue(formData.get('state')),
    tax_residency: textValue(formData.get('tax_residency')),
    business_location: textValue(formData.get('business_location')),
    business_type: textValue(formData.get('business_type')) || null,
    income_range: textValue(formData.get('income_range')) || null,
    filing_status: textValue(formData.get('filing_status')) || null,
  });

  const normalizedPhoneVal = parsed.phone ? normalizePhone(parsed.phone) : null;

  // Update Supabase Auth email if it has changed
  if (parsed.email && parsed.email !== user.email) {
    const { error: authEmailError } = await supabase.auth.updateUser({ email: parsed.email });
    if (authEmailError) throw new Error(`Unable to update auth email: ${authEmailError.message}`);
  }

  // Update Supabase Auth phone if it has changed
  if (normalizedPhoneVal && normalizedPhoneVal !== user.phone) {
    const { error: authPhoneError } = await supabase.auth.updateUser({ phone: normalizedPhoneVal });
    if (authPhoneError) throw new Error(`Unable to update auth phone: ${authPhoneError.message}`);
  }

  const { data: existingProfile, error: fetchError } = await supabase
    .from('profiles')
    .select('profile_data')
    .eq('id', user.id)
    .maybeSingle();

  if (fetchError) throw new Error(`Unable to load profile: ${fetchError.message}`);

  const profileData = asJsonObject(existingProfile?.profile_data);
  const personal = asJsonObject(profileData.personal);
  const filing = asJsonObject(profileData.filing);
  const summary = asJsonObject(profileData.summary);
  const existingEmail = typeof personal.email === 'string' ? personal.email : null;
  const canonicalProfile = await loadFullProfile(supabase, user.id, 2026);
  const filingStatus = parsed.filing_status ?? canonicalProfile.filing?.filingStatus ?? 'single';

  // `profiles` is useful for account settings, but the tax engines read the
  // normalized profile. Mirror fields with the same legal meaning before the
  // account-level projection is saved so editing Settings cannot leave two
  // divergent filing/person records behind.
  await saveModule(supabase, user.id, 2026, 'personal', {
    ...(canonicalProfile.personal ?? {}),
    firstName: parsed.first_name,
    lastName: parsed.last_name,
    phone: normalizedPhoneVal,
    email: parsed.email ?? user.email ?? existingEmail,
  }, true);
  await saveModule(supabase, user.id, 2026, 'filing', {
    ...(canonicalProfile.filing ?? {}),
    filingStatus,
  }, true);

  const nextProfileData = {
    ...profileData,
    personal: {
      ...personal,
      firstName: parsed.first_name,
      lastName: parsed.last_name,
      phone: normalizedPhoneVal,
      email: parsed.email ?? user.email ?? existingEmail,
    },
    filing: { ...filing, filingStatus },
    summary: {
      ...summary,
      // `state` is an account-location preference. Legal residency requires
      // dates, domicile, allocation, and local-jurisdiction facts, so it must
      // stay in the normalized state-residency module instead of overwriting it.
      accountState: parsed.state || null,
      businessType: parsed.business_type,
      filingStatus,
      incomeRange: parsed.income_range,
      lastSyncedAt: new Date().toISOString(),
    },
  };

  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: `${parsed.first_name} ${parsed.last_name}`,
      first_name: parsed.first_name,
      last_name: parsed.last_name,
      phone: normalizedPhoneVal,
      email: parsed.email ?? user.email,
      avatar_url: parsed.avatar_url || null,
      country: parsed.country,
      timezone: parsed.timezone,
      language: parsed.language,
      state: parsed.state || null,
      tax_residency: parsed.tax_residency,
      business_location: parsed.business_location || null,
      business_type: parsed.business_type,
      income_range: parsed.income_range,
      filing_status: filingStatus,
      profile_data: nextProfileData,
    })
    .eq('id', user.id);

  if (error) throw new Error(`Unable to save profile: ${error.message}`);

  revalidatePath('/settings/profile');
  revalidatePath('/dashboard');
  revalidatePath('/onboarding');
}

export async function updatePassword(formData: FormData) {
  const parsed = resetPasswordSchema.parse({
    password: textValue(formData.get('new_password')),
    confirm_password: textValue(formData.get('confirm_password')),
  });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required. Please sign in again.');

  const { error } = await supabase.auth.updateUser({ password: parsed.password });
  if (error) throw new Error('Unable to update your password. Please retry.');

  await supabase.auth.signOut({ scope: 'others' });
}

export async function updateUserSettings(settings: SettingsInput) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required. Please sign in again.');

  const parsed = settingsSchema.parse(settings);
  const { error } = await supabase
    .from('user_settings')
    .update({
      theme: parsed.theme,
      currency: parsed.currency,
      preferred_state: parsed.preferred_state || null,
      notifications: parsed.notifications,
    })
    .eq('user_id', user.id);

  if (error) throw new Error(`Unable to save preferences: ${error.message}`);
  revalidatePath('/settings');
}
