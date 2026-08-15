import type { User } from '@supabase/supabase-js';
import type { createClient } from '@/services/supabase/server';
import { DatabaseError } from '@/lib/errors';
import type { Database } from '@/types/database';

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
type ProfileRow = Database['public']['Tables']['profiles']['Row'];
type ProfileInsert = Database['public']['Tables']['profiles']['Insert'];
type DatabaseErrorLike = { message: string };

export type BootstrappedProfile = Pick<
  ProfileRow,
  | 'id'
  | 'email'
  | 'full_name'
  | 'avatar_url'
  | 'country'
  | 'timezone'
  | 'language'
  | 'tax_residency'
  | 'business_location'
  | 'state'
  | 'business_type'
  | 'income_range'
  | 'filing_status'
  | 'profile_data'
  | 'onboarding_status'
  | 'onboarding_completed'
  | 'onboarding_completed_at'
  | 'profile_completion'
  | 'preferences'
  | 'updated_at'
>;

const PROFILE_COLUMNS =
  'id, email, full_name, avatar_url, country, timezone, language, tax_residency, business_location, state, business_type, income_range, filing_status, profile_data, onboarding_status, onboarding_completed, onboarding_completed_at, profile_completion, preferences, updated_at';

type ProfileInsertQuery = {
  select(columns: typeof PROFILE_COLUMNS): {
    single(): Promise<{ data: BootstrappedProfile | null; error: DatabaseErrorLike | null }>;
  };
};

type ProfileWriter = {
  insert(values: ProfileInsert): ProfileInsertQuery;
};

function readUserMetadataString(user: User, key: string) {
  const value = user.user_metadata?.[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function buildDefaultProfile(user: User): ProfileInsert {
  return {
    id: user.id,
    email: user.email ?? '',
    full_name: readUserMetadataString(user, 'full_name') ?? readUserMetadataString(user, 'name'),
    avatar_url: readUserMetadataString(user, 'avatar_url') ?? readUserMetadataString(user, 'picture'),
    country: 'US',
    timezone: 'UTC',
    language: 'en',
    tax_residency: 'US',
    business_location: null,
    state: null,
    business_type: null,
    income_range: null,
    onboarding_status: 'pending',
    preferences: {},
  };
}

export async function ensureUserProfile(
  supabase: SupabaseServerClient,
  user: User
): Promise<BootstrappedProfile> {
  const { data: existingProfile, error: fetchError } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', user.id)
    .maybeSingle();

  if (fetchError) {
    throw new DatabaseError('Failed to load profile: ' + fetchError.message);
  }

  if (existingProfile) {
    return existingProfile as BootstrappedProfile;
  }

  const profileWriter = supabase.from('profiles') as unknown as ProfileWriter;
  const { data: createdProfile, error: insertError } = await profileWriter
    .insert(buildDefaultProfile(user))
    .select(PROFILE_COLUMNS)
    .single();

  if (!insertError && createdProfile) {
    return createdProfile as BootstrappedProfile;
  }

  const { data: recoveredProfile, error: recoverError } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', user.id)
    .maybeSingle();

  if (recoveredProfile && !recoverError) {
    return recoveredProfile as BootstrappedProfile;
  }

  throw new DatabaseError(
    'Failed to create profile: ' + (insertError?.message ?? recoverError?.message ?? 'No data returned')
  );
}
