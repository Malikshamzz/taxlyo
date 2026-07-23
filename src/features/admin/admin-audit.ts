import { createAdminClient } from '@/services/supabase/admin';
import type { Json } from '@/types/database';

export type AdminAuditInput = {
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
};

function asJson(value: Record<string, unknown> | undefined): Json {
  return value ?? {};
}

/**
 * Writes the durable audit record for a privileged operation. This intentionally
 * uses the server-only client: normal users never receive write access to the
 * shared audit ledger.
 */
export async function logAdminAction({
  actorUserId,
  action,
  entityType,
  entityId,
  before,
  after,
}: AdminAuditInput) {
  const admin = createAdminClient();
  const { error } = await admin.from('audit_logs').insert({
    user_id: actorUserId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    old_data: asJson(before),
    new_data: asJson(after),
    ip_address: null,
    user_agent: null,
  });

  if (error) {
    throw new Error(`Audit logging failed: ${error.message}`);
  }
}
