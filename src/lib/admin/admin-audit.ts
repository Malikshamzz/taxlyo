import { createAdminClient } from '@/services/supabase/admin';

export interface AuditLogOptions {
  actorId?: string;
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId?: string | null;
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
}: AuditLogOptions) {
  try {
    const supabase = createAdminClient();
    const resolvedActor = actorUserId ?? actorId ?? 'system';
    const resolvedBefore = before ?? oldData ?? null;
    const resolvedAfter = after ?? newData ?? null;

    await supabase.from('audit_logs').insert({
      actor_user_id: resolvedActor,
      user_id: resolvedActor,
      action,
      entity_type: entityType,
      entity_id: entityId || null,
      old_data: resolvedBefore,
      new_data: resolvedAfter,
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Failed to log admin action:', error);
  }
}
