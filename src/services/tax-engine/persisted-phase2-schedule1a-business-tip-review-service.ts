import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PHASE2_SCHEDULE1A_1099_COMMON_FIELDS,
  PHASE2_SCHEDULE1A_1099_GROSS_FIELDS,
  PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS,
  emptyPhase2Schedule1ABusinessTipReviewSummary,
  phase2Schedule1ABusinessTipValueDigest,
  type Phase2Schedule1ABusinessTipReviewSummary,
  type Phase2Schedule1ABusinessTipSourceField,
  type Phase2Schedule1ABusinessTipSourceTable,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-review-contract';
import { resolve1099Forms } from '@/engines/tax/accuracy/1099-correction-integrity';
import type { Database } from '@/types/database';
import { readPersistedRows } from './persisted-row-pagination';
import {
  loadPersistedReturnSourceArtifacts,
  type PersistedReturnSourceArtifactSnapshot,
} from './persisted-return-source-artifact-service';

type Row = Record<string, unknown>;

interface RequiredComparison {
  readonly table: Phase2Schedule1ABusinessTipSourceTable;
  readonly recordId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly field: Phase2Schedule1ABusinessTipSourceField;
  readonly value: unknown;
  readonly sourceKind: 'schedule_c' | '1099' | 'schedule1a_business_tips';
}

function safeCents(value: unknown, signed = false): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^-?\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && (signed || parsed >= 0) ? parsed : null;
}

function validSourceArtifact(row: Row, input: {
  readonly profileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly table: string;
  readonly recordId: string;
  readonly sourceKind: string;
}): boolean {
  return row.tax_profile_id === input.profileId
    && Number(row.tax_year) === input.taxYear
    && row.source_record_table === input.table
    && row.source_record_id === input.recordId
    && row.source_kind === input.sourceKind
    && row.evidence_status === 'uploaded_needs_review'
    && row.created_by === input.ownerUserId
    && typeof row.id === 'string'
    && typeof row.sha256_at_link === 'string'
    && /^[0-9a-f]{64}$/.test(row.sha256_at_link)
    && row.sha256_at_link === row.document_checksum_sha256
    && row.document_owner_user_id === input.ownerUserId;
}

function artifactKey(table: string, recordId: string, kind: string): string {
  return `${table}:${recordId}:${kind}`;
}

function comparisonKey(table: string, recordId: string, field: string): string {
  return `${table}:${recordId}:${field}`;
}

function reviewSequence(value: unknown): bigint | null {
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

function unavailable(taxYear: number, blockers: readonly string[] = []): Phase2Schedule1ABusinessTipReviewSummary {
  const empty = emptyPhase2Schedule1ABusinessTipReviewSummary(
    taxYear,
    'unavailable',
    ['Persisted Schedule 1-A business-tip facts or independent source comparisons could not be securely loaded.', ...blockers],
  );
  return { ...empty, loadStatus: 'unavailable' };
}

function currentRows(
  rows: readonly Row[],
  intakeEvents: readonly Row[],
  table: string,
): Row[] {
  const supersededIds = new Set(intakeEvents.flatMap((event) =>
    event.supersedes_source_record_table === table && typeof event.supersedes_source_record_id === 'string'
      ? [event.supersedes_source_record_id]
      : [],
  ));
  return rows.filter((row) => typeof row.id === 'string' && !supersededIds.has(row.id));
}

function appendComparison(
  required: RequiredComparison[],
  table: Phase2Schedule1ABusinessTipSourceTable,
  row: Row,
  recipient: 'primary' | 'spouse',
  field: Phase2Schedule1ABusinessTipSourceField,
  value: unknown,
  sourceKind: RequiredComparison['sourceKind'],
  label: string,
  blockers: string[],
): void {
  if (!row.id || value === null || value === undefined
    || phase2Schedule1ABusinessTipValueDigest({
      taxProfileId: String(row.tax_profile_id ?? ''),
      taxYear: Number(row.tax_year ?? 0),
      sourceRecordTable: table,
      sourceRecordId: String(row.id),
      recipient,
      sourceField: field,
      value,
    }) === null) {
    blockers.push(`${label} is missing, malformed, or unsafe; report zero explicitly when zero is the source amount.`);
    return;
  }
  required.push({ table, recordId: row.id as string, recipient, field, value, sourceKind });
}

/**
 * Revalidates owner/year-scoped Schedule 1-A business-tip source comparisons.
 * The summary intentionally exposes no reported or observed tip amounts and
 * never authorizes a calculation.
 */
export async function loadPersistedPhase2Schedule1ABusinessTipReviewSummary(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly ownerUserId: string;
  readonly sourceArtifacts?: PersistedReturnSourceArtifactSnapshot;
}): Promise<Phase2Schedule1ABusinessTipReviewSummary> {
  if (input.taxYear === 2024) {
    return emptyPhase2Schedule1ABusinessTipReviewSummary(2024, 'not_applicable', [
      'The section 224 qualified-tip deduction and Schedule 1-A are not applicable to 2024.',
    ]);
  }
  if (input.taxYear !== 2025 && input.taxYear !== 2026) {
    return unavailable(input.taxYear, ['The selected year is outside the Schedule 1-A business-tip review contract.']);
  }

  const artifacts = input.sourceArtifacts ?? await loadPersistedReturnSourceArtifacts(
    input.supabase,
    input.taxProfileId,
    input.taxYear,
    input.ownerUserId,
  );
  if (artifacts.loadStatus !== 'loaded') return unavailable(input.taxYear, artifacts.blockers);

  try {
    const [businessRows, formRows, intakeEvents, reviewRows] = await Promise.all([
      readPersistedRows(input.supabase, 'tax_businesses',
        'id,tax_profile_id,tax_year,business_name,recipient,phase2_schedule1a_schedule_c_line31_net_profit_cents,phase2_schedule1a_deductible_self_employment_tax_cents,phase2_schedule1a_self_employed_retirement_plan_deduction_cents,phase2_schedule1a_se_health_insurance_deduction_cents,phase2_schedule1a_other_allocable_excluding_named_cents,phase2_schedule1a_other_allocable_deductions_cents',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }, { column: 'tax_year', operator: 'eq', value: input.taxYear }]),
      readPersistedRows(input.supabase, 'tax_1099_forms',
        'id,tax_profile_id,business_id,form_type,payer_name,recipient,reporting_status,corrects_form_id,nec_box1_nonemployee_compensation_cents,misc_box3_other_income_cents,k_box1a_gross_amount_cents,phase2_schedule1a_qualified_tips_cents,nec_box1b_qualified_tips_cents,misc_box13a_qualified_tips_cents,k_box1c_qualified_tips_cents',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }]),
      readPersistedRows(input.supabase, 'tax_phase3_fact_intake_events',
        'source_record_table,source_record_id,supersedes_source_record_table,supersedes_source_record_id',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }, { column: 'tax_year', operator: 'eq', value: input.taxYear }]),
      readPersistedRows(input.supabase, 'tax_phase2_schedule1a_business_tip_independent_reviews',
        'id,review_sequence,tax_profile_id,tax_year,source_record_table,source_record_id,source_artifact_id,recipient,source_field,reported_value_sha256,observed_value_sha256,source_document_sha256,review_outcome,reviewer_role,reviewed_by',
        [{ column: 'tax_profile_id', operator: 'eq', value: input.taxProfileId }, { column: 'tax_year', operator: 'eq', value: input.taxYear }],
        { orderColumn: 'review_sequence' }),
    ]);

    const businesses = currentRows(businessRows, intakeEvents, 'tax_businesses');
    const forms = currentRows(formRows, intakeEvents, 'tax_1099_forms')
      .filter((row) => Number(row.tax_year ?? input.taxYear) === input.taxYear);
    const blockers: string[] = [];
    if (businesses.length === 0) {
      return {
        ...emptyPhase2Schedule1ABusinessTipReviewSummary(input.taxYear, 'not_reported', [
          'No Schedule C business-tip workpaper rows are reported; an absent business row is not an explicit zero review.',
          'The persisted business model does not establish completeness for Schedule E or Schedule F businesses.',
        ]),
        requiredBusinessCount: 0,
        required1099Count: 0,
        requiredComparisonCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
      };
    }

    const comparisons: RequiredComparison[] = [];
    const required1099 = new Set<string>();
    const reportedTips: number[] = [];
    const seenBusinessIds = new Set<string>();
    const seenFormIds = new Set<string>();

    for (const business of businesses) {
      const businessId = typeof business.id === 'string' ? business.id : '';
      const recipient = business.recipient === 'primary' || business.recipient === 'spouse' ? business.recipient : null;
      if (!businessId || seenBusinessIds.has(businessId) || business.tax_profile_id !== input.taxProfileId
        || Number(business.tax_year) !== input.taxYear) {
        blockers.push('A persisted business row has an invalid, duplicate, or out-of-scope identity.');
        continue;
      }
      seenBusinessIds.add(businessId);
      if (!recipient) {
        blockers.push(`Business ${businessId} has no resolved taxpayer or spouse recipient.`);
        continue;
      }

      if (business.phase2_schedule1a_other_allocable_deductions_cents !== null
        && business.phase2_schedule1a_other_allocable_deductions_cents !== undefined) {
        blockers.push(`Business ${businessId} still has a legacy combined allocable-deductions amount. Submit a corrected business fact with separately reported deduction components before source review can be complete.`);
      }

      appendComparison(comparisons, 'tax_businesses', business, recipient, 'business_name', business.business_name,
        'schedule_c', `Business ${businessId} name`, blockers);
      appendComparison(comparisons, 'tax_businesses', business, recipient, 'recipient', recipient,
        'schedule_c', `Business ${businessId} recipient`, blockers);
      appendComparison(comparisons, 'tax_businesses', business, recipient,
        'phase2_schedule1a_schedule_c_line31_net_profit_cents', business.phase2_schedule1a_schedule_c_line31_net_profit_cents,
        'schedule_c', `Business ${businessId} Schedule C line 31`, blockers);
      appendComparison(comparisons, 'tax_businesses', business, recipient,
        'phase2_schedule1a_deductible_self_employment_tax_cents', business.phase2_schedule1a_deductible_self_employment_tax_cents,
        'schedule1a_business_tips', `Business ${businessId} allocable deductible self-employment tax`, blockers);
      appendComparison(comparisons, 'tax_businesses', business, recipient,
        'phase2_schedule1a_self_employed_retirement_plan_deduction_cents', business.phase2_schedule1a_self_employed_retirement_plan_deduction_cents,
        'schedule1a_business_tips', `Business ${businessId} allocable self-employed retirement-plan deduction`, blockers);
      appendComparison(comparisons, 'tax_businesses', business, recipient,
        'phase2_schedule1a_se_health_insurance_deduction_cents', business.phase2_schedule1a_se_health_insurance_deduction_cents,
        'schedule1a_business_tips', `Business ${businessId} allocable self-employed health-insurance deduction`, blockers);
      appendComparison(comparisons, 'tax_businesses', business, recipient,
        'phase2_schedule1a_other_allocable_excluding_named_cents', business.phase2_schedule1a_other_allocable_excluding_named_cents,
        'schedule1a_business_tips', `Business ${businessId} other allocable deductions excluding separately listed amounts`, blockers);
      const businessForms: Row[] = forms.filter((form) => form.business_id === businessId)
        .map((form): Row => ({ ...form, tax_year: input.taxYear }));
      if (businessForms.length === 0) {
        blockers.push(`Business ${businessId} has no linked Form 1099 source row; an absent source row is not a reviewed zero.`);
        continue;
      }
      const byType = new Map<string, Row[]>();
      for (const form of businessForms) {
        const formType = typeof form.form_type === 'string' ? form.form_type : '';
        const rows = byType.get(formType) ?? [];
        rows.push(form);
        byType.set(formType, rows);
      }
      const activeForms: Row[] = [];
      for (const [formType, relatedForms] of byType) {
        const type: 'Form 1099-NEC' | 'Form 1099-MISC' | 'Form 1099-K' | null = formType === '1099_nec' ? 'Form 1099-NEC'
          : formType === '1099_misc' ? 'Form 1099-MISC'
            : formType === '1099_k' ? 'Form 1099-K' : null;
        if (!type) {
          blockers.push(`Business ${businessId} contains an unsupported Form 1099 type.`);
          continue;
        }
        const correctionBlockers: string[] = [];
        const correctionWarnings: string[] = [];
        const correctionResolvedForms = resolve1099Forms(relatedForms.map((form) => ({
          ...form,
          id: String(form.id ?? ''),
          recipient: form.recipient as 'primary' | 'spouse',
          reportingStatus: form.reporting_status as 'original' | 'corrected_replacement' | 'duplicate_disputed',
          correctsFormId: typeof form.corrects_form_id === 'string' ? form.corrects_form_id : undefined,
        })), type, correctionBlockers, correctionWarnings);
        activeForms.push(...correctionResolvedForms);
        blockers.push(...correctionBlockers.map((message) => `Business ${businessId}: ${message}`));
        if (correctionWarnings.length > 0) {
          blockers.push(`Business ${businessId} has a disputed or duplicate Form 1099 that prevents a complete business-tip source review.`);
        }
        if (relatedForms.some((form) => form.reporting_status === 'corrected_replacement')) {
          blockers.push(`Business ${businessId} has a corrected Form 1099 whose corrects-form relationship is not independently source-reviewed.`);
        }
      }
      if (activeForms.length === 0) {
        blockers.push(`Business ${businessId} has no unambiguous active Form 1099 after correction resolution.`);
        continue;
      }
      for (const form of activeForms) {
        const formId = typeof form.id === 'string' ? form.id : '';
        if (!formId || seenFormIds.has(formId) || form.tax_profile_id !== input.taxProfileId
          || form.business_id !== businessId || (form.recipient !== 'primary' && form.recipient !== 'spouse')) {
          blockers.push(`A Form 1099 row for business ${businessId} has invalid, duplicate, or out-of-scope identity.`);
          continue;
        }
        seenFormIds.add(formId);
        required1099.add(formId);
        if (form.recipient !== recipient) {
          blockers.push(`Form 1099 ${formId} recipient does not match its Schedule C business recipient.`);
          continue;
        }

        for (const field of PHASE2_SCHEDULE1A_1099_COMMON_FIELDS) {
          appendComparison(comparisons, 'tax_1099_forms', form, recipient, field, form[field],
            '1099', `Form 1099 ${formId} ${field}`, blockers);
        }
        const formType = form.form_type as keyof typeof PHASE2_SCHEDULE1A_1099_GROSS_FIELDS;
        const grossField = PHASE2_SCHEDULE1A_1099_GROSS_FIELDS[formType];
        if (!grossField) {
          blockers.push(`Form 1099 ${formId} has an unsupported form type.`);
          continue;
        }
        const grossAmount = safeCents(form[grossField]);
        appendComparison(comparisons, 'tax_1099_forms', form, recipient, grossField, form[grossField],
          '1099', `Form 1099 ${formId} reported amount`, blockers);
        let tipField: Phase2Schedule1ABusinessTipSourceField;
        let tipSourceKind: RequiredComparison['sourceKind'];
        if (input.taxYear === 2025) {
          tipField = 'phase2_schedule1a_qualified_tips_cents';
          tipSourceKind = 'schedule1a_business_tips';
        } else {
          tipField = PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS[formType];
          tipSourceKind = '1099';
        }
        const tipAmount = safeCents(form[tipField]);
        appendComparison(comparisons, 'tax_1099_forms', form, recipient, tipField, form[tipField],
          tipSourceKind, `Form 1099 ${formId} qualified-tip amount`, blockers);
        if (grossAmount !== null && tipAmount !== null && tipAmount > grossAmount) {
          blockers.push(`Form 1099 ${formId} qualified-tip amount exceeds the source form's corresponding gross amount.`);
        }
        if (tipAmount !== null) reportedTips.push(tipAmount);
      }
    }

    const artifactsByKey = new Map<string, Row[]>();
    for (const artifact of artifacts.records) {
      const table = typeof artifact.source_record_table === 'string' ? artifact.source_record_table : '';
      const recordId = typeof artifact.source_record_id === 'string' ? artifact.source_record_id : '';
      const sourceKind = typeof artifact.source_kind === 'string' ? artifact.source_kind : '';
      if (!table || !recordId || !sourceKind) continue;
      const key = artifactKey(table, recordId, sourceKind);
      const rows = artifactsByKey.get(key) ?? [];
      rows.push(artifact);
      artifactsByKey.set(key, rows);
    }

    const sourceForComparison = new Map<string, Row>();
    for (const comparison of comparisons) {
      const candidates = artifactsByKey.get(artifactKey(comparison.table, comparison.recordId, comparison.sourceKind)) ?? [];
      const valid = candidates.filter((artifact) => validSourceArtifact(artifact, {
        profileId: input.taxProfileId,
        taxYear: input.taxYear,
        ownerUserId: input.ownerUserId,
        table: comparison.table,
        recordId: comparison.recordId,
        sourceKind: comparison.sourceKind,
      }));
      if (valid.length !== 1) {
        blockers.push(valid.length === 0
          ? `A current owner-linked ${comparison.sourceKind} source is missing for ${comparison.table} ${comparison.recordId}.`
          : `Multiple ${comparison.sourceKind} sources are linked to ${comparison.table} ${comparison.recordId}; the fact is ambiguous.`);
        continue;
      }
      sourceForComparison.set(comparisonKey(comparison.table, comparison.recordId, comparison.field), valid[0]!);
    }

    const latestReviews = new Map<string, { readonly row: Row; readonly sequence: bigint }>();
    for (const review of reviewRows) {
      const table = typeof review.source_record_table === 'string' ? review.source_record_table : '';
      const recordId = typeof review.source_record_id === 'string' ? review.source_record_id : '';
      const field = typeof review.source_field === 'string' ? review.source_field : '';
      const sequence = reviewSequence(review.review_sequence);
      if (!table || !recordId || !field || !sequence) {
        blockers.push('A business-tip independent source comparison has an invalid identity or sequence.');
        continue;
      }
      const key = comparisonKey(table, recordId, field);
      const current = latestReviews.get(key);
      if (!current || sequence > current.sequence) latestReviews.set(key, { row: review, sequence });
    }

    let currentComparisonCount = 0;
    let currentMatchCount = 0;
    let currentConflictCount = 0;
    let currentUnreconciledCount = 0;
    let staleComparisonCount = 0;
    for (const comparison of comparisons) {
      const key = comparisonKey(comparison.table, comparison.recordId, comparison.field);
      const source = sourceForComparison.get(key);
      if (!source || typeof source.id !== 'string') continue;
      const review = latestReviews.get(key)?.row;
      const reportedDigest = phase2Schedule1ABusinessTipValueDigest({
        taxProfileId: input.taxProfileId,
        taxYear: input.taxYear,
        sourceRecordTable: comparison.table,
        sourceRecordId: comparison.recordId,
        recipient: comparison.recipient,
        sourceField: comparison.field,
        value: comparison.value,
      });
      if (!reportedDigest) {
        blockers.push(`The current value for ${comparison.table} ${comparison.recordId} ${comparison.field} could not be fingerprinted.`);
        continue;
      }
      if (!review) {
        blockers.push(`No independent source comparison is recorded for ${comparison.table} ${comparison.recordId} ${comparison.field}; explicit zero values also require review.`);
        continue;
      }
      if (review.source_artifact_id !== source.id || review.source_document_sha256 !== source.sha256_at_link
        || review.reported_value_sha256 !== reportedDigest || review.reviewer_role !== 'tax-reviewer'
        || review.reviewed_by === input.ownerUserId) {
        staleComparisonCount += 1;
        blockers.push(`An independent source comparison is stale or bound to a different source for ${comparison.table} ${comparison.recordId} ${comparison.field}.`);
        continue;
      }
      currentComparisonCount += 1;
      if (review.review_outcome === 'reviewer_matches_source'
        && review.observed_value_sha256 === reportedDigest) currentMatchCount += 1;
      else if (review.review_outcome === 'reviewer_conflicts_with_source') {
        currentConflictCount += 1;
        blockers.push(`An independent source comparison conflicts for ${comparison.table} ${comparison.recordId} ${comparison.field}.`);
      } else if (review.review_outcome === 'reviewer_unable_to_reconcile') {
        currentUnreconciledCount += 1;
        blockers.push(`An independent source comparison could not be reconciled for ${comparison.table} ${comparison.recordId} ${comparison.field}.`);
      } else {
        blockers.push(`An independent source comparison has an unsupported outcome for ${comparison.table} ${comparison.recordId} ${comparison.field}.`);
      }
    }

    const hasPositiveTipClaim = reportedTips.some((amount) => amount > 0);
    const allReportedTipAmountsAreZero = reportedTips.length > 0 && reportedTips.every((amount) => amount === 0);
    if (reportedTips.length !== required1099.size) {
      blockers.push('Every active Form 1099 must have a current explicit qualified-tip amount, including zero, before business-tip coverage can be complete.');
    }
    blockers.push(
      'Schedule C line 31 and allocable deductions are source comparisons only; this review does not calculate the qualified-tip net-income worksheet or establish deduction eligibility.',
      'The persisted business inventory does not prove that all Schedule C, Schedule E, or Schedule F activities and tip sources have been reported.',
      ...(input.taxYear === 2025
        ? ['2025 tips were not separately reported in a Form 1099 box; each claimed amount requires its separate supporting tip records and eligibility review.']
        : ['The 2026 Schedule 1-A and related Form 1099 boxes remain draft-only; no 2026 tax result can be released.']),
    );
    const requiredComparisonCount = comparisons.length;
    const structuralBlockers = blockers.filter((message) => !message.startsWith('Schedule C line 31')
      && !message.startsWith('The persisted business inventory')
      && !message.startsWith('2025 tips were')
      && !message.startsWith('The 2026 Schedule 1-A'));
    const evidenceComplete = currentMatchCount === requiredComparisonCount
      && requiredComparisonCount > 0 && structuralBlockers.length === 0;
    return {
      taxYear: input.taxYear,
      status: evidenceComplete ? 'reported_needs_review' : 'unresolved',
      loadStatus: 'loaded',
      requiredBusinessCount: businesses.length,
      required1099Count: required1099.size,
      requiredComparisonCount,
      currentComparisonCount,
      currentMatchCount,
      currentConflictCount,
      currentUnreconciledCount,
      staleComparisonCount,
      completeCurrentMatchSet: evidenceComplete,
      allReportedTipAmountsAreZero,
      hasPositiveTipClaim,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [...new Set(blockers)],
    };
  } catch {
    return unavailable(input.taxYear, ['The business-tip fact and independent comparison tables could not be queried.']);
  }
}
