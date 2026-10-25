import { describe, expect, it, vi } from 'vitest';
import {
  PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS,
  PHASE2_SCHEDULE1A_1099_GROSS_FIELDS,
  phase2Schedule1ABusinessTipValueDigest,
  type Phase2Schedule1ABusinessTipSourceField,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-review-contract';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2Schedule1ABusinessTipReviewSummary } from '@/services/tax-engine/persisted-phase2-schedule1a-business-tip-review-service';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const businessId = '00000000-0000-4000-8000-000000000201';
const formId = '00000000-0000-4000-8000-000000000202';
const checksums = {
  schedule_c: 'a'.repeat(64),
  schedule1a_business_tips: 'b'.repeat(64),
  '1099': 'c'.repeat(64),
} as const;

interface ArtifactInput {
  readonly id: string;
  readonly profileId: string;
  readonly year: number;
  readonly table: 'tax_businesses' | 'tax_1099_forms';
  readonly recordId: string;
  readonly kind: keyof typeof checksums;
}

function artifact(input: ArtifactInput) {
  const checksum = checksums[input.kind];
  return {
    id: input.id,
    tax_profile_id: input.profileId,
    tax_year: input.year,
    source_record_table: input.table,
    source_record_id: input.recordId,
    source_kind: input.kind,
    evidence_status: 'uploaded_needs_review',
    created_by: ownerId,
    document_owner_user_id: ownerId,
    sha256_at_link: checksum,
    document_checksum_sha256: checksum,
  };
}

function fixture(year: 2025 | 2026) {
  const business = {
    id: businessId,
    tax_profile_id: profileId,
    tax_year: year,
    business_name: 'Sunrise Consulting',
    recipient: 'primary',
    phase2_schedule1a_schedule_c_line31_net_profit_cents: 1_000_000,
    phase2_schedule1a_deductible_self_employment_tax_cents: 0,
    phase2_schedule1a_self_employed_retirement_plan_deduction_cents: 0,
    phase2_schedule1a_se_health_insurance_deduction_cents: 0,
    phase2_schedule1a_other_allocable_excluding_named_cents: 0,
    phase2_schedule1a_other_allocable_deductions_cents: null,
  };
  const formType = '1099_nec' as const;
  const tipField: Phase2Schedule1ABusinessTipSourceField = year === 2025
    ? 'phase2_schedule1a_qualified_tips_cents'
    : PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS[formType];
  const grossField = PHASE2_SCHEDULE1A_1099_GROSS_FIELDS[formType];
  const form = {
    id: formId,
    tax_profile_id: profileId,
    business_id: businessId,
    form_type: formType,
    payer_name: 'Acme Platform Inc.',
    recipient: 'primary',
    reporting_status: 'original',
    corrects_form_id: null,
    [grossField]: 200_000,
    [tipField]: 0,
  };
  const artifacts = [
    artifact({ id: '00000000-0000-4000-8000-000000000301', profileId, year, table: 'tax_businesses', recordId: businessId, kind: 'schedule_c' }),
    artifact({ id: '00000000-0000-4000-8000-000000000302', profileId, year, table: 'tax_businesses', recordId: businessId, kind: 'schedule1a_business_tips' }),
    artifact({ id: '00000000-0000-4000-8000-000000000303', profileId, year, table: 'tax_1099_forms', recordId: formId, kind: '1099' }),
    ...(year === 2025 ? [artifact({ id: '00000000-0000-4000-8000-000000000304', profileId, year, table: 'tax_1099_forms', recordId: formId, kind: 'schedule1a_business_tips' })] : []),
  ];
  const comparisons: {
    readonly table: 'tax_businesses' | 'tax_1099_forms';
    readonly recordId: string;
    readonly field: Phase2Schedule1ABusinessTipSourceField;
    readonly value: unknown;
    readonly kind: keyof typeof checksums;
  }[] = [
    { table: 'tax_businesses', recordId: businessId, field: 'business_name', value: business.business_name, kind: 'schedule_c' },
    { table: 'tax_businesses', recordId: businessId, field: 'recipient', value: business.recipient, kind: 'schedule_c' },
    { table: 'tax_businesses', recordId: businessId, field: 'phase2_schedule1a_schedule_c_line31_net_profit_cents', value: business.phase2_schedule1a_schedule_c_line31_net_profit_cents, kind: 'schedule_c' },
    { table: 'tax_businesses', recordId: businessId, field: 'phase2_schedule1a_deductible_self_employment_tax_cents', value: 0, kind: 'schedule1a_business_tips' },
    { table: 'tax_businesses', recordId: businessId, field: 'phase2_schedule1a_self_employed_retirement_plan_deduction_cents', value: 0, kind: 'schedule1a_business_tips' },
    { table: 'tax_businesses', recordId: businessId, field: 'phase2_schedule1a_se_health_insurance_deduction_cents', value: 0, kind: 'schedule1a_business_tips' },
    { table: 'tax_businesses', recordId: businessId, field: 'phase2_schedule1a_other_allocable_excluding_named_cents', value: 0, kind: 'schedule1a_business_tips' },
    { table: 'tax_1099_forms', recordId: formId, field: 'payer_name', value: form.payer_name, kind: '1099' },
    { table: 'tax_1099_forms', recordId: formId, field: 'form_type', value: form.form_type, kind: '1099' },
    { table: 'tax_1099_forms', recordId: formId, field: 'recipient', value: form.recipient, kind: '1099' },
    { table: 'tax_1099_forms', recordId: formId, field: 'reporting_status', value: form.reporting_status, kind: '1099' },
    { table: 'tax_1099_forms', recordId: formId, field: grossField, value: 200_000, kind: '1099' },
    { table: 'tax_1099_forms', recordId: formId, field: tipField, value: 0, kind: year === 2025 ? 'schedule1a_business_tips' : '1099' },
  ];
  const sourceFor = (table: string, recordId: string, kind: string) => artifacts.find((source) =>
    source.source_record_table === table && source.source_record_id === recordId && source.source_kind === kind,
  );
  const reviews = comparisons.map((comparison, index) => {
    const source = sourceFor(comparison.table, comparison.recordId, comparison.kind)!;
    const digest = phase2Schedule1ABusinessTipValueDigest({
      taxProfileId: profileId,
      taxYear: year,
      sourceRecordTable: comparison.table,
      sourceRecordId: comparison.recordId,
      recipient: 'primary',
      sourceField: comparison.field,
      value: comparison.value,
    })!;
    return {
      id: `00000000-0000-4000-8000-${String(index + 401).padStart(12, '0')}`,
      review_sequence: index + 1,
      tax_profile_id: profileId,
      tax_year: year,
      source_record_table: comparison.table,
      source_record_id: comparison.recordId,
      source_artifact_id: source.id,
      recipient: 'primary',
      source_field: comparison.field,
      reported_value_sha256: digest,
      observed_value_sha256: digest,
      source_document_sha256: checksums[comparison.kind],
      review_outcome: 'reviewer_matches_source',
      reviewer_role: 'tax-reviewer',
      reviewed_by: reviewerId,
    };
  });
  return { business, form, artifacts, reviews };
}

function load(input: {
  readonly year?: 2025 | 2026;
  readonly business?: Record<string, unknown>;
  readonly form?: Record<string, unknown>;
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly reviews?: readonly Record<string, unknown>[];
} = {}) {
  const year = input.year ?? 2025;
  const baseline = fixture(year);
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_businesses: [input.business ?? baseline.business],
    tax_1099_forms: [input.form ?? baseline.form],
    tax_phase3_fact_intake_events: [],
    tax_phase2_schedule1a_business_tip_independent_reviews: input.reviews ?? baseline.reviews,
  });
  return {
    queries,
    promise: loadPersistedPhase2Schedule1ABusinessTipReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: year,
      ownerUserId: ownerId,
      sourceArtifacts: { loadStatus: 'loaded', records: input.artifacts ?? baseline.artifacts, blockers: [] },
    }),
  };
}

describe('persisted Schedule 1-A business-tip source comparisons', () => {
  it('requires current source matches for every business and active 1099 field, including explicit zero', async () => {
    const { promise, queries } = load();
    const summary = await promise;
    expect(summary).toMatchObject({
      taxYear: 2025,
      status: 'reported_needs_review',
      loadStatus: 'loaded',
      requiredBusinessCount: 1,
      required1099Count: 1,
      requiredComparisonCount: 13,
      currentComparisonCount: 13,
      currentMatchCount: 13,
      completeCurrentMatchSet: true,
      allReportedTipAmountsAreZero: true,
      hasPositiveTipClaim: false,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers.join(' ')).toContain('does not calculate the qualified-tip net-income worksheet');
    expect(summary.blockers.join(' ')).toContain('does not prove that all Schedule C, Schedule E, or Schedule F activities');
    expect(queries.map((query) => query.table)).toContain('tax_phase3_fact_intake_events');
    expect(JSON.stringify(summary)).not.toContain(checksums.schedule_c);
  });

  it('does not treat missing facts as zero and invalidates changed reported values', async () => {
    const baseline = fixture(2025);
    const missingDeduction = await load({
      business: { ...baseline.business, phase2_schedule1a_deductible_self_employment_tax_cents: null },
    }).promise;
    expect(missingDeduction.completeCurrentMatchSet).toBe(false);
    expect(missingDeduction.blockers.join(' ')).toContain('allocable deductible self-employment tax is missing, malformed, or unsafe');

    const legacyCombinedDeduction = await load({
      business: { ...baseline.business, phase2_schedule1a_other_allocable_deductions_cents: 250_000 },
    }).promise;
    expect(legacyCombinedDeduction.completeCurrentMatchSet).toBe(false);
    expect(legacyCombinedDeduction.blockers.join(' ')).toContain('legacy combined allocable-deductions amount');

    const changedLine31 = await load({
      business: { ...baseline.business, phase2_schedule1a_schedule_c_line31_net_profit_cents: 1_100_000 },
    }).promise;
    expect(changedLine31.staleComparisonCount).toBe(1);
    expect(changedLine31.completeCurrentMatchSet).toBe(false);
  });

  it('treats corrected 1099 chains with unreviewed correction relationships as unresolved', async () => {
    const baseline = fixture(2025);
    const replacementId = '00000000-0000-4000-8000-000000000203';
    const replacement = {
      ...baseline.form,
      id: replacementId,
      reporting_status: 'corrected_replacement',
      corrects_form_id: formId,
    };
    const summary = await load({ form: replacement }).promise;
    expect(summary.completeCurrentMatchSet).toBe(false);
    expect(summary.blockers.join(' ')).toContain('corrects-form relationship is not independently source-reviewed');
  });

  it('keeps 2026 draft-only with calculation and verified-fact outputs disabled', async () => {
    const summary = await load({ year: 2026 }).promise;
    expect(summary).toMatchObject({
      taxYear: 2026,
      status: 'reported_needs_review',
      completeCurrentMatchSet: true,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers.join(' ')).toContain('2026 Schedule 1-A and related Form 1099 boxes remain draft-only');
  });

  it('marks 2024 Schedule 1-A business-tip review not applicable', async () => {
    const summary = await loadPersistedPhase2Schedule1ABusinessTipReviewSummary({
      supabase: {} as never,
      taxProfileId: profileId,
      taxYear: 2024,
      ownerUserId: ownerId,
    });
    expect(summary).toMatchObject({
      taxYear: 2024,
      status: 'not_applicable',
      loadStatus: 'loaded',
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
  });
});
