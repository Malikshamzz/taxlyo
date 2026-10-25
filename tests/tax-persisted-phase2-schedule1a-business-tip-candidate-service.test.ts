import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import {
  phase2BusinessTipEligibilityFactDigest,
  assessPhase2BusinessTipEligibility,
  PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA,
} from '@/engines/tax/accuracy/phase2-business-tip-eligibility-contract';
import {
  phase2Schedule1ABusinessTipInventoryDigest,
  type Phase2Schedule1ABusinessTipInventoryPayloadV3,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-inventory-contract';
import { calculatePhase2Schedule1ABusinessTipWorksheet } from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-worksheet';
import type { Phase2Schedule1ABusinessTipReviewSummary } from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-review-contract';
import type { PersistedReturnSourceArtifactSnapshot } from '@/services/tax-engine/persisted-return-source-artifact-service';

const adapterState = vi.hoisted(() => ({
  rowsByTable: new Map<string, unknown[]>(),
  currentInventorySources: undefined as unknown,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({
  readPersistedRows: vi.fn(async (_client: unknown, table: string) => adapterState.rowsByTable.get(table) ?? []),
}));
vi.mock('@/services/tax-engine/phase2-business-tip-inventory-source-service', () => ({
  loadCurrentPhase2BusinessTipInventorySources: vi.fn(async () => adapterState.currentInventorySources),
}));
vi.mock('@/services/tax-engine/persisted-phase2-schedule1a-business-tip-review-service', () => ({
  loadPersistedPhase2Schedule1ABusinessTipReviewSummary: vi.fn(),
}));

import {
  assessPhase2BusinessTipInventoryTipCoverage,
  loadPersistedPhase2Schedule1ABusinessTipCandidateReview,
} from '@/services/tax-engine/persisted-phase2-schedule1a-business-tip-candidate-service';

const businessId = '00000000-0000-4000-8000-000000000201';
const scheduleCActivityId = '00000000-0000-4000-8000-000000000301';
const nonScheduleCActivityId = '00000000-0000-4000-8000-000000000302';
const profileId = '00000000-0000-4000-8000-000000000101';
const ownerId = '00000000-0000-4000-8000-000000000102';
const formId = '00000000-0000-4000-8000-000000000401';
const businessUpdatedAt = '2025-01-02T00:00:00.000Z';
const formUpdatedAt = '2025-01-03T00:00:00.000Z';
const eligibilityCriteria = Object.fromEntries(PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA.map(({ key }) => [key, true]));

function persistedAdapterFixture(input: {
  readonly tipCents?: number;
  readonly staleAdjudication?: boolean;
  readonly attestsCompleteInventory?: boolean;
  readonly nonScheduleCTips?: number | null;
  readonly downloadedBytes?: Buffer;
} = {}) {
  const tipCents = input.tipCents ?? 12_500;
  const documentBytes = Buffer.from('immutable owner source document');
  const documentSha = createHash('sha256').update(documentBytes).digest('hex');
  const activity = {
    activityId: scheduleCActivityId,
    kind: 'schedule_c' as const,
    businessRecordId: businessId,
    businessRecordUpdatedAt: businessUpdatedAt,
    activityName: 'Northside Food Cart',
    recipient: 'primary' as const,
    reportedTipIncomeCents: tipCents,
  };
  const inventory: Phase2Schedule1ABusinessTipInventoryPayloadV3 = {
    schemaVersion: 'business-tip-inventory-v3',
    activities: [
      activity,
      ...(input.nonScheduleCTips !== undefined ? [{
        activityId: nonScheduleCActivityId,
        kind: 'schedule_f' as const,
        businessRecordId: null,
        businessRecordUpdatedAt: null,
        activityName: 'Farm activity',
        recipient: 'primary' as const,
        reportedTipIncomeCents: input.nonScheduleCTips,
      }] : []),
    ],
    sourceRecordCrosswalk: [{
      sourceTable: 'tax_1099_forms',
      sourceRecordId: formId,
      sourceUpdatedAt: formUpdatedAt,
      disposition: 'represented',
      activityId: scheduleCActivityId,
      reason: null,
    }],
  };
  const inventorySha = phase2Schedule1ABusinessTipInventoryDigest({
    taxProfileId: profileId,
    taxYear: 2025,
    sourceDocumentSha256: documentSha,
    inventory,
  });
  if (!inventorySha) throw new Error('Fixture inventory digest could not be built.');
  const business = {
    id: businessId,
    tax_profile_id: profileId,
    tax_year: 2025,
    business_name: 'Northside Food Cart',
    recipient: 'primary',
    updated_at: businessUpdatedAt,
    phase2_schedule1a_schedule_c_line31_net_profit_cents: 3_000_000,
    phase2_schedule1a_deductible_self_employment_tax_cents: 140_000,
    phase2_schedule1a_self_employed_retirement_plan_deduction_cents: 200_000,
    phase2_schedule1a_se_health_insurance_deduction_cents: 100_000,
    phase2_schedule1a_other_allocable_excluding_named_cents: 0,
    phase2_schedule1a_other_allocable_deductions_cents: null,
  };
  const form = {
    id: formId,
    tax_profile_id: profileId,
    tax_year: 2025,
    business_id: businessId,
    form_type: '1099_nec',
    payer_name: 'Delivery Platform',
    recipient: 'primary',
    reporting_status: 'original',
    corrects_form_id: null,
    nec_box1_nonemployee_compensation_cents: 1_000_000,
    phase2_schedule1a_qualified_tips_cents: tipCents,
    updated_at: formUpdatedAt,
  };
  const sourceFact = {
    formId,
    formType: '1099_nec' as const,
    payerName: 'Delivery Platform',
    reportingStatus: 'original' as const,
    correctsFormId: null,
    grossAmountCents: 1_000_000,
    reportedTipAmountCents: tipCents,
  };
  const factDigest = phase2BusinessTipEligibilityFactDigest({
    taxProfileId: profileId,
    taxYear: 2025,
    businessId,
    recipient: 'primary',
    businessName: business.business_name,
    scheduleCLine31NetProfitCents: business.phase2_schedule1a_schedule_c_line31_net_profit_cents,
    deductibleSelfEmploymentTaxCents: business.phase2_schedule1a_deductible_self_employment_tax_cents,
    selfEmployedRetirementPlanDeductionCents: business.phase2_schedule1a_self_employed_retirement_plan_deduction_cents,
    selfEmployedHealthInsuranceDeductionCents: business.phase2_schedule1a_se_health_insurance_deduction_cents,
    otherAllocableDeductionsCents: business.phase2_schedule1a_other_allocable_excluding_named_cents,
    active1099Facts: [sourceFact],
    inventorySha256: inventorySha,
  });
  if (!factDigest) throw new Error('Fixture business-tip digest could not be built.');
  const worksheet = calculatePhase2Schedule1ABusinessTipWorksheet({
    taxYear: 2025,
    businesses: [{
      businessId,
      recipient: 'primary',
      businessSchedule: 'schedule_c',
      scheduleCLine31NetProfitCents: business.phase2_schedule1a_schedule_c_line31_net_profit_cents,
      allocableDeductions: {
        deductibleSelfEmploymentTaxCents: business.phase2_schedule1a_deductible_self_employment_tax_cents,
        selfEmployedRetirementPlanCents: business.phase2_schedule1a_self_employed_retirement_plan_deduction_cents,
        selfEmployedHealthInsuranceCents: business.phase2_schedule1a_se_health_insurance_deduction_cents,
        otherAllocableExcludingNamedCents: business.phase2_schedule1a_other_allocable_excluding_named_cents,
      },
      forms1099: [{ formId, formType: '1099_nec', reportedGrossCents: 1_000_000, reportedQualifiedTipsCents: tipCents }],
    }],
  });
  const netIncomeLimitCents = worksheet.businesses[0]?.netIncomeLimitCents;
  if (worksheet.status !== 'calculated' || netIncomeLimitCents === undefined) throw new Error('Fixture net-income limit could not be built.');
  const decision = assessPhase2BusinessTipEligibility({
    taxYear: 2025,
    occupationCode: '101',
    criteria: eligibilityCriteria as Parameters<typeof assessPhase2BusinessTipEligibility>[0]['criteria'],
    netIncomeLimitCents,
  });
  const sourceArtifactId = '00000000-0000-4000-8000-000000000501';
  const documentId = '00000000-0000-4000-8000-000000000601';
  const sourceKeys = [
    ['tax_businesses', businessId, 'schedule_c'],
    ['tax_businesses', businessId, 'schedule1a_business_tips'],
    ['tax_1099_forms', formId, '1099'],
    ['tax_1099_forms', formId, 'schedule1a_business_tips'],
  ] as const;
  const artifacts = sourceKeys.map(([table, recordId, kind], index) => ({
    id: index === 1 ? sourceArtifactId : `00000000-0000-4000-8000-${String(700 + index).padStart(12, '0')}`,
    tax_profile_id: profileId,
    tax_year: 2025,
    document_id: documentId,
    source_record_table: table,
    source_record_id: recordId,
    source_kind: kind,
    evidence_status: 'uploaded_needs_review',
    created_by: ownerId,
    sha256_at_link: documentSha,
    document_checksum_sha256: documentSha,
    document_owner_user_id: ownerId,
  }));
  const inventoryRowId = '00000000-0000-4000-8000-000000000801';
  const inventoryRow = {
    id: inventoryRowId,
    inventory_sequence: 1,
    tax_profile_id: profileId,
    tax_year: 2025,
    activity_inventory: inventory,
    inventory_sha256: inventorySha,
    source_document_id: documentId,
    source_document_sha256: documentSha,
    attests_complete_inventory: input.attestsCompleteInventory ?? true,
    created_by: ownerId,
  };
  const inventoryReview = {
    id: '00000000-0000-4000-8000-000000000802',
    review_sequence: 1,
    inventory_attestation_id: inventoryRowId,
    tax_profile_id: profileId,
    tax_year: 2025,
    inventory_sha256: inventorySha,
    observed_inventory_sha256: inventorySha,
    source_document_sha256: documentSha,
    review_outcome: 'reviewer_matches_source',
    reviewer_role: 'tax-reviewer',
    reviewed_by: '00000000-0000-4000-8000-000000000103',
  };
  const adjudication = {
    id: '00000000-0000-4000-8000-000000000803',
    review_sequence: 1,
    tax_profile_id: profileId,
    tax_year: 2025,
    business_id: businessId,
    inventory_attestation_id: inventoryRowId,
    source_artifact_id: sourceArtifactId,
    recipient: 'primary',
    business_tip_fact_sha256: input.staleAdjudication ? '0'.repeat(64) : factDigest,
    inventory_sha256: inventorySha,
    source_document_sha256: documentSha,
    occupation_code: '101',
    criteria: eligibilityCriteria,
    net_income_limit_cents: netIncomeLimitCents,
    adjudication_status: decision.status,
    rule_package_version: decision.rulePackage?.version,
    reviewer_role: 'tax-reviewer',
    reviewed_by: '00000000-0000-4000-8000-000000000103',
  };

  adapterState.rowsByTable.clear();
  adapterState.rowsByTable.set('tax_phase2_schedule1a_business_tip_inventory_attestations', [inventoryRow]);
  adapterState.rowsByTable.set('tax_phase2_schedule1a_business_tip_inventory_reviews', [inventoryReview]);
  adapterState.rowsByTable.set('tax_businesses', [business]);
  adapterState.rowsByTable.set('tax_1099_forms', [form]);
  adapterState.rowsByTable.set('tax_phase3_fact_intake_events', []);
  adapterState.rowsByTable.set('tax_phase2_schedule1a_business_tip_eligibility_adjudications', [adjudication]);
  adapterState.currentInventorySources = {
    scheduleCBusinesses: [{ id: businessId, businessName: business.business_name, recipient: 'primary', updatedAt: businessUpdatedAt }],
    businessProfiles: [],
    rentalProperties: [],
    informationReturns: [{
      id: formId,
      formType: '1099_nec',
      payerName: 'Delivery Platform',
      recipient: 'primary',
      reportingStatus: 'original',
      updatedAt: formUpdatedAt,
    }],
  };
  const sourceArtifacts: PersistedReturnSourceArtifactSnapshot = { loadStatus: 'loaded', records: artifacts, blockers: [] };
  const businessTipSourceReview: Phase2Schedule1ABusinessTipReviewSummary = {
    taxYear: 2025,
    status: 'reported_needs_review',
    loadStatus: 'loaded',
    requiredBusinessCount: 1,
    required1099Count: 1,
    requiredComparisonCount: 1,
    currentComparisonCount: 1,
    currentMatchCount: 1,
    currentConflictCount: 0,
    currentUnreconciledCount: 0,
    staleComparisonCount: 0,
    completeCurrentMatchSet: true,
    allReportedTipAmountsAreZero: tipCents === 0,
    hasPositiveTipClaim: tipCents > 0,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: [],
  };
  const document = {
    id: documentId,
    user_id: ownerId,
    storage_path: 'owner/source.pdf',
    file_size: documentBytes.length,
    checksum_sha256: documentSha,
  };
  const supabase = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: document, error: null }) }) }) }),
    storage: { from: () => ({ download: async () => ({ data: new Blob([(input.downloadedBytes ?? documentBytes).toString('utf8')]), error: null }) }) },
  } as unknown as Parameters<typeof loadPersistedPhase2Schedule1ABusinessTipCandidateReview>[0]['supabase'];
  return { supabase, sourceArtifacts, businessTipSourceReview };
}

function inventory(input: {
  readonly scheduleCTips?: number | null;
  readonly nonScheduleCKind?: 'schedule_e_rental' | 'schedule_f' | 'other_business_activity';
  readonly nonScheduleCTips?: number | null;
  readonly nonScheduleCRecipient?: 'primary' | 'spouse' | 'unresolved';
} = {}): Phase2Schedule1ABusinessTipInventoryPayloadV3 {
  return {
    schemaVersion: 'business-tip-inventory-v3',
    activities: [
      {
        activityId: scheduleCActivityId,
        kind: 'schedule_c',
        businessRecordId: businessId,
        businessRecordUpdatedAt: '2025-01-02T00:00:00.000Z',
        activityName: 'Northside Food Cart',
        recipient: 'primary',
        reportedTipIncomeCents: input.scheduleCTips === undefined ? 12_500 : input.scheduleCTips,
      },
      ...(input.nonScheduleCKind ? [{
        activityId: nonScheduleCActivityId,
        kind: input.nonScheduleCKind,
        businessRecordId: null,
        businessRecordUpdatedAt: null,
        activityName: 'Rental / other activity',
        recipient: input.nonScheduleCRecipient ?? 'primary',
        reportedTipIncomeCents: input.nonScheduleCTips === undefined ? 0 : input.nonScheduleCTips,
      }] : []),
    ],
    sourceRecordCrosswalk: [],
  };
}

describe('persisted 2025 Schedule 1-A business-tip candidate service', () => {
  it('allows only a complete Schedule C tip map and explicit zero for other activities', () => {
    const result = assessPhase2BusinessTipInventoryTipCoverage({
      inventory: inventory({ nonScheduleCKind: 'schedule_e_rental' }),
      currentScheduleCBusinessIds: [businessId],
      reportedTipTotalsByBusiness: new Map([[businessId, 12_500]]),
    });
    expect(result).toEqual({ complete: true, blockers: [] });
  });

  it('blocks missing, null, stale, or mismatched Schedule C activity facts', () => {
    const cases: { readonly savedTips: number | null; readonly currentTips?: number; readonly businessIds?: readonly string[] }[] = [
      { savedTips: 12_500, currentTips: undefined },
      { savedTips: null, currentTips: 12_500 },
      { savedTips: 12_499, currentTips: 12_500 },
      { savedTips: 12_500, currentTips: 12_500, businessIds: [businessId, '00000000-0000-4000-8000-000000000202'] },
    ];
    for (const input of cases) {
      const result = assessPhase2BusinessTipInventoryTipCoverage({
        inventory: inventory({ scheduleCTips: input.savedTips }),
        currentScheduleCBusinessIds: input.businessIds ?? [businessId],
        reportedTipTotalsByBusiness: new Map<string, number>(input.currentTips === undefined ? [] : [[businessId, input.currentTips]]),
      });
      expect(result.complete).toBe(false);
      expect(result.blockers.length).toBeGreaterThan(0);
    }
  });

  it('blocks positive, unresolved, or owner-unresolved non-Schedule-C tip activities', () => {
    for (const activity of [
      { nonScheduleCKind: 'schedule_e_rental' as const, nonScheduleCTips: 1 },
      { nonScheduleCKind: 'schedule_f' as const, nonScheduleCTips: null },
      { nonScheduleCKind: 'other_business_activity' as const, nonScheduleCRecipient: 'unresolved' as const },
    ]) {
      const result = assessPhase2BusinessTipInventoryTipCoverage({
        inventory: inventory(activity),
        currentScheduleCBusinessIds: [businessId],
        reportedTipTotalsByBusiness: new Map([[businessId, 12_500]]),
      });
      expect(result.complete).toBe(false);
      expect(result.blockers.join(' ')).toContain('non-Schedule-C activity');
    }
  });

  it('keeps 2024 not applicable and 2026 draft-only without querying persisted data', async () => {
    const supabase = {} as Parameters<typeof loadPersistedPhase2Schedule1ABusinessTipCandidateReview>[0]['supabase'];
    const base = { supabase, taxProfileId: 'profile', ownerUserId: 'owner' };
    const taxYear2024 = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({ ...base, taxYear: 2024 });
    const taxYear2026 = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({ ...base, taxYear: 2026 });
    expect(taxYear2024.status).toBe('not_applicable');
    expect(taxYear2024.candidateEvidence).toBeNull();
    expect(taxYear2026.status).toBe('draft_only');
    expect(taxYear2026.candidateEvidence).toBeNull();
  });

  it('builds candidate evidence from a complete current inventory and eligible business adjudication', async () => {
    const fixture = persistedAdapterFixture();
    const result = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({
      ...fixture,
      taxProfileId: profileId,
      ownerUserId: ownerId,
      taxYear: 2025,
    });
    expect(result).toMatchObject({
      status: 'candidate_ready',
      calculationPermitted: false,
      verifiedFactCount: 0,
      currentPositiveBusinessCount: 1,
      currentAdjudicatedBusinessCount: 1,
    });
    expect(result.candidateEvidence?.businesses).toEqual([{
      businessId,
      reviewStatus: 'eligible_candidate',
      adjudicationCurrent: true,
      reportedQualifiedTipsCents: 12_500,
      netIncomeLimitCents: 2_560_000,
    }]);
  });

  it('fails closed for stale adjudications, incomplete owner attestations, and changed source bytes', async () => {
    const staleAdjudication = persistedAdapterFixture({ staleAdjudication: true });
    const stale = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({
      ...staleAdjudication, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(stale.status).toBe('needs_review');
    expect(stale.candidateEvidence).toBeNull();
    expect(stale.blockers.join(' ')).toContain('no current independent eligibility adjudication');

    const incompleteInventory = persistedAdapterFixture({ attestsCompleteInventory: false });
    const incomplete = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({
      ...incompleteInventory, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(incomplete.status).toBe('needs_review');
    expect(incomplete.candidateEvidence).toBeNull();

    const changedDocument = persistedAdapterFixture({ downloadedBytes: Buffer.from('changed source bytes') });
    const changed = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({
      ...changedDocument, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(changed.status).toBe('needs_review');
    expect(changed.candidateEvidence).toBeNull();
    expect(changed.blockers.join(' ')).toContain('private bytes differ');
  });

  it('requires an explicitly matched zero for each business and blocks unsupported positive Schedule F tips', async () => {
    const zero = persistedAdapterFixture({ tipCents: 0 });
    const zeroResult = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({
      ...zero, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(zeroResult.status).toBe('all_zero');
    expect(zeroResult.candidateEvidence).toBeNull();

    const scheduleF = persistedAdapterFixture({ nonScheduleCTips: 1 });
    const unsupported = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({
      ...scheduleF, taxProfileId: profileId, ownerUserId: ownerId, taxYear: 2025,
    });
    expect(unsupported.status).toBe('needs_review');
    expect(unsupported.candidateEvidence).toBeNull();
    expect(unsupported.blockers.join(' ')).toContain('non-Schedule-C activity');
  });
});
