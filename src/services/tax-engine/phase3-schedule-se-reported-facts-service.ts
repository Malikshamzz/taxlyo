import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { verifyPhase3PrivateDocumentBytes } from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import type { Database } from '@/types/database';

type Admin = SupabaseClient<Database>;

export interface ScheduleSESourceDocument {
  readonly id: string;
  readonly user_id: string;
  readonly file_name: string;
  readonly storage_path: string | null;
  readonly file_size: number;
  readonly checksum_sha256: string | null;
}

export async function loadScheduleSESourceDocument(
  admin: Admin,
  documentId: string,
  ownerUserId: string,
): Promise<ScheduleSESourceDocument | null> {
  const { data, error } = await admin.from('documents')
    .select('id,user_id,file_name,storage_path,file_size,checksum_sha256')
    .eq('id', documentId)
    .eq('user_id', ownerUserId)
    .maybeSingle();
  if (error) throw error;
  return data as ScheduleSESourceDocument | null;
}

export async function verifyScheduleSESourceDocumentBytes(
  admin: Admin,
  document: ScheduleSESourceDocument,
  expectedSha256: string,
): Promise<boolean> {
  if (document.checksum_sha256 !== expectedSha256) return false;
  return verifyPhase3PrivateDocumentBytes(admin, {
    storage_path: document.storage_path,
    checksum_sha256: document.checksum_sha256,
    file_size: document.file_size,
  }, expectedSha256);
}

export function scheduleSEReportedFactsComplete(facts: unknown): boolean {
  if (!facts || typeof facts !== 'object') return false;
  const value = facts as Record<string, unknown>;
  if (value.recipient !== 'primary' && value.recipient !== 'spouse') return false;
  if (value.form4361Exception === 'unresolved' || value.farmOptionalMethod === 'unresolved'
    || value.nonfarmOptionalMethod === 'unresolved') return false;
  const lines = value.reportedLineAmounts;
  if (!lines || typeof lines !== 'object' || Array.isArray(lines)) return false;
  return Object.values(lines as Record<string, unknown>).every((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const status = (entry as Record<string, unknown>).status;
    return status === 'reported' || status === 'blank' || status === 'skipped';
  });
}
