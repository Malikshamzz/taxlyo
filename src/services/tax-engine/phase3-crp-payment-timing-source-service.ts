import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  farmPartnershipK1InventoryDigest,
  farmPartnershipK1InventorySchema,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';
import {
  scheduleFReportedFactsDigest,
  scheduleFReportedFactsSchema,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';
import { loadPersistedPhase3FarmK1InventorySummary } from '@/services/tax-engine/persisted-phase3-farm-k1-inventory-service';
import {
  loadCurrentScheduleFFarmInventory,
  verifyPhase3PrivateDocumentBytes,
} from '@/services/tax-engine/phase3-schedule-f-reported-facts-service';
import { readPersistedRows, readPersistedRowsForValueChunks } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';
import type { CrpPaymentTimingSourceAmounts } from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';

type Row = Record<string, unknown>;
type Admin = SupabaseClient<Database>;
type Year = 2024 | 2025 | 2026;

export interface CrpPaymentTimingFarmActivitySource {
  readonly sourceRecordId: string;
  readonly label: string;
  readonly recipient: 'primary' | 'spouse' | 'unresolved';
  readonly amountDollars: number;
}

export interface CrpPaymentTimingFarmPartnershipSource {
  readonly sourceRecordId: string;
  readonly label: string;
  readonly recipient: 'primary' | 'spouse' | 'unresolved';
  readonly codeAQStatus: string;
  readonly amountDollars: number;
}

export interface CurrentCrpPaymentTimingSourceOptions extends CrpPaymentTimingSourceAmounts {
  readonly farmActivityInventoryCurrent: boolean;
  readonly farmPartnershipInventoryCurrent: boolean;
  readonly farmActivities: readonly CrpPaymentTimingFarmActivitySource[];
  readonly farmPartnerships: readonly CrpPaymentTimingFarmPartnershipSource[];
}

export function createUnavailableCrpPaymentTimingSourceOptions(): CurrentCrpPaymentTimingSourceOptions {
  return {
    farmActivities: [],
    farmActivityInventoryCurrent: false,
    farmActivitySourceAmountsCurrent: false,
    farmActivityAmounts: [],
    farmPartnerships: [],
    farmPartnershipInventoryCurrent: false,
    farmPartnershipSourceAmountsCurrent: false,
    farmPartnershipAmounts: [],
  };
}

const SCHEDULE_F_STATEMENT_FIELDS = 'id,statement_sequence,farm_activity_id,tax_profile_id,tax_year,created_by,source_document_id,source_document_sha256,source_page_start,source_page_end,inventory_attestation_id,inventory_sha256,reported_facts,reported_facts_sha256';

function latestBySequence(rows: readonly Row[]): Row | null {
  return rows.reduce<Row | null>((latest, row) => !latest || Number(row.statement_sequence) > Number(latest.statement_sequence) ? row : latest, null);
}

function codeAQ(entry: unknown): { status: 'reported' | 'blank' | 'unresolved'; amountDollars: number | null } {
  if (!entry || typeof entry !== 'object') return { status: 'unresolved', amountDollars: null };
  const raw = (entry as Record<string, unknown>).box20CodeAQ;
  if (!raw || typeof raw !== 'object') return { status: 'unresolved', amountDollars: null };
  const value = raw as Record<string, unknown>;
  if (value.status === 'reported' && typeof value.amountDollars === 'number' && Number.isSafeInteger(value.amountDollars) && value.amountDollars >= 0) {
    return { status: 'reported', amountDollars: value.amountDollars };
  }
  if (value.status === 'blank') return { status: 'blank', amountDollars: null };
  return { status: 'unresolved', amountDollars: null };
}

function line4b(amounts: unknown): { status: 'reported' | 'blank' | 'unresolved'; amountDollars: number | null } {
  if (!amounts || typeof amounts !== 'object') return { status: 'unresolved', amountDollars: null };
  const raw = (amounts as Record<string, unknown>)['4b'];
  if (!raw || typeof raw !== 'object') return { status: 'unresolved', amountDollars: null };
  const value = raw as Record<string, unknown>;
  if (value.status === 'reported' && typeof value.amountDollars === 'number' && Number.isSafeInteger(value.amountDollars) && value.amountDollars >= 0) {
    return { status: 'reported', amountDollars: value.amountDollars };
  }
  if (value.status === 'blank') return { status: 'blank', amountDollars: null };
  return { status: 'unresolved', amountDollars: null };
}

/** Loads only current, source-bound Schedule F and farm K-1 amounts. */
export async function loadCurrentCrpPaymentTimingSourceOptions(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly admin: Admin;
  readonly taxProfileId: string;
  readonly ownerUserId: string;
  readonly taxYear: Year;
}): Promise<CurrentCrpPaymentTimingSourceOptions> {
  const { supabase, admin, taxProfileId, ownerUserId, taxYear } = input;
  const [farmInventory, k1Rows] = await Promise.all([
    loadCurrentScheduleFFarmInventory(supabase, taxProfileId, taxYear),
    readPersistedRows(supabase, 'tax_phase3_farm_k1_inventory_statements', 'id,statement_sequence,tax_profile_id,tax_year,inventory_facts,inventory_facts_sha256', [
      { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
      { column: 'tax_year', operator: 'eq', value: taxYear },
    ], { orderColumn: 'statement_sequence' }),
  ]);
  const k1Latest = latestBySequence(k1Rows);
  const k1 = k1Latest ? farmPartnershipK1InventorySchema.safeParse(k1Latest.inventory_facts) : null;
  const k1DigestCurrent = Boolean(k1?.success && k1Latest
    && k1Latest.tax_profile_id === taxProfileId && k1Latest.tax_year === taxYear
    && farmPartnershipK1InventoryDigest({ taxProfileId, facts: k1.data }) === k1Latest.inventory_facts_sha256);
  const k1Summary = await loadPersistedPhase3FarmK1InventorySummary({ supabase, admin, taxProfileId, ownerUserId, taxYear });
  const k1Current = k1DigestCurrent && k1Summary.currentReviewMatch;
  const scheduleFStatements = await readPersistedRows(supabase, 'tax_phase3_schedule_f_reported_facts', SCHEDULE_F_STATEMENT_FIELDS, [
    { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
    { column: 'tax_year', operator: 'eq', value: taxYear },
  ], { orderColumn: 'statement_sequence' });
  const latestScheduleFByActivity = new Map<string, Row>();
  for (const row of scheduleFStatements) {
    const activityId = String(row.farm_activity_id ?? '');
    const prior = latestScheduleFByActivity.get(activityId);
    if (!prior || Number(row.statement_sequence) > Number(prior.statement_sequence)) latestScheduleFByActivity.set(activityId, row);
  }
  const latestStatements = [...latestScheduleFByActivity.values()];
  const statementIds = latestStatements.map((row) => String(row.id));
  const documentIds = [...new Set(latestStatements.map((row) => String(row.source_document_id)))];
  const [reviews, documents] = await Promise.all([
    statementIds.length ? readPersistedRowsForValueChunks(admin, 'tax_phase3_schedule_f_independent_reviews',
      'id,review_sequence,schedule_f_statement_id,reported_facts_sha256,observed_facts_sha256,source_document_sha256,inventory_attestation_id,inventory_sha256,review_outcome,reviewer_role,reviewed_by', [
        { column: 'tax_profile_id', operator: 'eq', value: taxProfileId },
        { column: 'tax_year', operator: 'eq', value: taxYear },
      ], 'schedule_f_statement_id', statementIds) : Promise.resolve([]),
    documentIds.length ? readPersistedRowsForValueChunks(admin, 'documents', 'id,user_id,storage_path,file_size,checksum_sha256', [
      { column: 'user_id', operator: 'eq', value: ownerUserId },
    ], 'id', documentIds) : Promise.resolve([]),
  ]);
  const documentsById = new Map(documents.map((row) => [String(row.id), row]));
  const reviewsByStatement = new Map<string, Row>();
  for (const review of reviews) {
    const statementId = String(review.schedule_f_statement_id ?? '');
    const current = reviewsByStatement.get(statementId);
    if (!current || Number(review.review_sequence) > Number(current.review_sequence)) reviewsByStatement.set(statementId, review);
  }
  const scheduleFAmounts: CrpPaymentTimingSourceAmounts['farmActivityAmounts'][number][] = [];
  const farmActivities: CrpPaymentTimingFarmActivitySource[] = [];
  let scheduleFSourceAmountsCurrent = farmInventory.crosswalkCurrent;
  if (farmInventory.crosswalkCurrent) {
    for (const activity of farmInventory.farmActivities) {
      const statement = latestScheduleFByActivity.get(activity.activityId);
      if (!statement || statement.tax_profile_id !== taxProfileId || statement.tax_year !== taxYear || statement.created_by !== ownerUserId
        || statement.inventory_attestation_id !== farmInventory.id || statement.inventory_sha256 !== farmInventory.sha256) {
        scheduleFSourceAmountsCurrent = false;
        continue;
      }
      const parsed = scheduleFReportedFactsSchema.safeParse(statement.reported_facts);
      if (!parsed.success || parsed.data.taxYear !== taxYear || parsed.data.farmActivityId !== activity.activityId
        || parsed.data.farmActivityName !== activity.activityName || parsed.data.recipient !== activity.recipient
        || scheduleFReportedFactsDigest({
          taxProfileId,
          sourceDocumentSha256: String(statement.source_document_sha256),
          sourcePageStart: Number(statement.source_page_start),
          sourcePageEnd: Number(statement.source_page_end),
          facts: parsed.data,
        }) !== statement.reported_facts_sha256) {
        scheduleFSourceAmountsCurrent = false;
        continue;
      }
      const document = documentsById.get(String(statement.source_document_id));
      if (!document || document.user_id !== ownerUserId || document.checksum_sha256 !== statement.source_document_sha256
        || !await verifyPhase3PrivateDocumentBytes(admin, {
          storage_path: typeof document.storage_path === 'string' ? document.storage_path : null,
          checksum_sha256: typeof document.checksum_sha256 === 'string' ? document.checksum_sha256 : null,
          file_size: typeof document.file_size === 'number' ? document.file_size : -1,
        }, String(statement.source_document_sha256))) {
        scheduleFSourceAmountsCurrent = false;
        continue;
      }
      const review = reviewsByStatement.get(String(statement.id));
      if (!review || review.reported_facts_sha256 !== statement.reported_facts_sha256
        || review.observed_facts_sha256 !== statement.reported_facts_sha256
        || review.source_document_sha256 !== statement.source_document_sha256
        || review.inventory_attestation_id !== statement.inventory_attestation_id
        || review.inventory_sha256 !== statement.inventory_sha256
        || review.reviewer_role !== 'tax-reviewer' || review.reviewed_by === ownerUserId
        || review.review_outcome !== 'reviewer_matches_source') {
        scheduleFSourceAmountsCurrent = false;
        continue;
      }
      const amount = line4b(parsed.data.reportedLineAmounts);
      scheduleFAmounts.push({ sourceRecordId: activity.activityId, amountStatus: amount.status, amountDollars: amount.amountDollars });
      if (amount.status === 'unresolved') scheduleFSourceAmountsCurrent = false;
      if (amount.status === 'reported' && amount.amountDollars !== null && amount.amountDollars > 0) {
        farmActivities.push({ sourceRecordId: activity.activityId, label: activity.activityName, recipient: activity.recipient, amountDollars: amount.amountDollars });
      }
    }
  }

  const k1Amounts: CrpPaymentTimingSourceAmounts['farmPartnershipAmounts'][number][] = [];
  const farmPartnerships: CrpPaymentTimingFarmPartnershipSource[] = [];
  let k1SourceAmountsCurrent = Boolean(k1Current && k1?.success);
  if (k1Current && k1?.success) {
    for (const entry of k1.data.entries) {
      const amount = codeAQ(entry);
      k1Amounts.push({ sourceRecordId: entry.entryId, amountStatus: amount.status, amountDollars: amount.amountDollars });
      if (amount.status === 'unresolved') k1SourceAmountsCurrent = false;
      if (amount.status === 'reported' && amount.amountDollars !== null && amount.amountDollars > 0) {
        farmPartnerships.push({ sourceRecordId: entry.entryId, label: entry.partnershipName, recipient: entry.recipient, codeAQStatus: amount.status, amountDollars: amount.amountDollars });
      }
    }
  }

  return {
    farmActivityInventoryCurrent: farmInventory.crosswalkCurrent,
    farmActivitySourceAmountsCurrent: scheduleFSourceAmountsCurrent,
    farmActivities,
    farmActivityAmounts: scheduleFAmounts,
    farmPartnershipInventoryCurrent: Boolean(k1Current),
    farmPartnershipSourceAmountsCurrent: k1SourceAmountsCurrent,
    farmPartnerships,
    farmPartnershipAmounts: k1Amounts,
  };
}
