import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

const REGULATION_AUTHORITY = {
  id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
  snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  locatorIncludes: 'temporary absences',
} as const;

const STATUTE_AUTHORITY = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: '26 U.S.C. § 152(a), (c), (d), and (e)',
} as const;

export interface Phase1TemporaryAbsenceResidencyIndependentGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: 2026;
  readonly baseScenarioId: 'FED-FAM-031';
  readonly sourceAuthorities: readonly (
    | typeof REGULATION_AUTHORITY
    | typeof STATUTE_AUTHORITY
  )[];
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly expected: {
    readonly classification: 'qualifying_child' | 'qualifying_relative' | 'needs_review';
    readonly headOfHousehold?: boolean;
    readonly reasonIncludes?: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1TemporaryAbsenceResidencyIndependentGoldenLock, 'fixtureFingerprint'>;

const commonDependentFacts: Partial<FamilyDependentFacts> = {
  relationship: 'son',
  dateOfBirth: '2015-03-10',
  dateOfDeath: null,
  wasAliveAtTaxYearEnd: true,
  qualifyingChildResidencyException: 'temporary_absence',
  residencyNightsWithTaxpayer: 170,
  qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
};

function lock(
  id: string,
  lastNight: string,
  returnExpected: boolean | null,
  expected: LockDraft['expected'],
): LockDraft {
  return {
    id,
    revision: 1,
    taxYear: 2026,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      ...commonDependentFacts,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: '2026-06-01',
        lastNight,
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected,
        homeMaintained: true,
      }],
    },
    expected,
  };
}

const LOCK_DRAFTS: readonly LockDraft[] = [
  lock(
    'PH1-GOLD-2026-TEMP-ABSENCE-183-OF-365-001',
    '2026-06-13',
    true,
    { classification: 'qualifying_child', headOfHousehold: true },
  ),
  lock(
    'PH1-GOLD-2026-TEMP-ABSENCE-182-OF-365-002',
    '2026-06-12',
    true,
    { classification: 'qualifying_relative', headOfHousehold: false },
  ),
  lock(
    'PH1-GOLD-2026-NONRETURN-ABSENCE-DOES-NOT-COUNT-003',
    '2026-06-20',
    false,
    { classification: 'qualifying_relative', headOfHousehold: false },
  ),
  lock(
    'PH1-GOLD-2026-UNRESOLVED-RETURN-EXPECTATION-004',
    '2026-06-20',
    null,
    {
      classification: 'needs_review',
      reasonIncludes: 'return-to-home expectation for temporary-absence nights must be resolved',
    },
  ),
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2026-TEMP-ABSENCE-183-OF-365-001': 'fnv1a-32:4465459e',
  'PH1-GOLD-2026-TEMP-ABSENCE-182-OF-365-002': 'fnv1a-32:1a47f13a',
  'PH1-GOLD-2026-NONRETURN-ABSENCE-DOES-NOT-COUNT-003': 'fnv1a-32:e0da668f',
  'PH1-GOLD-2026-UNRESOLVED-RETURN-EXPECTATION-004': 'fnv1a-32:3ede82b5',
};

export const PHASE1_2026_TEMPORARY_ABSENCE_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1TemporaryAbsenceResidencyIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lockDraft) => ({
    ...lockDraft,
    fixtureFingerprint: LOCK_FINGERPRINTS[lockDraft.id]!,
  })),
);
