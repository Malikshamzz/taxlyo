import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolve1099Forms } from '@/engines/tax/accuracy/1099-correction-integrity';
import {
  assessPhase2BusinessTipEligibility,
  phase2BusinessTipEligibilityFactDigest,
  type Phase2BusinessTipEligibilityCriteria,
  type Phase2BusinessTipSourceFact,
} from '@/engines/tax/accuracy/phase2-business-tip-eligibility-contract';
import { calculatePhase2Schedule1ABusinessTipWorksheet } from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-worksheet';
import {
  normalizePhase2Schedule1ABusinessTipInventory,
  phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources,
  phase2Schedule1ABusinessTipInventoryDigest,
  phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-inventory-contract';
import { PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS, PHASE2_SCHEDULE1A_1099_GROSS_FIELDS } from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-review-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import { loadCurrentPhase2BusinessTipInventorySources } from '@/services/tax-engine/phase2-business-tip-inventory-source-service';
import { loadPersistedPhase2Schedule1ABusinessTipReviewSummary } from '@/services/tax-engine/persisted-phase2-schedule1a-business-tip-review-service';
import { loadPersistedReturnSourceArtifacts } from '@/services/tax-engine/persisted-return-source-artifact-service';
import { readPersistedRows } from '@/services/tax-engine/persisted-row-pagination';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type TaxYear = 2025 | 2026;
type Recipient = 'primary' | 'spouse';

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

const postSchema = z.object({
  taxYear: z.number().int().refine((year) => year === 2025 || year === 2026),
  businessId: z.uuid(),
  sourceArtifactId: z.uuid(),
  recipient: z.enum(['primary', 'spouse']),
  sourcePage: z.number().int().min(1).max(300),
  occupationCode: z.string().regex(/^[1-8][0-9]{2}$/).nullable(),
  criteria: criteriaSchema,
}).strict();
const querySchema = z.object({
  taxYear: z.coerce.number().int().refine((year) => year === 2025 || year === 2026),
  businessId: z.uuid(),
}).strict();

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function authorizeReviewer(): Promise<{ readonly actorId: string; readonly role: 'tax-reviewer' } | NextResponse> {
  try {
    const { user, role } = await requireAdminRole(['tax-reviewer']);
    if (role !== 'tax-reviewer') return errorResponse('Your role is not authorized for independent tax review.', 403);
    return { actorId: user.id, role };
  } catch (error) {
    if (isAdminAuthorizationError(error)) return errorResponse(error.message, error.status);
    throw error;
  }
}

function isResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}

function safeCents(value: unknown, signed = false): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^-?\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && (signed || parsed >= 0) ? parsed : null;
}

async function verifyDocumentBytes(admin: Admin, document: Row, expectedDigest: string): Promise<boolean> {
  if (typeof document.storage_path !== 'string' || !document.storage_path
    || typeof document.file_size !== 'number' || document.file_size < 0 || document.file_size > 50 * 1024 * 1024) return false;
  const result = await admin.storage.from('documents').download(document.storage_path);
  if (result.error || !result.data) return false;
  const bytes = Buffer.from(await result.data.arrayBuffer());
  return bytes.byteLength === document.file_size
    && createHash('sha256').update(bytes).digest('hex') === expectedDigest;
}

function supersededRecordIds(events: readonly Row[], table: string): Set<string> {
  return new Set(events.flatMap((event) =>
    event.supersedes_source_record_table === table && typeof event.supersedes_source_record_id === 'string'
      ? [event.supersedes_source_record_id]
      : [],
  ));
}

async function verifyActiveBusinessTipSourceBytes(input: {
  readonly admin: Admin;
  readonly artifacts: readonly Row[];
  readonly profileId: string;
  readonly ownerUserId: string;
  readonly taxYear: TaxYear;
  readonly businessId: string;
  readonly activeFormIds: readonly string[];
}): Promise<boolean> {
  const required = [
    { table: 'tax_businesses', recordId: input.businessId, kind: 'schedule_c' },
    { table: 'tax_businesses', recordId: input.businessId, kind: 'schedule1a_business_tips' },
    ...input.activeFormIds.map((recordId) => ({ table: 'tax_1099_forms', recordId, kind: '1099' })),
    ...(input.taxYear === 2025
      ? input.activeFormIds.map((recordId) => ({ table: 'tax_1099_forms', recordId, kind: 'schedule1a_business_tips' }))
      : []),
  ];
  for (const source of required) {
    const matches = input.artifacts.filter((artifact) => artifact.tax_profile_id === input.profileId
      && Number(artifact.tax_year) === input.taxYear
      && artifact.source_record_table === source.table
      && artifact.source_record_id === source.recordId
      && artifact.source_kind === source.kind
      && artifact.evidence_status === 'uploaded_needs_review'
      && artifact.created_by === input.ownerUserId
      && typeof artifact.sha256_at_link === 'string'
      && /^[0-9a-f]{64}$/.test(artifact.sha256_at_link)
      && artifact.sha256_at_link === artifact.document_checksum_sha256
      && typeof artifact.document_id === 'string');
    if (matches.length !== 1) return false;
    const sourceArtifact = matches[0]!;
    const { data: document, error } = await input.admin.from('documents').select(
      'id,user_id,storage_path,file_size,checksum_sha256',
    ).eq('id', String(sourceArtifact.document_id)).maybeSingle();
    if (error) throw error;
    if (!document || document.user_id !== input.ownerUserId
      || document.checksum_sha256 !== sourceArtifact.sha256_at_link
      || !await verifyDocumentBytes(input.admin, document as unknown as Row, sourceArtifact.sha256_at_link as string)) return false;
  }
  return true;
}

async function loadCurrentBusinessTipFacts(input: {
  readonly admin: Admin;
  readonly profileId: string;
  readonly taxYear: TaxYear;
  readonly businessId: string;
  readonly inventorySha256: string;
}): Promise<{
  readonly digest: string;
  readonly reportedTipTotalCents: number;
  readonly activeFormIds: readonly string[];
  readonly netIncomeLimitCents: number;
} | null> {
  const businessResult = await input.admin.from('tax_businesses').select(
    'id,tax_profile_id,tax_year,business_name,recipient,phase2_schedule1a_schedule_c_line31_net_profit_cents,phase2_schedule1a_deductible_self_employment_tax_cents,phase2_schedule1a_self_employed_retirement_plan_deduction_cents,phase2_schedule1a_se_health_insurance_deduction_cents,phase2_schedule1a_other_allocable_excluding_named_cents,phase2_schedule1a_other_allocable_deductions_cents',
  ).eq('id', input.businessId).eq('tax_profile_id', input.profileId).eq('tax_year', input.taxYear).maybeSingle();
  if (businessResult.error) throw businessResult.error;
  const business = businessResult.data as unknown as Row | null;
  if (!business || (business.recipient !== 'primary' && business.recipient !== 'spouse')
    || typeof business.business_name !== 'string' || !business.business_name.trim()
    || business.phase2_schedule1a_other_allocable_deductions_cents !== null
      && business.phase2_schedule1a_other_allocable_deductions_cents !== undefined) return null;

  const [allForms, intakeEvents] = await Promise.all([
    readPersistedRows(input.admin, 'tax_1099_forms',
      'id,tax_profile_id,business_id,form_type,payer_name,recipient,reporting_status,corrects_form_id,nec_box1_nonemployee_compensation_cents,misc_box3_other_income_cents,k_box1a_gross_amount_cents,phase2_schedule1a_qualified_tips_cents,nec_box1b_qualified_tips_cents,misc_box13a_qualified_tips_cents,k_box1c_qualified_tips_cents',
      [{ column: 'tax_profile_id', operator: 'eq', value: input.profileId }]),
    readPersistedRows(input.admin, 'tax_phase3_fact_intake_events',
      'supersedes_source_record_table,supersedes_source_record_id',
      [{ column: 'tax_profile_id', operator: 'eq', value: input.profileId }, { column: 'tax_year', operator: 'eq', value: input.taxYear }]),
  ]);
  const superseded = supersededRecordIds(intakeEvents, 'tax_1099_forms');
  const forms = allForms.filter((form) => form.business_id === input.businessId
    && form.tax_profile_id === input.profileId && typeof form.id === 'string' && !superseded.has(form.id));
  if (forms.length === 0) return null;

  const formsByType = new Map<string, Row[]>();
  for (const form of forms) {
    const type = typeof form.form_type === 'string' ? form.form_type : '';
    const grouped = formsByType.get(type) ?? [];
    grouped.push(form);
    formsByType.set(type, grouped);
  }
  const activeForms: Row[] = [];
  for (const [formType, relatedForms] of formsByType) {
    const formLabel = formType === '1099_nec' ? 'Form 1099-NEC'
      : formType === '1099_misc' ? 'Form 1099-MISC'
        : formType === '1099_k' ? 'Form 1099-K' : null;
    if (!formLabel) return null;
    const correctionBlockers: string[] = [];
    const correctionWarnings: string[] = [];
    activeForms.push(...resolve1099Forms(relatedForms.map((form) => ({
      ...form,
      id: String(form.id ?? ''),
      recipient: form.recipient as Recipient,
      reportingStatus: form.reporting_status as 'original' | 'corrected_replacement' | 'duplicate_disputed',
      correctsFormId: typeof form.corrects_form_id === 'string' ? form.corrects_form_id : undefined,
    })), formLabel, correctionBlockers, correctionWarnings));
    if (correctionBlockers.length > 0 || correctionWarnings.length > 0
      || relatedForms.some((form) => form.reporting_status === 'corrected_replacement')) return null;
  }
  if (activeForms.length === 0) return null;

  const sourceFacts: Phase2BusinessTipSourceFact[] = [];
  let reportedTipTotalCents = 0;
  for (const form of activeForms) {
    if (form.tax_profile_id !== input.profileId || form.business_id !== input.businessId
      || form.recipient !== business.recipient) return null;
    const formType = form.form_type as keyof typeof PHASE2_SCHEDULE1A_1099_GROSS_FIELDS;
    const grossField = PHASE2_SCHEDULE1A_1099_GROSS_FIELDS[formType];
    const tipField = input.taxYear === 2025
      ? 'phase2_schedule1a_qualified_tips_cents'
      : PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS[formType];
    if (!grossField || !tipField) return null;
    const grossAmountCents = safeCents(form[grossField]);
    const reportedTipAmountCents = safeCents(form[tipField]);
    if (grossAmountCents === null || reportedTipAmountCents === null || reportedTipAmountCents > grossAmountCents
      || typeof form.id !== 'string' || typeof form.payer_name !== 'string' || !form.payer_name.trim()
      || (form.reporting_status !== 'original' && form.reporting_status !== 'corrected_replacement' && form.reporting_status !== 'duplicate_disputed')) return null;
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
  if (reportedTipTotalCents <= 0) return null;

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
    businessId: input.businessId,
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
      businessId: input.businessId,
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
  if (worksheet.status !== 'calculated' || !worksheetBusiness
    || !Number.isSafeInteger(worksheetBusiness.netIncomeLimitCents) || worksheetBusiness.netIncomeLimitCents < 0) return null;
  return digest ? {
    digest,
    reportedTipTotalCents,
    activeFormIds: sourceFacts.map((fact) => fact.formId),
    netIncomeLimitCents: worksheetBusiness.netIncomeLimitCents,
  } : null;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: querySchema, rateLimit: { max: 60, windowMs: 60_000 } },
  async (_request, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return errorResponse('Server-side business-tip eligibility review is unavailable.', 503);
    const admin = createAdminClient();
    const taxYear = payload.taxYear as TaxYear;
    const { data: business, error: businessError } = await admin.from('tax_businesses')
      .select('id,tax_profile_id,tax_year,recipient')
      .eq('id', payload.businessId).maybeSingle();
    if (businessError) throw businessError;
    if (!business || business.tax_year !== taxYear || (business.recipient !== 'primary' && business.recipient !== 'spouse')) {
      return errorResponse('The selected business is unavailable for this exact tax year.', 404);
    }
    const { data: owner, error: ownerError } = await admin.from('tax_profiles')
      .select('id,user_id,tax_year').eq('id', business.tax_profile_id).maybeSingle();
    if (ownerError) throw ownerError;
    if (!owner || owner.tax_year !== taxYear) return errorResponse('The taxpayer profile and tax year could not be verified.', 409);
    if (owner.user_id === actor.actorId) return errorResponse('A reviewer cannot inspect their own taxpayer adjudications.', 403);
    const { data: latestReview, error: latestReviewError } = await admin.from('tax_phase2_schedule1a_business_tip_eligibility_adjudications')
      .select('*').eq('tax_profile_id', owner.id).eq('tax_year', taxYear).eq('business_id', business.id)
      .order('review_sequence', { ascending: false }).limit(1).maybeSingle();
    if (latestReviewError) throw latestReviewError;
    if (!latestReview) return NextResponse.json({
      reviewStatus: 'not_reviewed', lastRecordedStatus: null, netIncomeLimitCents: null,
      calculationPermitted: false, verifiedFactCount: 0, blockers: [],
    }, { headers: { 'Cache-Control': 'private, no-store' } });

    const blockers: string[] = [];
    const sourceArtifacts = await loadPersistedReturnSourceArtifacts(admin, owner.id, taxYear, owner.user_id);
    if (sourceArtifacts.loadStatus !== 'loaded') blockers.push('Current owner-linked source records are unavailable.');
    const matchingFacts = sourceArtifacts.loadStatus === 'loaded'
      ? await loadPersistedPhase2Schedule1ABusinessTipReviewSummary({
        supabase: admin,
        taxProfileId: owner.id,
        taxYear,
        ownerUserId: owner.user_id,
        sourceArtifacts,
      })
      : null;
    if (!matchingFacts?.completeCurrentMatchSet) blockers.push('The complete current business and Form 1099 source comparison set no longer matches.');

    const { data: inventory, error: inventoryError } = await admin.from('tax_phase2_schedule1a_business_tip_inventory_attestations')
      .select('id,inventory_sequence,tax_profile_id,tax_year,activity_inventory,inventory_sha256,source_document_id,source_document_sha256,created_by')
      .eq('tax_profile_id', owner.id).eq('tax_year', taxYear)
      .order('inventory_sequence', { ascending: false }).limit(1).maybeSingle();
    if (inventoryError) throw inventoryError;
    const normalizedInventory = inventory ? normalizePhase2Schedule1ABusinessTipInventory(inventory.activity_inventory) : null;
    if (!inventory || inventory.created_by !== owner.user_id || !normalizedInventory
      || normalizedInventory.schemaVersion !== 'business-tip-inventory-v3'
      || phase2Schedule1ABusinessTipInventoryDigest({
        taxProfileId: owner.id,
        taxYear,
        sourceDocumentSha256: inventory.source_document_sha256,
        inventory: normalizedInventory,
      }) !== inventory.inventory_sha256) {
      blockers.push('The current owner-attested business activity inventory is missing, malformed, or stale.');
    }
    if (inventory && normalizedInventory && normalizedInventory.schemaVersion === 'business-tip-inventory-v3') {
      const currentSources = await loadCurrentPhase2BusinessTipInventorySources(admin, owner.id, taxYear);
      if (!phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(normalizedInventory, currentSources)
        || !phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(normalizedInventory, currentSources.scheduleCBusinesses)) {
        blockers.push('The business activity inventory no longer matches current Schedule C, rental, business-profile, and information-return sources.');
      }
      const { data: inventoryReview, error: inventoryReviewError } = await admin.from('tax_phase2_schedule1a_business_tip_inventory_reviews')
        .select('inventory_sha256,observed_inventory_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by')
        .eq('inventory_attestation_id', inventory.id).order('review_sequence', { ascending: false }).limit(1).maybeSingle();
      if (inventoryReviewError) throw inventoryReviewError;
      if (!inventoryReview || inventoryReview.inventory_sha256 !== inventory.inventory_sha256
        || inventoryReview.observed_inventory_sha256 !== inventory.inventory_sha256
        || inventoryReview.source_document_sha256 !== inventory.source_document_sha256
        || inventoryReview.review_outcome !== 'reviewer_matches_source'
        || inventoryReview.reviewer_role !== 'tax-reviewer' || inventoryReview.reviewed_by === owner.user_id) {
        blockers.push('The latest business activity inventory no longer has a current independent source match.');
      }
      const { data: inventoryDocument, error: inventoryDocumentError } = await admin.from('documents')
        .select('id,user_id,storage_path,file_size,checksum_sha256').eq('id', inventory.source_document_id).maybeSingle();
      if (inventoryDocumentError) throw inventoryDocumentError;
      if (!inventoryDocument || inventoryDocument.user_id !== owner.user_id
        || inventoryDocument.checksum_sha256 !== inventory.source_document_sha256
        || !await verifyDocumentBytes(admin, inventoryDocument as unknown as Row, inventory.source_document_sha256)) {
        blockers.push('The current activity inventory source bytes no longer match the linked checksum.');
      }
    }

    const currentFacts = inventory
      ? await loadCurrentBusinessTipFacts({
        admin,
        profileId: owner.id,
        taxYear,
        businessId: business.id,
        inventorySha256: inventory.inventory_sha256,
      })
      : null;
    if (!currentFacts) blockers.push('Current positive business-tip facts are incomplete or ambiguous.');
    if (currentFacts && sourceArtifacts.loadStatus === 'loaded'
      && !await verifyActiveBusinessTipSourceBytes({
        admin,
        artifacts: sourceArtifacts.records,
        profileId: owner.id,
        ownerUserId: owner.user_id,
        taxYear,
        businessId: business.id,
        activeFormIds: currentFacts.activeFormIds,
      })) blockers.push('A current business or active Form 1099 source is missing, ambiguous, or has changed bytes.');
    if (currentFacts && normalizedInventory && normalizedInventory.schemaVersion === 'business-tip-inventory-v3') {
      const activities = normalizedInventory.activities.filter((activity) => activity.kind === 'schedule_c'
        && activity.businessRecordId === business.id);
      if (activities.length !== 1 || activities[0]?.reportedTipIncomeCents !== currentFacts.reportedTipTotalCents) {
        blockers.push('The inventory tip total no longer matches current active Forms 1099.');
      }
    }

    const { data: sourceArtifact, error: sourceArtifactError } = await admin.from('tax_return_source_artifacts')
      .select('id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,evidence_status,created_by,sha256_at_link')
      .eq('id', latestReview.source_artifact_id).maybeSingle();
    if (sourceArtifactError) throw sourceArtifactError;
    let sourceIsCurrent = false;
    if (sourceArtifact && sourceArtifact.tax_profile_id === owner.id && sourceArtifact.tax_year === taxYear
      && sourceArtifact.evidence_status === 'uploaded_needs_review' && sourceArtifact.created_by === owner.user_id) {
      const isBusinessSource = sourceArtifact.source_record_table === 'tax_businesses'
        && sourceArtifact.source_record_id === business.id
        && (sourceArtifact.source_kind === 'schedule_c' || sourceArtifact.source_kind === 'schedule1a_business_tips');
      const isActiveFormSource = sourceArtifact.source_record_table === 'tax_1099_forms'
        && (sourceArtifact.source_kind === '1099' || sourceArtifact.source_kind === 'schedule1a_business_tips')
        && Boolean(currentFacts?.activeFormIds.includes(sourceArtifact.source_record_id));
      if (isBusinessSource || isActiveFormSource) {
        const { data: document, error: documentError } = await admin.from('documents').select(
          'id,user_id,storage_path,file_size,checksum_sha256',
        ).eq('id', sourceArtifact.document_id).maybeSingle();
        if (documentError) throw documentError;
        sourceIsCurrent = Boolean(document && document.user_id === owner.user_id
          && sourceArtifact.sha256_at_link === document.checksum_sha256
          && await verifyDocumentBytes(admin, document as unknown as Row, sourceArtifact.sha256_at_link));
      }
    }
    if (!sourceIsCurrent) blockers.push('The adjudication source document is no longer a current owner-linked checksum match.');

    const criteria = criteriaSchema.safeParse(latestReview.criteria);
    const recordedNetIncomeLimit = safeCents(latestReview.net_income_limit_cents);
    const decision = criteria.success ? assessPhase2BusinessTipEligibility({
      taxYear,
      occupationCode: typeof latestReview.occupation_code === 'string' ? latestReview.occupation_code : null,
      criteria: criteria.data as Phase2BusinessTipEligibilityCriteria,
      netIncomeLimitCents: currentFacts?.netIncomeLimitCents ?? null,
    }) : null;
    const latestStillCurrent = Boolean(currentFacts && inventory
      && latestReview.tax_profile_id === owner.id && latestReview.tax_year === taxYear
      && latestReview.business_id === business.id && latestReview.recipient === business.recipient
      && latestReview.business_tip_fact_sha256 === currentFacts.digest
      && latestReview.inventory_attestation_id === inventory.id
      && latestReview.inventory_sha256 === inventory.inventory_sha256
      && currentFacts.netIncomeLimitCents === recordedNetIncomeLimit
      && latestReview.source_document_sha256 === sourceArtifact?.sha256_at_link
      && latestReview.reviewer_role === 'tax-reviewer' && latestReview.reviewed_by !== owner.user_id
      && decision !== null && decision.rulePackage?.version === latestReview.rule_package_version
      && decision.status === latestReview.adjudication_status
      && decision.occupationCode === latestReview.occupation_code
      && decision.netIncomeLimitCents === recordedNetIncomeLimit);
    if (!latestStillCurrent) blockers.push('The saved adjudication no longer matches the current facts, year rules, or decision criteria.');
    return NextResponse.json({
      reviewStatus: latestStillCurrent && blockers.length === 0 ? 'current' : 'stale',
      lastRecordedStatus: latestReview.adjudication_status,
      netIncomeLimitCents: latestStillCurrent && blockers.length === 0 ? recordedNetIncomeLimit : null,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [...new Set(blockers)],
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: postSchema, rateLimit: { max: 20, windowMs: 60_000 } },
  async (_request, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return errorResponse('Server-side business-tip eligibility review is unavailable.', 503);

    const admin = createAdminClient();
    const taxYear = payload.taxYear as TaxYear;
    const { data: business, error: businessError } = await admin.from('tax_businesses')
      .select('id,tax_profile_id,tax_year,recipient')
      .eq('id', payload.businessId).maybeSingle();
    if (businessError) throw businessError;
    if (!business || business.tax_year !== taxYear || business.recipient !== payload.recipient) {
      return errorResponse('The selected business is unavailable for this exact tax year and recipient.', 404);
    }
    const { data: owner, error: ownerError } = await admin.from('tax_profiles')
      .select('id,user_id,tax_year').eq('id', business.tax_profile_id).maybeSingle();
    if (ownerError) throw ownerError;
    if (!owner || owner.tax_year !== taxYear) return errorResponse('The taxpayer profile and tax year could not be verified.', 409);
    if (owner.user_id === actor.actorId) return errorResponse('A reviewer cannot adjudicate their own taxpayer facts.', 403);

    const sourceArtifacts = await loadPersistedReturnSourceArtifacts(admin, owner.id, taxYear, owner.user_id);
    if (sourceArtifacts.loadStatus !== 'loaded') {
      return errorResponse('Owner-linked business-tip source records could not be loaded.', 503);
    }
    const matchingFacts = await loadPersistedPhase2Schedule1ABusinessTipReviewSummary({
      supabase: admin,
      taxProfileId: owner.id,
      taxYear,
      ownerUserId: owner.user_id,
      sourceArtifacts,
    });
    if (matchingFacts.loadStatus !== 'loaded' || !matchingFacts.completeCurrentMatchSet) {
      return errorResponse('Every current business, active Form 1099, and explicit qualified-tip amount must first have a current independent source match.', 409);
    }

    const [inventoryResult, sourceResult] = await Promise.all([
      admin.from('tax_phase2_schedule1a_business_tip_inventory_attestations')
        .select('id,inventory_sequence,tax_profile_id,tax_year,activity_inventory,inventory_sha256,source_document_id,source_document_sha256,created_by')
        .eq('tax_profile_id', owner.id).eq('tax_year', taxYear)
        .order('inventory_sequence', { ascending: false }).limit(1).maybeSingle(),
      admin.from('tax_return_source_artifacts').select(
        'id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,evidence_status,created_by,sha256_at_link',
      ).eq('id', payload.sourceArtifactId).maybeSingle(),
    ]);
    if (inventoryResult.error) throw inventoryResult.error;
    if (sourceResult.error) throw sourceResult.error;
    const inventoryRow = inventoryResult.data;
    if (!inventoryRow || inventoryRow.created_by !== owner.user_id) {
      return errorResponse('A current exact-year owner-attested business activity inventory is required.', 409);
    }
    const inventory = normalizePhase2Schedule1ABusinessTipInventory(inventoryRow.activity_inventory);
    if (!inventory || inventory.schemaVersion !== 'business-tip-inventory-v3'
      || phase2Schedule1ABusinessTipInventoryDigest({
        taxProfileId: owner.id,
        taxYear,
        sourceDocumentSha256: inventoryRow.source_document_sha256,
        inventory,
      }) !== inventoryRow.inventory_sha256) {
      return errorResponse('The latest business activity inventory is malformed or its digest is stale.', 409);
    }
    const currentInventorySources = await loadCurrentPhase2BusinessTipInventorySources(admin, owner.id, taxYear);
    if (!phase2Schedule1ABusinessTipInventoryCrosswalkMatchesCurrentSources(inventory, currentInventorySources)
      || !phase2Schedule1ABusinessTipInventoryScheduleCMatchesCurrentSources(inventory, currentInventorySources.scheduleCBusinesses)) {
      return errorResponse('The business activity inventory no longer matches current Schedule C, rental, business-profile, and information-return sources.', 409);
    }
    const { data: inventoryDocument, error: inventoryDocumentError } = await admin.from('documents')
      .select('id,user_id,storage_path,file_size,checksum_sha256').eq('id', inventoryRow.source_document_id).maybeSingle();
    if (inventoryDocumentError) throw inventoryDocumentError;
    if (!inventoryDocument || inventoryDocument.user_id !== owner.user_id
      || inventoryDocument.checksum_sha256 !== inventoryRow.source_document_sha256
      || !await verifyDocumentBytes(admin, inventoryDocument as unknown as Row, inventoryRow.source_document_sha256)) {
      return errorResponse('The current activity inventory source bytes do not match the owner-linked checksum.', 409);
    }

    const { data: inventoryReview, error: inventoryReviewError } = await admin.from('tax_phase2_schedule1a_business_tip_inventory_reviews')
      .select('inventory_attestation_id,inventory_sha256,observed_inventory_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by')
      .eq('inventory_attestation_id', inventoryRow.id).order('review_sequence', { ascending: false }).limit(1).maybeSingle();
    if (inventoryReviewError) throw inventoryReviewError;
    if (!inventoryReview || inventoryReview.inventory_sha256 !== inventoryRow.inventory_sha256
      || inventoryReview.observed_inventory_sha256 !== inventoryRow.inventory_sha256
      || inventoryReview.source_document_sha256 !== inventoryRow.source_document_sha256
      || inventoryReview.review_outcome !== 'reviewer_matches_source'
      || inventoryReview.reviewer_role !== 'tax-reviewer' || inventoryReview.reviewed_by === owner.user_id) {
      return errorResponse('The latest activity inventory must have a current independent source match before business-tip eligibility can be reviewed.', 409);
    }

    const currentFacts = await loadCurrentBusinessTipFacts({
      admin,
      profileId: owner.id,
      taxYear,
      businessId: business.id,
      inventorySha256: inventoryRow.inventory_sha256,
    });
    if (!currentFacts) return errorResponse('The business has no complete, unambiguous positive qualified-tip claim and separately reported deduction facts to review.', 409);
    if (!await verifyActiveBusinessTipSourceBytes({
      admin,
      artifacts: sourceArtifacts.records,
      profileId: owner.id,
      ownerUserId: owner.user_id,
      taxYear,
      businessId: business.id,
      activeFormIds: currentFacts.activeFormIds,
    })) {
      return errorResponse('Every current business and active Form 1099 source must be unique, owner-linked, checksum-matched, and readable before eligibility review.', 409);
    }
    const matchingActivities = inventory.activities.filter((activity) => activity.kind === 'schedule_c'
      && activity.businessRecordId === business.id);
    if (matchingActivities.length !== 1 || matchingActivities[0]?.reportedTipIncomeCents !== currentFacts.reportedTipTotalCents) {
      return errorResponse('The exact business activity inventory must report the same tip-income total as the currently matched active Forms 1099.', 409);
    }

    const sourceArtifact = sourceResult.data;
    if (sourceArtifact?.source_record_table === 'tax_1099_forms'
      && !currentFacts.activeFormIds.includes(sourceArtifact.source_record_id)) {
      return errorResponse('The selected Form 1099 source is not part of the current active correction set for this business.', 409);
    }
    const sourceMatchesBusiness = sourceArtifact?.source_record_table === 'tax_businesses'
      && sourceArtifact.source_record_id === business.id
      && (sourceArtifact.source_kind === 'schedule_c' || sourceArtifact.source_kind === 'schedule1a_business_tips');
    let sourceMatchesLinkedForm = false;
    if (sourceArtifact?.source_record_table === 'tax_1099_forms'
      && (sourceArtifact.source_kind === '1099' || sourceArtifact.source_kind === 'schedule1a_business_tips')) {
      const { data: linkedForm, error: linkedFormError } = await admin.from('tax_1099_forms')
        .select('id,business_id,tax_profile_id,recipient').eq('id', sourceArtifact.source_record_id).maybeSingle();
      if (linkedFormError) throw linkedFormError;
      sourceMatchesLinkedForm = Boolean(linkedForm?.business_id === business.id
        && linkedForm.tax_profile_id === owner.id && linkedForm.recipient === payload.recipient);
    }
    if (!sourceArtifact || sourceArtifact.tax_profile_id !== owner.id || sourceArtifact.tax_year !== taxYear
      || sourceArtifact.evidence_status !== 'uploaded_needs_review'
      || sourceArtifact.created_by !== owner.user_id
      || (!sourceMatchesBusiness && !sourceMatchesLinkedForm)) {
      return errorResponse('A current owner-linked source for the exact business or one of its active Forms 1099 is required.', 409);
    }
    const { data: sourceDocument, error: sourceDocumentError } = await admin.from('documents')
      .select('id,user_id,storage_path,file_size,checksum_sha256').eq('id', sourceArtifact.document_id).maybeSingle();
    if (sourceDocumentError) throw sourceDocumentError;
    if (!sourceDocument || sourceDocument.user_id !== owner.user_id
      || sourceArtifact.sha256_at_link !== sourceDocument.checksum_sha256
      || !await verifyDocumentBytes(admin, sourceDocument as unknown as Row, sourceArtifact.sha256_at_link)) {
      return errorResponse('The eligibility source document is not current or its private bytes do not match the linked checksum.', 409);
    }

    const decision = assessPhase2BusinessTipEligibility({
      taxYear,
      occupationCode: payload.occupationCode,
      criteria: payload.criteria as Phase2BusinessTipEligibilityCriteria,
      netIncomeLimitCents: currentFacts.netIncomeLimitCents,
    });
    if (!decision.rulePackage || decision.rulePackage.version === '2024-not-applicable-v1'
      || decision.status === 'unsupported_tax_year' || decision.status === 'not_applicable') {
      return errorResponse('No applicable business-tip eligibility package exists for the requested tax year.', 422);
    }
    const { data: review, error: insertError } = await admin.from('tax_phase2_schedule1a_business_tip_eligibility_adjudications').insert({
      tax_profile_id: owner.id,
      tax_year: taxYear,
      business_id: business.id,
      inventory_attestation_id: inventoryRow.id,
      source_artifact_id: sourceArtifact.id,
      recipient: payload.recipient,
      business_tip_fact_sha256: currentFacts.digest,
      inventory_sha256: inventoryRow.inventory_sha256,
      source_document_sha256: sourceArtifact.sha256_at_link,
      source_page: payload.sourcePage,
      occupation_code: decision.occupationCode,
      criteria: payload.criteria as Database['public']['Tables']['tax_phase2_schedule1a_business_tip_eligibility_adjudications']['Insert']['criteria'],
      net_income_limit_cents: decision.netIncomeLimitCents,
      adjudication_status: decision.status,
      rule_package_version: decision.rulePackage.version,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_sequence,adjudication_status,created_at').single();
    if (insertError) throw insertError;
    return NextResponse.json({
      review: { id: review.id, sequence: review.review_sequence, status: review.adjudication_status, createdAt: review.created_at },
      netIncomeLimitCents: decision.netIncomeLimitCents,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
