import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { isRecognized2026TippedOccupationCodeList } from '@/engines/tax/accuracy/treasury-tipped-occupation-codes-2026';
import { loadPersistedPhase2W2IndependentReviewSummary } from './persisted-phase2-w2-independent-review-service';
import { loadPersistedPhase2Schedule1AMagiIndependentReviewSummary } from './persisted-phase2-schedule1a-magi-independent-review-service';
import { loadPersistedPhase2Form4137QualifiedTipReviewSummary } from './persisted-phase2-form4137-qualified-tip-review-service';
import type { Phase2Form4137QualifiedTipReviewSummary } from '@/engines/tax/accuracy/phase2-form4137-qualified-tip-review-contract';
import {
  emptyPhase2Schedule1ABusinessTipReviewSummary,
  type Phase2Schedule1ABusinessTipReviewSummary,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-review-contract';
import { loadPersistedPhase2Schedule1ABusinessTipReviewSummary } from './persisted-phase2-schedule1a-business-tip-review-service';
import {
  loadPersistedReturnSourceArtifacts,
} from './persisted-return-source-artifact-service';

const REQUIRED_W2_FIELDS = [
  'employer_name',
  'employer_ein',
  'box12_code_tp_tips_cents',
  'box14b_tipped_occupation_codes',
] as const;

type RequiredW2Field = (typeof REQUIRED_W2_FIELDS)[number];

export interface PersistedSchedule1ATipCandidateW2Record {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly employer_id: string;
  readonly employer_name: string | null;
  readonly employer_ein: string | null;
  readonly recipient: 'primary' | 'spouse';
  readonly reporting_status: 'original' | 'corrected_replacement';
  readonly corrects_w2_id: string | null;
  readonly box7_social_security_tips_cents: number | string;
  readonly box12_code_tp_tips_cents: number | string | null;
  readonly box14b_tipped_occupation_codes: unknown;
}

export interface PersistedSchedule1ATipCandidateReadiness {
  readonly taxYear: number;
  readonly status: 'needs_review';
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly candidateLines: readonly [];
  readonly schedule1AMagiFacts: {
    readonly status: 'not_applicable' | 'unavailable' | 'not_reported' | 'reported_needs_review' | 'unresolved_fields';
    readonly currentLinkedSourceCount: number | null;
    readonly unresolvedFields: readonly string[];
    readonly independentFieldComparisonCount: number;
    readonly currentMatchCount: number | null;
    readonly currentConflictCount: number | null;
    readonly currentUnreconciledCount: number | null;
    readonly staleComparisonCount: number | null;
    readonly completeCurrentMatchSet: boolean;
  };
  readonly form4137QualifiedTipSourceReview: Phase2Form4137QualifiedTipReviewSummary;
  readonly businessTipSourceReview: Phase2Schedule1ABusinessTipReviewSummary;
  readonly sourceReviewCoverage: {
    readonly status: 'loaded' | 'unavailable';
    readonly w2RecordCount: number;
    readonly requiredCurrentMatchCount: number;
    readonly currentMatchingCount: number;
    readonly records: readonly {
      readonly currentFields: readonly RequiredW2Field[];
      readonly missingFields: readonly RequiredW2Field[];
    }[];
  };
  readonly blockers: readonly string[];
}

interface Schedule1AMagiFactsRow {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly puerto_rico_excluded_income_cents: unknown;
  readonly form2555_line45_cents: unknown;
  readonly form2555_line50_cents: unknown;
  readonly form4563_line15_cents: unknown;
}

type Schedule1AMagiFactsStatus = PersistedSchedule1ATipCandidateReadiness['schedule1AMagiFacts'];

const SCHEDULE_1A_MAGI_FIELDS = [
  ['puerto_rico_excluded_income_cents', 'Schedule 1-A line 2a Puerto Rico excluded income'],
  ['form2555_line45_cents', 'Schedule 1-A line 2b Form 2555 line 45'],
  ['form2555_line50_cents', 'Schedule 1-A line 2c Form 2555 line 50'],
  ['form4563_line15_cents', 'Schedule 1-A line 2d Form 4563 line 15'],
] as const;

function isValidReportedMagiAmount(value: unknown): boolean {
  if (value === null) return false;
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed % 100 === 0;
}

function summarizeSchedule1AMagiFacts(input: {
  readonly taxProfileId: string;
  readonly row: Schedule1AMagiFactsRow | null;
  readonly rowLoadStatus: 'loaded' | 'unavailable';
  readonly independentReview: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly currentLinkedSourceCount: number | null;
    readonly currentComparisonCount: number | null;
    readonly currentMatchCount: number | null;
    readonly currentConflictCount: number | null;
    readonly currentUnreconciledCount: number | null;
    readonly staleComparisonCount: number | null;
    readonly completeCurrentMatchSet: boolean;
  };
}): Schedule1AMagiFactsStatus {
  if (input.rowLoadStatus !== 'loaded' || input.independentReview.loadStatus !== 'loaded') {
    return {
      status: 'unavailable',
      currentLinkedSourceCount: null,
      unresolvedFields: SCHEDULE_1A_MAGI_FIELDS.map(([, label]) => label),
      independentFieldComparisonCount: input.independentReview.currentComparisonCount ?? 0,
      currentMatchCount: input.independentReview.currentMatchCount,
      currentConflictCount: input.independentReview.currentConflictCount,
      currentUnreconciledCount: input.independentReview.currentUnreconciledCount,
      staleComparisonCount: input.independentReview.staleComparisonCount,
      completeCurrentMatchSet: false,
    };
  }
  const row = input.row;
  if (!row) {
    return {
      status: 'not_reported',
      currentLinkedSourceCount: 0,
      unresolvedFields: SCHEDULE_1A_MAGI_FIELDS.map(([, label]) => label),
      independentFieldComparisonCount: input.independentReview.currentComparisonCount ?? 0,
      currentMatchCount: input.independentReview.currentMatchCount,
      currentConflictCount: input.independentReview.currentConflictCount,
      currentUnreconciledCount: input.independentReview.currentUnreconciledCount,
      staleComparisonCount: input.independentReview.staleComparisonCount,
      completeCurrentMatchSet: false,
    };
  }
  if (row.tax_profile_id !== input.taxProfileId || Number(row.tax_year) !== 2026 || !row.id) {
    return {
      status: 'unavailable',
      currentLinkedSourceCount: null,
      unresolvedFields: SCHEDULE_1A_MAGI_FIELDS.map(([, label]) => label),
      independentFieldComparisonCount: input.independentReview.currentComparisonCount ?? 0,
      currentMatchCount: input.independentReview.currentMatchCount,
      currentConflictCount: input.independentReview.currentConflictCount,
      currentUnreconciledCount: input.independentReview.currentUnreconciledCount,
      staleComparisonCount: input.independentReview.staleComparisonCount,
      completeCurrentMatchSet: false,
    };
  }

  const unresolvedFields = SCHEDULE_1A_MAGI_FIELDS.flatMap(([field, label]) => (
    isValidReportedMagiAmount(row[field]) && row[field] !== null ? [] : [label]
  ));
  const status = unresolvedFields.length > 0 ? 'unresolved_fields' : 'reported_needs_review';
  return {
    status,
    currentLinkedSourceCount: input.independentReview.currentLinkedSourceCount,
    unresolvedFields,
    independentFieldComparisonCount: input.independentReview.currentComparisonCount ?? 0,
    currentMatchCount: input.independentReview.currentMatchCount,
    currentConflictCount: input.independentReview.currentConflictCount,
    currentUnreconciledCount: input.independentReview.currentUnreconciledCount,
    staleComparisonCount: input.independentReview.staleComparisonCount,
    completeCurrentMatchSet: input.independentReview.completeCurrentMatchSet,
  };
}

interface ReviewSnapshot {
  readonly summary: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly blockers: readonly string[];
  };
  readonly linkedW2Artifacts: readonly {
    readonly w2RecordId: string;
    readonly sourceArtifactId: string;
  }[];
  readonly currentMatchingReviews: readonly {
    readonly w2RecordId: string;
    readonly sourceArtifactId: string;
    readonly sourceField: string;
    readonly reviewId: string;
  }[];
}

function unavailableForm4137Review(): Phase2Form4137QualifiedTipReviewSummary {
  return {
    loadStatus: 'unavailable',
    requiredEmployerCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    completeCurrentMatchSet: false,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['Persisted Form 4137 qualified-tip source comparisons could not be securely loaded.'],
  };
}

function parseSafeCents(value: unknown): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Reports current document-comparison coverage for the draft 2026 employee-tip
 * candidate. It deliberately produces no Schedule 1-A amounts: source matching
 * is not eligibility adjudication, and the other required source paths are not
 * yet represented by persisted current-review contracts.
 */
export function assessPersistedSchedule1ATipCandidateReadiness(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly w2Records: readonly PersistedSchedule1ATipCandidateW2Record[];
  readonly reviewSnapshot: ReviewSnapshot;
  readonly schedule1AMagiFacts?: Schedule1AMagiFactsStatus;
  readonly form4137QualifiedTipSourceReview?: Phase2Form4137QualifiedTipReviewSummary;
  readonly businessTipSourceReview?: Phase2Schedule1ABusinessTipReviewSummary;
}): PersistedSchedule1ATipCandidateReadiness {
  const blockers: string[] = [];
  if (input.taxYear !== 2026) {
    blockers.push('The employee-tip candidate review is specific to the separate 2026 draft Schedule 1-A package; 2024 and 2025 support cannot be inferred from it.');
  }
  if (input.reviewSnapshot.summary.loadStatus !== 'loaded') {
    blockers.push('Current owner-, year-, document-, and W-2-bound source comparisons could not be securely revalidated.');
  }
  if (input.w2Records.length === 0) {
    blockers.push('No persisted 2026 Form W-2 records are available for candidate source-coverage review.');
  }
  const schedule1AMagiFacts = input.schedule1AMagiFacts ?? {
    status: input.taxYear === 2026 ? 'not_reported' as const : 'not_applicable' as const,
    currentLinkedSourceCount: 0,
    unresolvedFields: SCHEDULE_1A_MAGI_FIELDS.map(([, label]) => label),
    independentFieldComparisonCount: 0,
    currentMatchCount: 0,
    currentConflictCount: 0,
    currentUnreconciledCount: 0,
    staleComparisonCount: 0,
    completeCurrentMatchSet: false,
  };
  const form4137QualifiedTipSourceReview = input.form4137QualifiedTipSourceReview ?? unavailableForm4137Review();
  const businessTipSourceReview = input.businessTipSourceReview ?? emptyPhase2Schedule1ABusinessTipReviewSummary(
    input.taxYear,
    input.taxYear === 2024 ? 'not_applicable' : 'unavailable',
    ['Persisted Schedule 1-A business-tip source comparisons could not be securely loaded.'],
  );

  const artifactsByRecord = new Map<string, string[]>();
  for (const link of input.reviewSnapshot.linkedW2Artifacts) {
    if (!link.w2RecordId || !link.sourceArtifactId) continue;
    const links = artifactsByRecord.get(link.w2RecordId) ?? [];
    links.push(link.sourceArtifactId);
    artifactsByRecord.set(link.w2RecordId, links);
  }
  const reviewsByRecordArtifactField = new Map<string, Set<RequiredW2Field>>();
  const reviewIdsByRecordArtifactField = new Map<string, Set<string>>();
  for (const review of input.reviewSnapshot.currentMatchingReviews) {
    if (!(REQUIRED_W2_FIELDS as readonly string[]).includes(review.sourceField)) continue;
    const field = review.sourceField as RequiredW2Field;
    const key = `${review.w2RecordId}:${review.sourceArtifactId}`;
    const fields = reviewsByRecordArtifactField.get(key) ?? new Set<RequiredW2Field>();
    fields.add(field);
    reviewsByRecordArtifactField.set(key, fields);
    const ids = reviewIdsByRecordArtifactField.get(key) ?? new Set<string>();
    ids.add(review.reviewId);
    reviewIdsByRecordArtifactField.set(key, ids);
  }

  const seenRecordIds = new Set<string>();
  const seenEins = new Map<string, string>();
  let requiredCurrentMatchCount = 0;
  let currentMatchingCount = 0;
  let potentialEmployeeTipRowCount = 0;
  const records = input.w2Records.map((record, index) => {
    const recordBlockers: string[] = [];
    if (!record.id || record.tax_profile_id !== input.taxProfileId) {
      recordBlockers.push('The persisted Form W-2 did not match the requested tax profile.');
    }
    if (!record.id || seenRecordIds.has(record.id)) {
      recordBlockers.push('The persisted W-2 snapshot contains a missing or duplicate record identity.');
    } else {
      seenRecordIds.add(record.id);
    }
    if (record.recipient !== 'primary' && record.recipient !== 'spouse') {
      recordBlockers.push('The persisted W-2 recipient is unresolved.');
    }
    const linkedArtifactIds = [...new Set(artifactsByRecord.get(record.id) ?? [])];
    if (linkedArtifactIds.length !== 1) {
      recordBlockers.push(linkedArtifactIds.length === 0
        ? 'A valid linked private Form W-2 document is required.'
        : 'Exactly one current linked Form W-2 source is required; duplicate source documents need reconciliation.');
    }
    const linkedArtifactId = linkedArtifactIds.length === 1 ? linkedArtifactIds[0] : null;
    const reviewKey = linkedArtifactId ? `${record.id}:${linkedArtifactId}` : null;
    const matchedFields = reviewKey ? reviewsByRecordArtifactField.get(reviewKey) ?? new Set<RequiredW2Field>() : new Set<RequiredW2Field>();
    const currentFields = REQUIRED_W2_FIELDS.filter((field) => matchedFields.has(field));
    const missingFields = REQUIRED_W2_FIELDS.filter((field) => !matchedFields.has(field));
    requiredCurrentMatchCount += REQUIRED_W2_FIELDS.length;
    currentMatchingCount += currentFields.length;
    if (missingFields.length > 0) {
      recordBlockers.push(`Current independent source matches are missing for: ${missingFields.join(', ')}.`);
    }
    if (reviewKey && (reviewIdsByRecordArtifactField.get(reviewKey)?.size ?? 0) !== REQUIRED_W2_FIELDS.length) {
      recordBlockers.push('The required W-2 source-review bindings are incomplete or ambiguous.');
    }

    const employerName = record.employer_name;
    const employerEin = record.employer_ein;
    if (typeof employerName !== 'string' || employerName.trim().length === 0) {
      recordBlockers.push('The persisted W-2 employer name is unresolved.');
    }
    if (typeof employerEin !== 'string' || !/^\d{9}$/.test(employerEin)) {
      recordBlockers.push('The persisted W-2 employer EIN is unresolved or malformed.');
    }

    const box12Cents = parseSafeCents(record.box12_code_tp_tips_cents);
    const box7Cents = parseSafeCents(record.box7_social_security_tips_cents);
    if (box12Cents === null) {
      recordBlockers.push('W-2 box 12 code TP must be an explicitly reported source amount, including zero.');
    }
    if (box7Cents === null) {
      recordBlockers.push('W-2 box 7 tips must be valid before completeness of the employee-tip source can be assessed.');
    }
    const occupationCodes = record.box14b_tipped_occupation_codes;
    if (occupationCodes === null || !isRecognized2026TippedOccupationCodeList(occupationCodes)) {
      recordBlockers.push('W-2 box 14b must be explicitly source-reviewed as blank or contain recognized 2026 occupation codes.');
    }
    const hasPotentialTips = (box12Cents ?? 0) > 0 || (box7Cents ?? 0) > 0;
    const hasPotentialQualifyingOccupation = Array.isArray(occupationCodes)
      && occupationCodes.some((code) => typeof code === 'string' && code !== '000');
    if (hasPotentialTips && hasPotentialQualifyingOccupation) {
      potentialEmployeeTipRowCount += 1;
      if (typeof employerEin === 'string' && /^\d{9}$/.test(employerEin)) {
        const previousRecordId = seenEins.get(employerEin);
        if (previousRecordId) {
          recordBlockers.push('Multiple W-2 records use the same employer EIN; corrected, related, or recipient rows must be reconciled to one Schedule 1-A employer row before replay.');
        } else {
          seenEins.set(employerEin, record.id);
        }
      }
    }
    if (recordBlockers.length > 0) {
      blockers.push(`W-2 record ${index + 1}: ${recordBlockers.join(' ')}`);
    }
    return { currentFields, missingFields };
  });

  if (potentialEmployeeTipRowCount > 5) {
    blockers.push('More than five potential employee-tip employer rows exist; excess rows require a source-attached reconciliation before draft-form replay.');
  }
  if (input.taxYear === 2026) {
    if (schedule1AMagiFacts.status === 'not_reported') {
      blockers.push('No 2026 Schedule 1-A Part I MAGI amounts have been reported; the 2025 MAGI intake is year-locked and is not reused.');
    }
    if (schedule1AMagiFacts.status === 'unavailable') {
      blockers.push('Persisted 2026 Schedule 1-A Part I MAGI facts or their linked-source state could not be securely loaded.');
    }
    if (schedule1AMagiFacts.unresolvedFields.length > 0) {
      blockers.push(`2026 Schedule 1-A Part I MAGI has unresolved or malformed fields: ${schedule1AMagiFacts.unresolvedFields.join(', ')}.`);
    }
    if (schedule1AMagiFacts.currentLinkedSourceCount !== 1) {
      blockers.push(schedule1AMagiFacts.currentLinkedSourceCount === 0
        ? 'A current checksum-matched source document is not linked to the 2026 Schedule 1-A MAGI facts.'
        : 'Multiple current source documents are linked to the 2026 Schedule 1-A MAGI facts and require reconciliation.');
    }
    if (schedule1AMagiFacts.independentFieldComparisonCount !== 4
      || schedule1AMagiFacts.currentMatchCount !== 4
      || !schedule1AMagiFacts.completeCurrentMatchSet) {
      blockers.push('All four 2026 Schedule 1-A Part I MAGI fields require current, checksum-bound independent source matches before candidate arithmetic can be attempted.');
    }
    if ((schedule1AMagiFacts.currentConflictCount ?? 0) > 0) {
      blockers.push('One or more current independent MAGI comparisons conflict with the taxpayer-reported amount.');
    }
    if ((schedule1AMagiFacts.currentUnreconciledCount ?? 0) > 0) {
      blockers.push('One or more current independent MAGI comparisons could not be reconciled.');
    }
    if ((schedule1AMagiFacts.staleComparisonCount ?? 0) > 0) {
      blockers.push('One or more MAGI comparisons are stale against the current fact digest or linked document checksum.');
    }
    if (form4137QualifiedTipSourceReview.loadStatus !== 'loaded') {
      blockers.push('2026 Form 4137 qualified-tip source comparisons could not be securely loaded.');
    } else if ((form4137QualifiedTipSourceReview.requiredEmployerCount ?? 0) > 0
      && !form4137QualifiedTipSourceReview.completeCurrentMatchSet) {
      blockers.push('Every positive 2026 Form 4137 qualified-tip subset requires a current checksum-bound independent source comparison before any draft candidate arithmetic.');
    }
    blockers.push(...form4137QualifiedTipSourceReview.blockers);
    if (businessTipSourceReview.loadStatus !== 'loaded') {
      blockers.push('Schedule 1-A business-tip source comparisons could not be securely loaded.');
    } else if (!businessTipSourceReview.completeCurrentMatchSet
      || businessTipSourceReview.allReportedTipAmountsAreZero !== true) {
      blockers.push('Every persisted Schedule C business and active 1099 qualified-tip amount, including explicit zero, requires a current independent source comparison before the employee-tip candidate can be replayed.');
    }
    if (businessTipSourceReview.hasPositiveTipClaim === true) {
      blockers.push('Positive business-tip claims are reviewed as input facts but are not included in the employee-tip candidate worksheet.');
    }
    blockers.push('No source-reviewed qualified business-tip worksheet is complete; isolated 2025 and 2026 draft arithmetic traces are not connected to current source/eligibility adjudication or persisted facts.');
    blockers.push(...businessTipSourceReview.blockers);
  }
  blockers.push(
    'A Form 4137 source match checks the reported qualified subset included in line 1(c); it does not validate gross line 1(c), statutory eligibility, or tax treatment.',
    'No independently adjudicated qualified-tip eligibility record is persisted. W-2 code TP, occupation codes, and document matches do not determine individual tip eligibility.',
    'Business source matching cannot prove that all business activities or tax treatment requirements have been reported.',
    'Complete source coverage for all candidate inputs, final whole-dollar Schedule 1-A presentation, and full Form 1040 reconciliation are unavailable.',
    'The 2026 Form 1040 and Schedule 1-A evidence is draft-only; this candidate review cannot authorize filing or active tax, refund, or balance outputs.',
  );
  if (input.reviewSnapshot.summary.loadStatus === 'unavailable') {
    blockers.push(...input.reviewSnapshot.summary.blockers);
  }

  return {
    taxYear: input.taxYear,
    status: 'needs_review',
    calculationPermitted: false,
    verifiedFactCount: 0,
    candidateLines: [],
    schedule1AMagiFacts,
    form4137QualifiedTipSourceReview,
    businessTipSourceReview,
    sourceReviewCoverage: {
      status: input.reviewSnapshot.summary.loadStatus,
      w2RecordCount: input.w2Records.length,
      requiredCurrentMatchCount,
      currentMatchingCount,
      records,
    },
    blockers: [...new Set(blockers)],
  };
}

export async function loadPersistedSchedule1ATipCandidateReadiness(input: {
  readonly supabase: SupabaseClient<Database>;
  readonly ownerUserId: string;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly w2Records: readonly PersistedSchedule1ATipCandidateW2Record[];
}): Promise<PersistedSchedule1ATipCandidateReadiness> {
  const sourceArtifacts = await loadPersistedReturnSourceArtifacts(
    input.supabase,
    input.taxProfileId,
    input.taxYear,
    input.ownerUserId,
  );
  const businessTipSourceReview = await loadPersistedPhase2Schedule1ABusinessTipReviewSummary({
    supabase: input.supabase,
    taxProfileId: input.taxProfileId,
    taxYear: input.taxYear,
    ownerUserId: input.ownerUserId,
    sourceArtifacts,
  });
  let form4137Rows: readonly {
    readonly id: string;
    readonly tax_profile_id: string;
    readonly tax_year: number;
    readonly recipient: 'primary' | 'spouse';
    readonly rrta_compensation_cents: number | string;
    readonly employers: unknown;
    readonly data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported';
  }[] = [];
  let form4137LoadStatus: 'loaded' | 'unavailable' = 'loaded';
  try {
    const { data, error } = await input.supabase.from('tax_form_4137_recipient_facts')
      .select('id,tax_profile_id,tax_year,recipient,rrta_compensation_cents,employers,data_source')
      .eq('tax_profile_id', input.taxProfileId)
      .eq('tax_year', input.taxYear);
    if (error) throw error;
    form4137Rows = data ?? [];
  } catch {
    form4137LoadStatus = 'unavailable';
  }
  const form4137QualifiedTipReview = form4137LoadStatus === 'loaded'
    ? await loadPersistedPhase2Form4137QualifiedTipReviewSummary({
      supabase: input.supabase,
      taxProfileId: input.taxProfileId,
      taxYear: input.taxYear,
      ownerUserId: input.ownerUserId,
      recipientFacts: form4137Rows,
      sourceArtifacts,
    })
    : { summary: unavailableForm4137Review(), currentMatchingEmployerKeys: [] };
  let magiRow: Schedule1AMagiFactsRow | null = null;
  let magiRowLoadStatus: 'loaded' | 'unavailable' = 'loaded';
  try {
    const { data, error } = await input.supabase
      .from('tax_phase2_schedule1a_2026_magi_facts')
      .select('id,tax_profile_id,tax_year,puerto_rico_excluded_income_cents,form2555_line45_cents,form2555_line50_cents,form4563_line15_cents')
      .eq('tax_profile_id', input.taxProfileId)
      .maybeSingle();
    if (error) throw error;
    magiRow = data;
  } catch {
    magiRowLoadStatus = 'unavailable';
  }
  const magiIndependentReview = await loadPersistedPhase2Schedule1AMagiIndependentReviewSummary({
    supabase: input.supabase,
    taxProfileId: input.taxProfileId,
    taxYear: input.taxYear,
    ownerUserId: input.ownerUserId,
    row: magiRow,
    rowLoadStatus: magiRowLoadStatus,
    sourceArtifacts,
  });
  const schedule1AMagiFacts = summarizeSchedule1AMagiFacts({
    taxProfileId: input.taxProfileId,
    row: magiRow,
    rowLoadStatus: magiRowLoadStatus,
    independentReview: magiIndependentReview.summary,
  });
  const reviewSnapshot = await loadPersistedPhase2W2IndependentReviewSummary({
    supabase: input.supabase,
    taxProfileId: input.taxProfileId,
    taxYear: input.taxYear,
    ownerUserId: input.ownerUserId,
    w2Records: input.w2Records as unknown as readonly Record<string, unknown>[],
    sourceArtifacts,
  });
  return assessPersistedSchedule1ATipCandidateReadiness({
    taxProfileId: input.taxProfileId,
    taxYear: input.taxYear,
    w2Records: input.w2Records,
    reviewSnapshot,
    schedule1AMagiFacts,
    form4137QualifiedTipSourceReview: form4137QualifiedTipReview.summary,
    businessTipSourceReview,
  });
}
