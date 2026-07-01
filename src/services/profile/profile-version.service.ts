import { SupabaseClient } from '@supabase/supabase-js';
import { Database, type Json } from '@/types/database';
import { TaxIntelligenceProfile } from '@/types/profile.types';

type ProfileVersionSummary = Pick<
  Database['public']['Tables']['profile_versions']['Row'],
  'id' | 'version_number' | 'change_summary' | 'created_by' | 'created_at'
>;

export async function createVersionSnapshot(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  userId: string,
  snapshot: TaxIntelligenceProfile,
  changeSummary: string | null = null
): Promise<number> {
  try {
    // 1. Get current max version number
    const { data: latest, error: fetchError } = await supabase
      .from('profile_versions')
      .select('version_number')
      .eq('tax_profile_id', taxProfileId)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`Failed to check latest profile version: ${fetchError.message}`);
    }

    const nextVersion = latest ? latest.version_number + 1 : 1;

    // 2. Insert new version snapshot
    const { error: insertError } = await supabase
      .from('profile_versions')
      .insert({
        tax_profile_id: taxProfileId,
        version_number: nextVersion,
        snapshot: snapshot as unknown as Json,
        change_summary: changeSummary,
        created_by: userId,
      });

    if (insertError) {
      throw new Error(`Failed to create version snapshot: ${insertError.message}`);
    }

    return nextVersion;
  } catch (err) {
    console.error('Failed to create version snapshot:', err);
    throw err;
  }
}

export async function getVersionHistory(
  supabase: SupabaseClient<Database>,
  taxProfileId: string
): Promise<ProfileVersionSummary[]> {
  try {
    const { data, error } = await supabase
      .from('profile_versions')
      .select('id, version_number, change_summary, created_by, created_at')
      .eq('tax_profile_id', taxProfileId)
      .order('version_number', { ascending: false });

    if (error) {
      throw error;
    }

    return data || [];
  } catch (err) {
    console.error('Failed to get version history:', err);
    return [];
  }
}

export async function getVersionSnapshot(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  versionNumber: number
): Promise<TaxIntelligenceProfile | null> {
  try {
    const { data, error } = await supabase
      .from('profile_versions')
      .select('snapshot')
      .eq('tax_profile_id', taxProfileId)
      .eq('version_number', versionNumber)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data ? (data.snapshot as unknown as TaxIntelligenceProfile) : null;
  } catch (err) {
    console.error(`Failed to get version snapshot ${versionNumber}:`, err);
    return null;
  }
}
export async function getVersionSnapshotById(
  supabase: SupabaseClient<Database>,
  versionId: string
): Promise<TaxIntelligenceProfile | null> {
  try {
    const { data, error } = await supabase
      .from('profile_versions')
      .select('snapshot')
      .eq('id', versionId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data ? (data.snapshot as unknown as TaxIntelligenceProfile) : null;
  } catch (err) {
    console.error(`Failed to get version snapshot by ID ${versionId}:`, err);
    return null;
  }
}
