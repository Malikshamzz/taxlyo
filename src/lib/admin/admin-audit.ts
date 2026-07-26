import { createAdminClient } from '@/services/supabase/admin';

export interface AuditLogOptions {
  actorId?: string;
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  // Support both naming conventions used across the codebase
  oldData?: Record<string, unknown> | null;
  before?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

export async function logAdminAction({
  actorId,
  actorUserId,
  action,
  entityType,
  entityId,
  oldData,
  before,
  newData,
  after,
}: AuditLogOptions): Promise<void> {
  try {
    const supabase = createAdminClient();
    const resolvedActor = actorUserId ?? actorId ?? null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const resolvedBefore: any = before ?? oldData ?? null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const resolvedAfter: any = after ?? newData ?? null;

    await supabase.from('audit_logs').insert({
      actor_user_id: resolvedActor,
      user_id: resolvedActor,
      action,
      entity_type: entityType,
      entity_id: entityId ?? null,
      old_data: resolvedBefore,
      new_data: resolvedAfter,
      organization_id: null,
      tax_profile_id: null,
      calculation_run_id: null,
      profile_module: null,
    });
  } catch (error) {
    console.error('[logAdminAction] Failed to write audit log:', error);
  }
}
