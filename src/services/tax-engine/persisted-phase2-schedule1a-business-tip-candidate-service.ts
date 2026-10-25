import 'server-only';

import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolve1099Forms } from '@/engines/tax/accuracy/1099-correction-integrity';
import {
  assessPhase2BusinessTipEligibility,
  phase2BusinessTipEligibilityFactDigest,
  type Phase2BusinessTipEligibilityCriteria,
  type Phase2BusinessTipSourceFact,
} from '@/engines/tax/accuracy/phase2-business-tip-eligibility-contract';
import type { Phase2Schedule1ACombinedTipCandidateInput } from '@/engines/tax/accuracy/phase2-schedule1a-combined-tip-candidate';
import {
  normalizePhase2Schedule1ABusinessTipInventory,
  phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources,
  phase2Schedule1ABusinessTipInventoryDigest,
  phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources,
  type Phase2Schedule1ABusinessTipInventoryPayloadV3,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-inventory-contract';
import {
  PHASE2_SCHEDULE1A_1099_GROSS_FIELDS,
  type Phase2Schedule1ABusinessTipReviewSummary,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-review-contract';
import { calculatePhase2Schedule1ABusinessTipWorksheet } from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-worksheet';
import { loadCurrentPhase2BusinessTipInventorySources } from '@/services/tax-engine/phase2-business-tip-inventory-source-service';
import { loadPersistedPhase2Schedule1ABusinessTipReviewSummary } from '@/services/tax-engine/persisted-phase2-schedule1a-business-tip-review-service';
import {
  loadPersistedReturnSourceArtifacts,
  type PersistedReturnSourceArtifactSnapshot,
} from '@/services/tax-engine/persisted-return-source-artifact-service';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

type Client = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type CandidateEvidence = Omit<Phase2Schedule1ACombinedTipCandidateInput, 'taxYear' | 'filingStatus' | 'employeeQualifiedTipsCents'>;
type InventoryV3 = Phase2Schedule1ABusinessTipInventoryPayloadV3;

const criteriaSchema = z.object({
  occupationOnIrsList: z.boolean().nullable(),
  cashOrCashEquivalent: z.boolean().nullable(),
  receivedFromCustomer: z.boolean().nullable(),
  voluntaryWithoutNonpaymentConsequence: z.boolean().nullable(),
  notSubjectToNegotiation: z.boolean().nullable(),
  customerOrPayorDeterminedAmount: z.boolean().nullable(),
  serviceChargeRuleSatisfied: z.boolean().nullable(),
  reportedOnPermittedStatement: z.boolean().nullable(),
  sourceRecordsSupportTipAmount: z.boolean().nullable(),
  notFromProhibitedService: z.boolean().nullable(),
  specifiedServiceTradeOrBusinessRuleSatisfied: z.boolean().nullable(),
  allocableDeductionsSupported: z.boolean().nullable(),
}).strict();

export interface PersistedPhase2BusinessTipCandidateReview {
  readonly taxYear: number;
  readonly status: 'not_applicable' | 'draft_only' | 'all_zero' | 'candidate_ready' | 'needs_review' | 'unavailable';
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly currentPositiveBusinessCount: number | null;
  readonly currentAdjudicatedBusinessCount: number;
  readonly blockers: readonly string[];
  /** Internal engine input. Do not serialize this object directly. */
  readonly candidateEvidence: CandidateEvidence | null;
}

interface CurrentBusinessTipFacts {
  readonly reportedTipTotalCents: number;
  readonly activeForms: readonly Row[];
  readonly digest: string | null;
  readonly netIncomeLimitCents: number | null;
}

function safeCents(value: unknown, signed = false): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^-?\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && (signed || parsed >= 0) ? parsed : null;
}

function sequence(value: unknown): bigint | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    try {
      const parsed = BigInt(value);
      return parsed > 0n ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function latestRow(rows: readonly Row[], sequenceField: string, identity?: { readonly field: string; readonly value: string }): Row | null {
  let latest: Row | null = null;
  let latestSequence: bigint | null = null;
  for (const row of rows) {
    if (identity && row[identity.field] !== identity.value) continue;
    const candidateSequence = sequence(row[sequenceField]);
    if (candidateSequence !== null && (latestSequence === null || candidateSequence > latestSequence)) {
      latest = row;
      latestSequence = candidateSequence;
    }
  }
  return latest;
}

function supersededIds(events: readonly Row[], table: string): Set<string> {
  return new Set(events.flatMap((event) =>
    event.supersedes_source_record_table === table && typeof event.supersedes_source_record_id === 'string'
      ? [event.supersedes_source_record_id]
      : [],
  ));
}

export function assessPhase2BusinessTipInventoryTipCoverage(input: {
  readonly inventory: InventoryV3;
  readonly currentScheduleCBusinessIds: readonly string[];
  readonly reportedTipTotalsByBusiness: ReadonlyMap<string, number>;
}): { readonly complete: boolean; readonly blockers: readonly string[] } {
  const blockers: string[] = [];
  const scheduleCActivities = input.inventory.activities.filter((activity) => activity.kind === 'schedule_c');
  const currentBusinessIds = new Set(input.currentScheduleCBusinessIds);
  if (currentBusinessIds.size !== input.currentScheduleCBusinessIds.length
    || scheduleCActivities.length !== currentBusinessIds.size) {
    blockers.push('The Schedule C activities do not cover every current Schedule C business exactly once.');
  }
  for (const businessId of currentBusinessIds) {
    const activity = scheduleCActivities.find((candidate) => candidate.businessRecordId === businessId);
    const currentTips = input.reportedTipTotalsByBusiness.get(businessId);
    if (!activity || activity.recipient === 'unresolved' || activity.reportedTipIncomeCents === null
      || currentTips === undefined || activity.reportedTipIncomeCents !== currentTips) {
      blockers.push(`Schedule C business ${businessId} does not have an explicit current inventory amount matching its active Forms 1099.`);
    }
  }
  if (scheduleCActivities.some((activity) => !activity.businessRecordId || !currentBusinessIds.has(activity.businessRecordId))) {
    blockers.push('The activity inventory contains a Schedule C business outside the current persisted Schedule C set.');
  }
  for (const activity of input.inventory.activities) {
    if (activity.kind !== 'schedule_c'
      && (activity.recipient === 'unresolved' || activity.reportedTipIncomeCents !== 0)) {
      blockers.push('A non-Schedule-C activity has unresolved tip income, positive tips, or no resolved taxpayer recipient.');
      break;
    }
  }
  return { complete: blockers.length === 0, blockers: [...new Set(blockers)] };
}

function currentBusinessTipFacts(input: {
  readonly business: Row;
  readonly forms: readonly Row[];
  readonly profileId: string;
  readonly taxYear: 2025;
  readonly inventorySha256: string;
}): CurrentBusinessTipFacts | null {
  const business = input.business;
  if (typeof business.id !== 'string' || business.tax_profile_id !== input.profileId
    || Number(business.tax_year) !== input.taxYear
    || (business.recipient !== 'primary' && business.recipient !== 'spouse')
    || typeof business.business_name !== 'string' || !business.business_name.trim()
    || (business.phase2_schedule1a_other_allocable_deductions_cents !== null
      && business.phase2_schedule1a_other_allocable_deductions_cents !== undefined)) return null;

  const scopedForms = input.forms.filter((form) => form.business_id === business.id
    && form.tax_profile_id === input.profileId && Number(form.tax_year) === input.taxYear)
    .slice()
    .sort((left, right) => String(left.id ?? '').localeCompare(String(right.id ?? '')));
  if (scopedForms.length === 0) return null;
  const byType = new Map<string, Row[]>();
  for (const form of scopedForms) {
    const type = typeof form.form_type === 'string' ? form.form_type : '';
    const group = byType.get(type) ?? [];
    group.push(form);
    byType.set(type, group);
  }
  const activeForms: Row[] = [];
  for (const [formType, relatedForms] of byType) {
    const formLabel = formType === '1099_nec' ? 'Form 1099-NEC'
      : formType === '1099_misc' ? 'Form 1099-MISC'
        : formType === '1099_k' ? 'Form 1099-K' : null;
    if (!formLabel) return null;
    const correctionBlockers: string[] = [];
    const correctionWarnings: string[] = [];
    activeForms.push(...resolve1099Forms(relatedForms.map((form) => ({
      ...form,
      id: String(form.id ?? ''),
      recipient: form.recipient as 'primary' | 'spouse',
      reportingStatus: form.reporting_status as 'original' | 'corrected_replacement' | 'duplicate_disputed',
      correctsFormId: typeof form.corrects_form_id === 'string' ? form.corrects_form_id : undefined,
    })), formLabel, correctionBlockers, correctionWarnings));
    if (correctionBlockers.length > 0 || correctionWarnings.length > 0
      || relatedForms.some((form) => form.reporting_status === 'corrected_replacement')) return null;
  }
  if (activeForms.length === 0) return null;

  let reportedTipTotalCents = 0;
  const sourceFacts: Phase2BusinessTipSourceFact[] = [];
  for (const form of activeForms) {
    if (form.tax_profile_id !== input.profileId || form.business_id !== business.id
      || Number(form.tax_year) !== input.taxYear || form.recipient !== business.recipient) return null;
    const formType = form.form_type as keyof typeof PHASE2_SCHEDULE1A_1099_GROSS_FIELDS;
    const grossField = PHASE2_SCHEDULE1A_1099_GROSS_FIELDS[formType];
    const grossAmountCents = grossField ? safeCents(form[grossField]) : null;
    const reportedTipAmountCents = safeCents(form.phase2_schedule1a_qualified_tips_cents);
    if (!grossField || grossAmountCents === null || reportedTipAmountCents === null
      || reportedTipAmountCents > grossAmountCents
      || typeof form.id !== 'string' || typeof form.payer_name !== 'string' || !form.payer_name.trim()
      || (form.reporting_status !== 'original' && form.reporting_status !== 'corrected_replacement'
        && form.reporting_status !== 'duplicate_disputed')) return null;
    reportedTipTotalCents += reportedTipAmountCents;
    if (!Number.isSafeInteger(reportedTipTotalCents)) return null;
    sourceFacts.push({
      formId: form.id,
      formType,
      payerName: form.payer_name,
      reportingStatus: form.reporting_status,
      correctsFormId: typeof form.corrects_form_id === 'string' ? form.corrects_form_id : null,
      grossAmountCents,
      reportedTipAmountCents,
    });
  }

  if (reportedTipTotalCents === 0) {
    return { reportedTipTotalCents, activeForms, digest: null, netIncomeLimitCents: null };
  }

  const line31 = safeCents(business.phase2_schedule1a_schedule_c_line31_net_profit_cents, true);
  const deductibleSelfEmploymentTax = safeCents(business.phase2_schedule1a_deductible_self_employment_tax_cents);
  const retirementPlanDeduction = safeCents(business.phase2_schedule1a_self_employed_retirement_plan_deduction_cents);
  const healthInsuranceDeduction = safeCents(business.phase2_schedule1a_se_health_insurance_deduction_cents);
  const otherAllocableDeductions = safeCents(business.phase2_schedule1a_other_allocable_excluding_named_cents);
  if (line31 === null || deductibleSelfEmploymentTax === null || retirementPlanDeduction === null
    || healthInsuranceDeduction === null || otherAllocableDeductions === null) return null;
  const digest = phase2BusinessTipEligibilityFactDigest({
    taxProfileId: input.profileId,
    taxYear: input.taxYear,
    businessId: business.id as string,
    recipient: business.recipient,
    businessName: business.business_name,
    scheduleCLine31NetProfitCents: line31,
    deductibleSelfEmploymentTaxCents: deductibleSelfEmploymentTax,
    selfEmployedRetirementPlanDeductionCents: retirementPlanDeduction,
    selfEmployedHealthInsuranceDeductionCents: healthInsuranceDeduction,
    otherAllocableDeductionsCents: otherAllocableDeductions,
    active1099Facts: sourceFacts,
    inventorySha256: input.inventorySha256,
  });
  const worksheet = calculatePhase2Schedule1ABusinessTipWorksheet({
    taxYear: input.taxYear,
    businesses: [{
      businessId: business.id as string,
      recipient: business.recipient,
      businessSchedule: 'schedule_c',
      scheduleCLine31NetProfitCents: line31,
      allocableDeductions: {
        deductibleSelfEmploymentTaxCents: deductibleSelfEmploymentTax,
        selfEmployedRetirementPlanCents: retirementPlanDeduction,
        selfEmployedHealthInsuranceCents: healthInsuranceDeduction,
        otherAllocableExcludingNamedCents: otherAllocableDeductions,
      },
      forms1099: sourceFacts.map((fact) => ({
        formId: fact.formId,
        formType: fact.formType,
        reportedGrossCents: fact.grossAmountCents,
        reportedQualifiedTipsCents: fact.reportedTipAmountCents,
      })),
    }],
  });
  const worksheetBusiness = worksheet.businesses.length === 1 ? worksheet.businesses[0] : null;
  if (!digest || worksheet.status !== 'calculated' || !worksheetBusiness
    || !Number.isSafeInteger(worksheetBusiness.netIncomeLimitCents) || worksheetBusiness.netIncomeLimitCents < 0) return null;
  return {
    reportedTipTotalCents,
    activeForms,
    digest,
    netIncomeLimitCents: worksheetBusiness.netIncomeLimitCents,
  };
}

async function verifyDocumentBytes(client: Client, documentId: string, ownerUserId: string, expectedSha256: string): Promise<boolean> {
  const { data: document, error } = await client.from('documents')
    .select('id,user_id,storage_path,file_size,checksum_sha256').eq('id', documentId).maybeSingle();
  if (error) throw error;
  const row = document as unknown as Row | null;
  if (!row || row.user_id !== ownerUserId || row.checksum_sha256 !== expectedSha256
    || typeof row.storage_path !== 'string' || !row.storage_path
    || typeof row.file_size !== 'number' || row.file_size < 0 || row.file_size > 50 * 1024 * 1024) return false;
  const downloaded = await client.storage.from('documents').download(row.storage_path);
  if (downloaded.error || !downloaded.data) return false;
  const bytes = Buffer.from(await downloaded.data.arrayBuffer());
  return bytes.byteLength === row.file_size && createHash('sha256').update(bytes).digest('hex') === expectedSha256;
}

async function verifyRequiredBusinessSourceBytes(input: {
  readonly client: Client;
  readonly artifacts: PersistedReturnSourceArtifactSnapshot;
  readonly profileId: string;
  readonly ownerUserId: string;
  readonly businessId: string;
  readonly activeForms: readonly Row[];
  readonly verifiedDocumentIds: Set<string>;
}): Promise<boolean> {
  const required = [
    { table: 'tax_businesses', id: input.businessId, kind: 'schedule_c' },
    { table: 'tax_businesses', id: input.businessId, kind: 'schedule1a_business_tips' },
    ...input.activeForms.flatMap((form) => typeof form.id === 'string'
      ? [
        { table: 'tax_1099_forms', id: form.id, kind: '1099' },
        { table: 'tax_1099_forms', id: form.id, kind: 'schedule1a_business_tips' },
      ]
      : []),
  ];
  for (const source of required) {
    const matches = input.artifacts.records.filter((artifact) => artifact.tax_profile_id === input.profileId
      && Number(artifact.tax_year) === 2025 && artifact.source_record_table === source.table
      && artifact.source_record_id === source.id && artifact.source_kind === source.kind
      && artifact.evidence_status === 'uploaded_needs_review' && artifact.created_by === input.ownerUserId
      && typeof artifact.sha256_at_link === 'string' && /^[0-9a-f]{64}$/.test(artifact.sha256_at_link)
      && artifact.sha256_at_link === artifact.document_checksum_sha256
      && artifact.document_owner_user_id === input.ownerUserId && typeof artifact.document_id === 'string');
    if (matches.length !== 1) return false;
    const artifact = matches[0]!;
    const documentId = artifact.document_id as string;
    if (input.verifiedDocumentIds.has(documentId)) continue;
    if (!await verifyDocumentBytes(input.client, documentId, input.ownerUserId, artifact.sha256_at_link as string)) return false;
    input.verifiedDocumentIds.add(documentId);
  }
  return true;
}

function emptyResult(
  taxYear: number,
  status: PersistedPhase2BusinessTipCandidateReview['status'],
  blockers: readonly string[] = [],
  positiveCount: number | null = null,
): PersistedPhase2BusinessTipCandidateReview {
  return {
    taxYear,
    status,
    calculationPermitted: false,
    verifiedFactCount: 0,
    currentPositiveBusinessCount: positiveCount,
    currentAdjudicatedBusinessCount: 0,
    blockers: [...new Set(blockers)],
    candidateEvidence: null,
  };
}

/**
 * Builds the 2025 business-tip candidate input only after rechecking the complete
 * owner inventory, current source comparison set, private document bytes, and
 * latest independent per-business eligibility decisions. It never authorizes tax.
 */
export async function loadPersistedPhase2Schedule1ABusinessTipCandidateReview(input: {
  readonly supabase: Client;
  readonly taxProfileId: string;
  readonly ownerUserId: string;
  readonly taxYear: number;
  readonly sourceArtifacts?: PersistedReturnSourceArtifactSnapshot;
  readonly businessTipSourceReview?: Phase2Schedule1ABusinessTipReviewSummary;
}): Promise<PersistedPhase2BusinessTipCandidateReview> {
  if (input.taxYear === 2024) return emptyResult(2024, 'not_applicable', [
    'Schedule 1-A qualified-tip deductions do not apply to tax year 2024.',
  ]);
  if (input.taxYear === 2026) return emptyResult(2026, 'draft_only', [
    'The 2026 Schedule 1-A package is draft-only; 2025 business-tip evidence is not promoted to a 2026 result.',
  ]);
  if (input.taxYear !== 2025) return emptyResult(input.taxYear, 'needs_review', [
    'The persisted business-tip candidate review supports only the 2025 Schedule 1-A package.',
  ]);

  const blockers: string[] = [];
  try {
    const sourceArtifacts = input.sourceArtifacts ?? await loadPersistedReturnSourceArtifacts(
      input.supabase, input.taxProfileId, 2025, input.ownerUserId,
    );
    const sourceReview = input.businessTipSourceReview ?? await loadPersistedPhase2Schedule1ABusinessTipReviewSummary({
      supabase: input.supabase,
      taxProfileId: input.taxProfileId,
      taxYear: 2025,
      ownerUserId: input.ownerUserId,
      sourceArtifacts,
    });
    if (sourceArtifacts.loadStatus !== 'loaded') blockers.push(...sourceArtifacts.blockers);
    if (sourceReview.loadStatus !== 'loaded' || !sourceReview.completeCurrentMatchSet || sourceReview.blockers.length > 0) {
      blockers.push('The complete current independent business-tip source comparison set is unavailable or stale.');
      blockers.push(...sourceReview.blockers);
    }

    const [inventoryRows, inventoryReviews, businessRows, formRows, intakeEvents, adjudications] = await Promise.all([
      readPersistedRows(input.supabase, 'tax_phase2_schedule1a_business_tip_inventory_attestations',
        'id,inventory_sequence,tax_profile_id,tax_year,activity_inventory,inventory_sha256,source_document_id,source_document_sha256,attests_complete_inventory,created_by',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }, { column: 'tax_year', operator: 'eq', value: 2025 }],
        { orderColumn: 'inventory_sequence' }),
      readPersistedRows(input.supabase, 'tax_phase2_schedule1a_business_tip_inventory_reviews',
        'id,review_sequence,inventory_attestation_id,tax_profile_id,tax_year,inventory_sha256,observed_inventory_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }, { column: 'tax_year', operator: 'eq', value: 2025 }],
        { orderColumn: 'review_sequence' }),
      readPersistedRows(input.supabase, 'tax_businesses',
        'id,tax_profile_id,tax_year,business_name,recipient,updated_at,phase2_schedule1a_schedule_c_line31_net_profit_cents,phase2_schedule1a_deductible_self_employment_tax_cents,phase2_schedule1a_self_employed_retirement_plan_deduction_cents,phase2_schedule1a_se_health_insurance_deduction_cents,phase2_schedule1a_other_allocable_excluding_named_cents,phase2_schedule1a_other_allocable_deductions_cents',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }, { column: 'tax_year', operator: 'eq', value: 2025 }]),
      readPersistedRows(input.supabase, 'tax_1099_forms',
        'id,tax_profile_id,tax_year,business_id,form_type,payer_name,recipient,reporting_status,corrects_form_id,nec_box1_nonemployee_compensation_cents,misc_box3_other_income_cents,k_box1a_gross_amount_cents,phase2_schedule1a_qualified_tips_cents',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }]),
      readPersistedRows(input.supabase, 'tax_phase3_fact_intake_events',
        'id,supersedes_source_record_table,supersedes_source_record_id',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }, { column: 'tax_year', operator: 'eq', value: 2025 }]),
      readPersistedRows(input.supabase, 'tax_phase2_schedule1a_business_tip_eligibility_adjudications',
        'id,review_sequence,tax_profile_id,tax_year,business_id,inventory_attestation_id,source_artifact_id,recipient,business_tip_fact_sha256,inventory_sha256,source_document_sha256,occupation_code,criteria,net_income_limit_cents,adjudication_status,rule_package_version,reviewer_role,reviewed_by',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }, { column: 'tax_year', operator: 'eq', value: 2025 }],
        { orderColumn: 'review_sequence' }),
    ]);

    const inventoryRow = latestRow(inventoryRows, 'inventory_sequence');
    const inventory = inventoryRow ? normalizePhase2Schedule1ABusinessTipInventory(inventoryRow.activity_inventory) : null;
    const inventorySha = inventoryRow && typeof inventoryRow.inventory_sha256 === 'string' ? inventoryRow.inventory_sha256 : '';
    const inventorySourceSha = inventoryRow && typeof inventoryRow.source_document_sha256 === 'string'
      ? inventoryRow.source_document_sha256 : '';
    const inventoryValid = Boolean(inventoryRow && inventoryRow.tax_profile_id === input.taxProfileId
      && Number(inventoryRow.tax_year) === 2025 && inventoryRow.created_by === input.ownerUserId
      && inventoryRow.attests_complete_inventory === true
      && inventory?.schemaVersion === 'business-tip-inventory-v3'
      && /^[0-9a-f]{64}$/.test(inventorySha)
      && phase2Schedule1ABusinessTipInventoryDigest({
        taxProfileId: input.taxProfileId,
        taxYear: 2025,
        sourceDocumentSha256: inventorySourceSha,
        inventory,
      }) === inventorySha);
    if (!inventoryValid || !inventoryRow || !inventory || inventory.schemaVersion !== 'business-tip-inventory-v3') {
      blockers.push('The latest owner-attested v3 business activity inventory is absent, incomplete, malformed, or stale.');
      return emptyResult(2025, 'needs_review', blockers);
    }

    const currentInventorySources = await loadCurrentPhase2BusinessTipInventorySources(input.supabase, input.taxProfileId, 2025);
    if (!phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(inventory, currentInventorySources)
      || !phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(inventory, currentInventorySources.scheduleCBusinesses)) {
      blockers.push('The business activity inventory no longer crosswalks every current Schedule C, business-profile, rental, and information-return source.');
    }
    const latestInventoryReview = latestRow(inventoryReviews, 'review_sequence', { field: 'inventory_attestation_id', value: String(inventoryRow.id) });
    if (!latestInventoryReview || latestInventoryReview.inventory_sha256 !== inventorySha
      || latestInventoryReview.observed_inventory_sha256 !== inventorySha
      || latestInventoryReview.source_document_sha256 !== inventorySourceSha
      || latestInventoryReview.review_outcome !== 'reviewer_matches_source'
      || latestInventoryReview.reviewer_role !== 'tax-reviewer'
      || latestInventoryReview.reviewed_by === input.ownerUserId) {
      blockers.push('The latest business activity inventory has no current independent source match.');
    }
    if (typeof inventoryRow.source_document_id !== 'string' || !/^[0-9a-f]{64}$/.test(inventorySourceSha)
      || !await verifyDocumentBytes(input.supabase, inventoryRow.source_document_id, input.ownerUserId, inventorySourceSha)) {
      blockers.push('The activity inventory source document is missing, not owner-linked, or its private bytes differ from the current checksum.');
    }

    const supersededBusiness = supersededIds(intakeEvents, 'tax_businesses');
    const supersededForms = supersededIds(intakeEvents, 'tax_1099_forms');
    const currentBusinesses = businessRows.filter((row) => typeof row.id === 'string'
      && !supersededBusiness.has(row.id) && row.tax_profile_id === input.taxProfileId && Number(row.tax_year) === 2025);
    const currentForms = formRows.filter((row) => typeof row.id === 'string' && !supersededForms.has(row.id)
      && row.tax_profile_id === input.taxProfileId && Number(row.tax_year) === 2025);
    if (currentBusinesses.length !== currentInventorySources.scheduleCBusinesses.length) {
      blockers.push('The current Schedule C business row set could not be reconciled to the inventory source snapshot.');
    }

    const activityByBusiness = new Map(inventory.activities
      .filter((activity) => activity.kind === 'schedule_c' && activity.businessRecordId !== null)
      .map((activity) => [activity.businessRecordId!, activity]));
    const evidenceRows: { businessId: string; reviewStatus: 'eligible_candidate' | 'ineligible'; adjudicationCurrent: true; reportedQualifiedTipsCents: number; netIncomeLimitCents: number }[] = [];
    const verifiedDocumentIds = new Set<string>();
    let currentPositiveBusinessCount = 0;
    let currentAdjudicatedBusinessCount = 0;
    const reportedTipTotalsByBusiness = new Map<string, number>();

    for (const currentSourceBusiness of currentInventorySources.scheduleCBusinesses) {
      const business = currentBusinesses.find((row) => row.id === currentSourceBusiness.id);
      const activity = activityByBusiness.get(currentSourceBusiness.id);
      const facts = business ? currentBusinessTipFacts({
        business,
        forms: currentForms,
        profileId: input.taxProfileId,
        taxYear: 2025,
        inventorySha256: inventorySha,
      }) : null;
      if (!business || !activity || !facts || activity.reportedTipIncomeCents !== facts.reportedTipTotalCents) {
        blockers.push(`Business ${currentSourceBusiness.id} does not have a complete, current Schedule C and Form 1099 tip match.`);
        continue;
      }
      reportedTipTotalsByBusiness.set(currentSourceBusiness.id, facts.reportedTipTotalCents);
      if (!await verifyRequiredBusinessSourceBytes({
        client: input.supabase,
        artifacts: sourceArtifacts,
        profileId: input.taxProfileId,
        ownerUserId: input.ownerUserId,
        businessId: currentSourceBusiness.id,
        activeForms: facts.activeForms,
        verifiedDocumentIds,
      })) {
        blockers.push(`Business ${currentSourceBusiness.id} or one of its active Form 1099 source documents is missing, ambiguous, or has changed bytes.`);
        continue;
      }
      if (facts.reportedTipTotalCents === 0) continue;
      currentPositiveBusinessCount += 1;

      const latestAdjudication = latestRow(adjudications, 'review_sequence', {
        field: 'business_id', value: currentSourceBusiness.id,
      });
      const criteria = criteriaSchema.safeParse(latestAdjudication?.criteria);
      const recordedNetIncomeLimit = safeCents(latestAdjudication?.net_income_limit_cents);
      const decision = criteria.success && facts.netIncomeLimitCents !== null
        ? assessPhase2BusinessTipEligibility({
          taxYear: 2025,
          occupationCode: typeof latestAdjudication?.occupation_code === 'string' ? latestAdjudication.occupation_code : null,
          criteria: criteria.data as Phase2BusinessTipEligibilityCriteria,
          netIncomeLimitCents: facts.netIncomeLimitCents,
        })
        : null;
      const selectedSourceArtifact = sourceArtifacts.records.find((artifact) => artifact.id === latestAdjudication?.source_artifact_id);
      const selectedSourceMatchesBusiness = selectedSourceArtifact?.source_record_table === 'tax_businesses'
        && selectedSourceArtifact.source_record_id === currentSourceBusiness.id
        && (selectedSourceArtifact.source_kind === 'schedule_c' || selectedSourceArtifact.source_kind === 'schedule1a_business_tips');
      const activeFormIds = new Set(facts.activeForms.map((form) => String(form.id)));
      const selectedSourceMatchesForm = selectedSourceArtifact?.source_record_table === 'tax_1099_forms'
        && (selectedSourceArtifact.source_kind === '1099' || selectedSourceArtifact.source_kind === 'schedule1a_business_tips')
        && activeFormIds.has(String(selectedSourceArtifact.source_record_id));
      const adjudicationCurrent = Boolean(latestAdjudication && facts.digest && facts.netIncomeLimitCents !== null
        && latestAdjudication.tax_profile_id === input.taxProfileId && Number(latestAdjudication.tax_year) === 2025
        && latestAdjudication.business_id === currentSourceBusiness.id
        && latestAdjudication.recipient === currentSourceBusiness.recipient
        && latestAdjudication.business_tip_fact_sha256 === facts.digest
        && latestAdjudication.inventory_attestation_id === inventoryRow.id
        && latestAdjudication.inventory_sha256 === inventorySha
        && facts.netIncomeLimitCents === recordedNetIncomeLimit
        && latestAdjudication.source_document_sha256 === selectedSourceArtifact?.sha256_at_link
        && selectedSourceArtifact?.tax_profile_id === input.taxProfileId
        && Number(selectedSourceArtifact.tax_year) === 2025
        && selectedSourceArtifact.evidence_status === 'uploaded_needs_review'
        && selectedSourceArtifact.created_by === input.ownerUserId
        && selectedSourceArtifact.document_owner_user_id === input.ownerUserId
        && selectedSourceArtifact.sha256_at_link === selectedSourceArtifact.document_checksum_sha256
        && (selectedSourceMatchesBusiness || selectedSourceMatchesForm)
        && latestAdjudication.reviewer_role === 'tax-reviewer' && latestAdjudication.reviewed_by !== input.ownerUserId
        && latestAdjudication.rule_package_version === '2025-section224-business-tip-review-v1'
        && decision !== null && decision.rulePackage?.version === latestAdjudication.rule_package_version
        && decision.status === latestAdjudication.adjudication_status
        && decision.occupationCode === latestAdjudication.occupation_code
        && decision.netIncomeLimitCents === recordedNetIncomeLimit
        && (decision.status === 'eligible_candidate' || decision.status === 'ineligible'));
      if (!adjudicationCurrent || !latestAdjudication || !criteria.success || recordedNetIncomeLimit === null
        || facts.netIncomeLimitCents === null || !facts.digest) {
        blockers.push(`Business ${currentSourceBusiness.id} has no current independent eligibility adjudication bound to the latest source facts.`);
        continue;
      }
      currentAdjudicatedBusinessCount += 1;
      evidenceRows.push({
        businessId: currentSourceBusiness.id,
        reviewStatus: decision!.status as 'eligible_candidate' | 'ineligible',
        adjudicationCurrent: true,
        reportedQualifiedTipsCents: facts.reportedTipTotalCents,
        netIncomeLimitCents: facts.netIncomeLimitCents,
      });
    }

    const inventoryTipCoverage = assessPhase2BusinessTipInventoryTipCoverage({
      inventory,
      currentScheduleCBusinessIds: currentInventorySources.scheduleCBusinesses.map(({ id }) => id),
      reportedTipTotalsByBusiness,
    });
    const inventoryTipFactsAreComplete = currentBusinesses.length === currentInventorySources.scheduleCBusinesses.length
      && activityByBusiness.size === currentInventorySources.scheduleCBusinesses.length
      && inventoryTipCoverage.complete;
    blockers.push(...inventoryTipCoverage.blockers);
    if (!inventoryTipFactsAreComplete) blockers.push('The current activity inventory does not establish a complete supported Schedule C-only line 5 source set.');
    if (blockers.length > 0 || sourceArtifacts.loadStatus !== 'loaded'
      || !sourceReview.completeCurrentMatchSet || !inventoryTipFactsAreComplete) {
      return emptyResult(2025, 'needs_review', blockers, currentPositiveBusinessCount);
    }

    if (currentPositiveBusinessCount === 0) {
      if (sourceReview.allReportedTipAmountsAreZero !== true) {
        return emptyResult(2025, 'needs_review', [
          'Current source records do not establish an explicit reviewed zero for every reported business-tip amount.',
        ], 0);
      }
      return {
        ...emptyResult(2025, 'all_zero', [], 0),
        currentAdjudicatedBusinessCount: 0,
      };
    }
    if (evidenceRows.length !== currentPositiveBusinessCount) {
      return emptyResult(2025, 'needs_review', [
        'The complete positive business-tip set could not be matched one-to-one with current independent adjudications.',
      ], currentPositiveBusinessCount);
    }
    return {
      taxYear: 2025,
      status: 'candidate_ready',
      calculationPermitted: false,
      verifiedFactCount: 0,
      currentPositiveBusinessCount,
      currentAdjudicatedBusinessCount,
      blockers: [],
      candidateEvidence: {
        completeBusinessActivityInventory: true,
        completeCurrentBusinessSourceMatches: true,
        allPotentialTipActivitiesSupported: true,
        businesses: evidenceRows,
      },
    };
  } catch {
    blockers.push('Persisted business-tip eligibility evidence could not be securely revalidated.');
    return emptyResult(2025, 'unavailable', blockers);
  }
}
