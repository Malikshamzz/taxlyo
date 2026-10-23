import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

const PUBLICATION_501_2025_AUTHORITY = {
  id: 'irs.pub-501.2025.filing-status-age-blind',
  snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  locatorIncludes: 'January 1 birthday examples for ages 19 and 24',
} as const;

export interface Phase1QualifyingChildAgeIndependentGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: 2025;
  readonly sourceAuthorities: readonly [typeof PUBLICATION_501_2025_AUTHORITY];
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly expected: {
    readonly classification: 'qualifying_child' | 'not_qualified';
    readonly reasonIncludes?: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1QualifyingChildAgeIndependentGoldenLock, 'fixtureFingerprint'>;

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-GOLD-2025-QC-AGE-19-JAN-1-BOUNDARY-001',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [PUBLICATION_501_2025_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2007-01-01',
      isFullTimeStudent: false,
      fullTimeStudentMonths: 0,
      isPermanentlyAndTotallyDisabled: false,
      // At the Publication 501 exact gross-income limit, an age-failing child
      // cannot fall through into qualifying-relative status.
      grossIncomeCents: 520_000,
    },
    expected: {
      classification: 'not_qualified',
      reasonIncludes: 'age or student test',
    },
  },
  {
    id: 'PH1-GOLD-2025-QC-AGE-19-JAN-2-BOUNDARY-002',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [PUBLICATION_501_2025_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2007-01-02',
      isFullTimeStudent: false,
      fullTimeStudentMonths: 0,
      isPermanentlyAndTotallyDisabled: false,
      grossIncomeCents: 520_000,
    },
    expected: { classification: 'qualifying_child' },
  },
  {
    id: 'PH1-GOLD-2025-QC-AGE-24-JAN-1-STUDENT-BOUNDARY-003',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [PUBLICATION_501_2025_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2002-01-01',
      isFullTimeStudent: true,
      fullTimeStudentMonths: 5,
      isPermanentlyAndTotallyDisabled: false,
      grossIncomeCents: 520_000,
    },
    expected: {
      classification: 'not_qualified',
      reasonIncludes: 'age or student test',
    },
  },
  {
    id: 'PH1-GOLD-2025-QC-AGE-24-JAN-2-FIVE-MONTH-STUDENT-004',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [PUBLICATION_501_2025_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2002-01-02',
      isFullTimeStudent: true,
      fullTimeStudentMonths: 5,
      isPermanentlyAndTotallyDisabled: false,
      grossIncomeCents: 520_000,
    },
    expected: { classification: 'qualifying_child' },
  },
  {
    id: 'PH1-GOLD-2025-QC-AGE-24-FOUR-MONTH-STUDENT-005',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [PUBLICATION_501_2025_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2002-01-02',
      isFullTimeStudent: true,
      fullTimeStudentMonths: 4,
      isPermanentlyAndTotallyDisabled: false,
      grossIncomeCents: 520_000,
    },
    expected: {
      classification: 'not_qualified',
      reasonIncludes: 'age or student test',
    },
  },
  {
    id: 'PH1-GOLD-2025-QC-PERMANENT-DISABILITY-ANY-AGE-006',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [PUBLICATION_501_2025_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2000-01-02',
      isFullTimeStudent: false,
      fullTimeStudentMonths: 0,
      isPermanentlyAndTotallyDisabled: true,
      grossIncomeCents: 520_000,
    },
    expected: { classification: 'qualifying_child' },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2025-QC-AGE-19-JAN-1-BOUNDARY-001': 'fnv1a-32:05245490',
  'PH1-GOLD-2025-QC-AGE-19-JAN-2-BOUNDARY-002': 'fnv1a-32:0ed7be8d',
  'PH1-GOLD-2025-QC-AGE-24-JAN-1-STUDENT-BOUNDARY-003': 'fnv1a-32:076cc167',
  'PH1-GOLD-2025-QC-AGE-24-JAN-2-FIVE-MONTH-STUDENT-004': 'fnv1a-32:a9d52715',
  'PH1-GOLD-2025-QC-AGE-24-FOUR-MONTH-STUDENT-005': 'fnv1a-32:02b863ea',
  'PH1-GOLD-2025-QC-PERMANENT-DISABILITY-ANY-AGE-006': 'fnv1a-32:e8c44e2f',
};

export const PHASE1_2025_QUALIFYING_CHILD_AGE_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1QualifyingChildAgeIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
