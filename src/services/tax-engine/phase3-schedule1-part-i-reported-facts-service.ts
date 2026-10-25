import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { schedule1PartIReportedFactsSchema } from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';
import { verifyPhase3PrivateDocumentBytes } from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import type { Database } from '@/types/database';

type Admin = SupabaseClient<Database>;

export interface Schedule1PartISourceDocument {
  readonly id: string;
  readonly user_id: string;
  readonly file_name: string;
  readonly storage_path: string | null;
  readonly file_size: number;
  readonly checksum_sha256: string | null;
}

export async function loadSchedule1PartISourceDocument(
  admin: Admin,
  documentId: string,
  ownerUserId: string,
): Promise<Schedule1PartISourceDocument | null> {
  const { data, error } = await admin.from('documents')
    .select('id,user_id,file_name,storage_path,file_size,checksum_sha256')
    .eq('id', documentId)
    .eq('user_id', ownerUserId)
    .maybeSingle();
  if (error) throw error;
  return data as Schedule1PartISourceDocument | null;
}

export async function verifySchedule1PartISourceDocumentBytes(
  admin: Admin,
  document: Schedule1PartISourceDocument,
  expectedSha256: string,
): Promise<boolean> {
  if (document.checksum_sha256 !== expectedSha256) return false;
  return verifyPhase3PrivateDocumentBytes(admin, {
    storage_path: document.storage_path,
    checksum_sha256: document.checksum_sha256,
    file_size: document.file_size,
  }, expectedSha256);
}

export function schedule1PartIReportedFactsComplete(facts: unknown): boolean {
  const parsed = schedule1PartIReportedFactsSchema.safeParse(facts);
  return parsed.success
    && (parsed.data.recipient === 'primary' || parsed.data.recipient === 'spouse')
    && Object.values(parsed.data.reportedLineAmounts).every((line) => line.status !== 'unresolved')
    && Object.values(parsed.data.reportedLineAdjustments).every((line) => line.status !== 'unresolved')
    && parsed.data.form1099KErrorOrPersonalLossAmount.status !== 'unresolved'
    && parsed.data.line2bAgreementDate.status !== 'unresolved'
    && (parsed.data.line4FormIndicators.formLayout === 'no_form_check_boxes_2024'
      || (parsed.data.line4FormIndicators.form4797.status !== 'unresolved'
        && parsed.data.line4FormIndicators.form4684.status !== 'unresolved'))
    && (parsed.data.line7UnemploymentRepaymentIndicator.formLayout === 'no_repaid_overpayment_checkbox_2024'
      || parsed.data.line7UnemploymentRepaymentIndicator.repaidOverpayment.status !== 'unresolved')
    && parsed.data.line8zDescriptions.status !== 'unresolved'
    && (!('storageOnly' in parsed.data.line14MovingExpenseIndicator)
      || parsed.data.line14MovingExpenseIndicator.storageOnly.status !== 'unresolved')
    && parsed.data.line19bRecipientSsnStatus.status !== 'unresolved'
    && parsed.data.line19cAgreementDate.status !== 'unresolved'
    && (parsed.data.line20MfsLivedApartIndicator.formLayout === 'no_mfs_lived_apart_checkbox_2024'
      || parsed.data.line20MfsLivedApartIndicator.livedApartAllYear.status !== 'unresolved')
    && parsed.data.line24zDescriptions.status !== 'unresolved';
}
