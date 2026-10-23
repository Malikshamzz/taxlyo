import {
  createPhase3FactValueDigest,
  PHASE3_REVIEWABLE_FIELDS,
  PHASE3_SOURCE_REVIEW_OUTCOMES,
  type Phase3ReviewableTable,
  type Phase3SourceReviewOutcome,
} from './phase3-source-review-contract';

type ReviewRow = Readonly<Record<string, unknown>>;
type FactRows = Readonly<Partial<Record<Phase3ReviewableTable, readonly ReviewRow[]>>>;

export interface Phase3SourceReviewStatus {
  readonly id: string;
  readonly reviewSequence: number;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly sourceRecordTable: Phase3ReviewableTable;
  readonly sourceRecordId: string;
  readonly sourceArtifactId: string;
  readonly sourceField: string;
  readonly factValueSha256: string;
  readonly outcome: Phase3SourceReviewOutcome;
  readonly reviewedBy: string;
  readonly createdAt: string;
  readonly reviewStatus: 'current' | 'stale' | 'superseded';
  readonly isCurrent: boolean;
}

export interface Phase3SourceReviewEvaluation {
  readonly statuses: readonly Phase3SourceReviewStatus[];
  readonly blockers: readonly string[];
}

function isReviewableTable(value: unknown): value is Phase3ReviewableTable {
  return typeof value === 'string' && Object.hasOwn(PHASE3_REVIEWABLE_FIELDS, value);
}

function findFactRow(
  rowsByTable: FactRows,
  table: Phase3ReviewableTable,
  recordId: string,
): ReviewRow | undefined {
  return (rowsByTable[table] ?? []).find((row) => row.id === recordId);
}

/** Evaluates taxpayer source-review claims without promoting any fact to verified. */
export function evaluatePhase3SourceReviews(args: {
  readonly reviewRows: readonly ReviewRow[];
  readonly factRowsByTable: FactRows;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly supersededRecordKeys?: ReadonlySet<string>;
}): Phase3SourceReviewEvaluation {
  const blockers: string[] = [];
  const candidates: Array<Omit<Phase3SourceReviewStatus, 'reviewStatus' | 'isCurrent'> & {
    readonly currentDigest: string | null;
    readonly factIsSuperseded: boolean;
  }> = [];
  const sequences = new Set<number>();
  let staleCount = 0;
  let conflictCount = 0;
  let unableCount = 0;

  for (const [index, row] of args.reviewRows.entries()) {
    const table = row.source_record_table;
    const recordId = row.source_record_id;
    const sourceField = row.source_field;
    const valueSha256 = row.fact_value_sha256;
    const outcome = row.review_outcome;
    const reviewedBy = row.reviewed_by;
    const id = row.id;
    const artifactId = row.source_artifact_id;
    const reviewSequence = Number(row.review_sequence);
    const taxYear = Number(row.tax_year);
    if (row.tax_profile_id !== args.taxProfileId || taxYear !== args.taxYear) {
      blockers.push(`Phase 3 field source-review row ${index + 1} did not match the requested owner and tax year.`);
      continue;
    }
    if (!isReviewableTable(table)
      || typeof recordId !== 'string'
      || typeof sourceField !== 'string'
      || !PHASE3_REVIEWABLE_FIELDS[table].includes(sourceField)
      || typeof valueSha256 !== 'string'
      || !/^[0-9a-f]{64}$/.test(valueSha256)
      || typeof outcome !== 'string'
      || !PHASE3_SOURCE_REVIEW_OUTCOMES.includes(outcome as Phase3SourceReviewOutcome)
      || typeof reviewedBy !== 'string'
      || reviewedBy.length === 0
      || typeof id !== 'string'
      || typeof artifactId !== 'string'
      || !Number.isSafeInteger(reviewSequence)
      || reviewSequence < 1
      || typeof row.created_at !== 'string') {
      blockers.push(`Phase 3 field source-review row ${index + 1} has an invalid table, field, digest, outcome, or review identity.`);
      continue;
    }
    if (sequences.has(reviewSequence)) {
      blockers.push(`Phase 3 field source-review row ${index + 1} repeats a review sequence and cannot be ordered safely.`);
      continue;
    }
    sequences.add(reviewSequence);

    const factRow = findFactRow(args.factRowsByTable, table, recordId);
    const factIsSuperseded = args.supersededRecordKeys?.has(`${table}:${recordId}`) ?? false;
    const currentDigest = factRow
      ? createPhase3FactValueDigest({ table, recordId, field: sourceField, value: factRow[sourceField] })
      : null;
    candidates.push({
      id,
      reviewSequence,
      taxProfileId: args.taxProfileId,
      taxYear,
      sourceRecordTable: table,
      sourceRecordId: recordId,
      sourceArtifactId: artifactId,
      sourceField,
      factValueSha256: valueSha256,
      outcome: outcome as Phase3SourceReviewOutcome,
      reviewedBy,
      createdAt: row.created_at,
      currentDigest: factIsSuperseded ? null : currentDigest,
      factIsSuperseded,
    });
  }

  // Review rows are immutable history. Only the latest claim for one artifact
  // and field may create a current blocker; otherwise a corrected fact or a
  // later reconciliation could never supersede an earlier stale/conflict row.
  const latestByFieldAndArtifact = new Map<string, typeof candidates[number]>();
  for (const candidate of candidates) {
    const key = JSON.stringify([
      candidate.sourceRecordTable,
      candidate.sourceRecordId,
      candidate.sourceField,
      candidate.sourceArtifactId,
    ]);
    const previous = latestByFieldAndArtifact.get(key);
    if (!previous || candidate.reviewSequence > previous.reviewSequence) {
      latestByFieldAndArtifact.set(key, candidate);
    }
  }

  const latestIds = new Set([...latestByFieldAndArtifact.values()].map((candidate) => candidate.id));
  const statuses: Phase3SourceReviewStatus[] = candidates
    .sort((left, right) => left.reviewSequence - right.reviewSequence)
    .map((candidate) => {
      const isLatest = latestIds.has(candidate.id);
      const isCurrent = isLatest && !candidate.factIsSuperseded && candidate.currentDigest !== null
        && candidate.currentDigest === candidate.factValueSha256;
      const reviewStatus = !isLatest || candidate.factIsSuperseded ? 'superseded' : isCurrent ? 'current' : 'stale';
      if (isLatest && !candidate.factIsSuperseded && !isCurrent) staleCount += 1;
      if (isCurrent && candidate.outcome === 'taxpayer_conflicts_with_source') conflictCount += 1;
      if (isCurrent && candidate.outcome === 'taxpayer_unable_to_reconcile') unableCount += 1;
      return {
        id: candidate.id,
        reviewSequence: candidate.reviewSequence,
        taxProfileId: candidate.taxProfileId,
        taxYear: candidate.taxYear,
        sourceRecordTable: candidate.sourceRecordTable,
        sourceRecordId: candidate.sourceRecordId,
        sourceArtifactId: candidate.sourceArtifactId,
        sourceField: candidate.sourceField,
        factValueSha256: candidate.factValueSha256,
        outcome: candidate.outcome,
        reviewedBy: candidate.reviewedBy,
        createdAt: candidate.createdAt,
        reviewStatus,
        isCurrent,
      };
    });

  if (staleCount > 0) {
    blockers.push(`${staleCount} Phase 3 taxpayer source-review claim(s) are stale or reference a field value that is no longer present.`);
  }
  if (conflictCount > 0) {
    blockers.push(`${conflictCount} current Phase 3 taxpayer source-review claim(s) report a conflict between a persisted fact and its linked source document.`);
  }
  if (unableCount > 0) {
    blockers.push(`${unableCount} current Phase 3 taxpayer source-review claim(s) could not reconcile the persisted fact to its linked source document.`);
  }

  return { statuses, blockers: [...new Set(blockers)] };
}
