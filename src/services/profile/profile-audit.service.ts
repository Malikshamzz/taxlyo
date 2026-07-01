import { SupabaseClient } from '@supabase/supabase-js';
import { Database, type Json } from '@/types/database';
import { ProfileModuleName } from '@/types/profile.types';

type AuditLogRow = Database['public']['Tables']['audit_logs']['Row'];

export interface AuditLogOptions {
  userId: string;
  taxProfileId: string;
  module: ProfileModuleName;
  action: string;
  entityId: string;
  oldData: Json;
  newData: Json;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function logProfileChange(
  supabase: SupabaseClient<Database>,
  options: AuditLogOptions
): Promise<void> {
  try {
    const { error } = await supabase.from('audit_logs').insert({
      user_id: options.userId,
      actor_user_id: options.userId,
      tax_profile_id: options.taxProfileId,
      profile_module: options.module,
      action: options.action,
      entity_type: 'tax_profile_module',
      entity_id: options.entityId,
      old_data: options.oldData || {},
      new_data: options.newData || {},
      ip_address: options.ipAddress || null,
      user_agent: options.userAgent || null,
      organization_id: null,
      calculation_run_id: null,
    });

    if (error) {
      console.error('Database error logging profile change:', error.message);
    }
  } catch (err) {
    console.error('Failed to log profile change:', err);
  }
}

export async function fetchAuditLogs(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  limit = 50
): Promise<AuditLogRow[]> {
  try {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('tax_profile_id', taxProfileId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw error;
    }
    return data || [];
  } catch (err) {
    console.error('Failed to fetch audit logs:', err);
    return [];
  }
}
