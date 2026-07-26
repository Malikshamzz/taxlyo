import { createHash } from 'node:crypto';
import { createAdminClient } from '@/services/supabase/admin';
import type { Json } from '@/types/database';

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

function toAuditJson(value: Record<string, unknown> | null | undefined): Json {
  try {
    return JSON.parse(JSON.stringify(value ?? {})) as Json;
  } catch {
    throw new Error('Administrative audit details must be JSON serializable.');
  }
}

function toAuditEntityId(value: string | null | undefined) {
  if (value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    return value;
  }

  // The deployed audit ledger uses UUID entity identifiers. Controls such as
  // a route or job name do not have a database UUID, so derive a stable UUID
  // rather than dropping the event or inventing a random, untraceable value.
  const digest = createHash('sha256').update(value ?? 'admin-control').digest('hex');
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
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
  const supabase = createAdminClient();
  const resolvedActor = actorUserId ?? actorId;
  if (!resolvedActor) throw new Error('An authenticated administrator is required for audit logging.');

  const { error } = await supabase.from('audit_logs').insert({
    user_id: resolvedActor,
    action,
    entity_type: entityType,
    entity_id: toAuditEntityId(entityId),
    old_data: toAuditJson(before ?? oldData),
    new_data: toAuditJson(after ?? newData),
    ip_address: null,
    user_agent: null,
    organization_id: null,
    tax_profile_id: null,
    actor_user_id: resolvedActor,
    calculation_run_id: null,
    profile_module: null,
  });

  if (error) throw new Error(`Failed to write the administrative audit event: ${error.message}`);
}
