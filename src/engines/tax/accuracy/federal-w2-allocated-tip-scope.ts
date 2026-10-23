export interface PersistedW2AllocatedTipRecord {
  readonly box8AllocatedTipsCents?: unknown;
}

export interface FederalW2AllocatedTipScopeAssessment {
  readonly unresolvedRecordCount: number;
  readonly invalidRecordCount: number;
  readonly allocatedTipRecordCount: number;
  readonly blockers: readonly string[];
}

/**
 * A W-2 calculation may use box 8 only after every persisted record has an
 * explicit value. Nonzero amounts also require complete, year-specific
 * Form 4137 facts. Missing values stay unknown; they are never converted to
 * zero.
 */
export function assessFederalW2AllocatedTipScope(
  records: readonly PersistedW2AllocatedTipRecord[],
  form4137FactsResolved = false,
): FederalW2AllocatedTipScopeAssessment {
  let unresolvedRecordCount = 0;
  let invalidRecordCount = 0;
  let allocatedTipRecordCount = 0;

  for (const record of records) {
    const raw = record.box8AllocatedTipsCents;
    if (raw === null || raw === undefined) {
      unresolvedRecordCount += 1;
      continue;
    }

    const amount = typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d+$/.test(raw)
        ? Number(raw)
        : Number.NaN;
    if (!Number.isSafeInteger(amount) || amount < 0) {
      invalidRecordCount += 1;
      continue;
    }
    if (amount > 0) allocatedTipRecordCount += 1;
  }

  const blockers: string[] = [];
  if (unresolvedRecordCount > 0) {
    blockers.push(
      'Persisted Form W-2 box 8 allocated-tip status is unresolved for '
      + unresolvedRecordCount
      + ' record(s). Enter the source W-2 box 8 amount; a blank box must be explicitly entered as 0.',
    );
  }
  if (invalidRecordCount > 0) {
    blockers.push(
      'Persisted Form W-2 box 8 allocated-tip amount is invalid for '
      + invalidRecordCount
      + ' record(s); no tax result was calculated.',
    );
  }
  if (allocatedTipRecordCount > 0 && !form4137FactsResolved) {
    blockers.push(
      'Allocated tips are reported in Form W-2 box 8 for '
      + allocatedTipRecordCount
      + ' record(s). Complete the supported tax-year Form 4137 fact contract and adequate-record review before a W-2 result is permitted.',
    );
  }

  return {
    unresolvedRecordCount,
    invalidRecordCount,
    allocatedTipRecordCount,
    blockers,
  };
}
