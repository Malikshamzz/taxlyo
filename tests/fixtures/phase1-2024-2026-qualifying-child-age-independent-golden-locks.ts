import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';
import { PHASE1_2025_QUALIFYING_CHILD_AGE_INDEPENDENT_GOLDEN_LOCKS } from './phase1-2025-qualifying-child-age-independent-golden-locks';

const PUBLICATION_501_2024_AUTHORITY = {
  id: 'irs.pub-501.2024.filing-status-age-blind',
  snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  locatorIncludes: 'January 1 birthday age convention',
} as const;

const PUBLICATION_501_LATEST_AUTHORITY = {
  id: 'irs.pub.501.filing-status-dependents',
  snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  locatorIncludes: 'January 1 birthday examples for ages 19 and 24',
} as const;

const US_CODE_2026_AUTHORITY = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: '§ 152(c)(3)(A)–(B)',
} as const;

interface AgeBoundaryCase {
  readonly suffix: string;
  readonly scenario: 'age19Boundary' | 'age19Under' | 'age24Boundary' | 'age24Under' | 'fourMonthStudent' | 'permanentDisability';
  readonly expected: {
    readonly classification: 'qualifying_child' | 'not_qualified';
    readonly reasonIncludes?: string;
  };
}

const AGE_BOUNDARY_CASES: readonly AgeBoundaryCase[] = [
  {
    suffix: 'AGE-19-JAN-1-BOUNDARY-001',
    scenario: 'age19Boundary',
    expected: { classification: 'not_qualified', reasonIncludes: 'age or student test' },
  },
  {
    suffix: 'AGE-19-JAN-2-BOUNDARY-002',
    scenario: 'age19Under',
    expected: { classification: 'qualifying_child' },
  },
  {
    suffix: 'AGE-24-JAN-1-STUDENT-BOUNDARY-003',
    scenario: 'age24Boundary',
    expected: { classification: 'not_qualified', reasonIncludes: 'age or student test' },
  },
  {
    suffix: 'AGE-24-JAN-2-FIVE-MONTH-STUDENT-004',
    scenario: 'age24Under',
    expected: { classification: 'qualifying_child' },
  },
  {
    suffix: 'AGE-24-FOUR-MONTH-STUDENT-005',
    scenario: 'fourMonthStudent',
    expected: { classification: 'not_qualified', reasonIncludes: 'age or student test' },
  },
  {
    suffix: 'PERMANENT-DISABILITY-ANY-AGE-006',
    scenario: 'permanentDisability',
    expected: { classification: 'qualifying_child' },
  },
];

const ANNUAL_SOURCES = [
  {
    taxYear: 2024,
    sourceAuthorities: [PUBLICATION_501_2024_AUTHORITY],
  },
  {
    taxYear: 2026,
    sourceAuthorities: [US_CODE_2026_AUTHORITY, PUBLICATION_501_LATEST_AUTHORITY],
  },
] as const;

type LockDraft = {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: 2024 | 2026;
  readonly sourceAuthorities: readonly (typeof PUBLICATION_501_2024_AUTHORITY | typeof PUBLICATION_501_LATEST_AUTHORITY | typeof US_CODE_2026_AUTHORITY)[];
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly expected: AgeBoundaryCase['expected'];
};

function ageBoundaryFacts(
  scenario: AgeBoundaryCase['scenario'],
  taxYear: number,
): Partial<FamilyDependentFacts> {
  const age19BirthdayYear = taxYear - 18;
  const age24BirthdayYear = taxYear - 23;

  switch (scenario) {
    case 'age19Boundary':
      return {
        dateOfBirth: `${age19BirthdayYear}-01-01`,
        isFullTimeStudent: false,
        fullTimeStudentMonths: 0,
        isPermanentlyAndTotallyDisabled: false,
        grossIncomeCents: 1_000_000,
      };
    case 'age19Under':
      return {
        dateOfBirth: `${age19BirthdayYear}-01-02`,
        isFullTimeStudent: false,
        fullTimeStudentMonths: 0,
        isPermanentlyAndTotallyDisabled: false,
        grossIncomeCents: 1_000_000,
      };
    case 'age24Boundary':
      return {
        dateOfBirth: `${age24BirthdayYear}-01-01`,
        isFullTimeStudent: true,
        fullTimeStudentMonths: 5,
        isPermanentlyAndTotallyDisabled: false,
        grossIncomeCents: 1_000_000,
      };
    case 'age24Under':
      return {
        dateOfBirth: `${age24BirthdayYear}-01-02`,
        isFullTimeStudent: true,
        fullTimeStudentMonths: 5,
        isPermanentlyAndTotallyDisabled: false,
        grossIncomeCents: 1_000_000,
      };
    case 'fourMonthStudent':
      return {
        dateOfBirth: `${age24BirthdayYear}-01-02`,
        isFullTimeStudent: true,
        fullTimeStudentMonths: 4,
        isPermanentlyAndTotallyDisabled: false,
        grossIncomeCents: 1_000_000,
      };
    case 'permanentDisability':
      return {
        dateOfBirth: `${taxYear - 25}-01-02`,
        isFullTimeStudent: false,
        fullTimeStudentMonths: 0,
        isPermanentlyAndTotallyDisabled: true,
        grossIncomeCents: 1_000_000,
      };
  }
}

const LOCK_DRAFTS: readonly LockDraft[] = ANNUAL_SOURCES.flatMap(({ taxYear, sourceAuthorities }) =>
  AGE_BOUNDARY_CASES.map((ageCase) => ({
    id: `PH1-GOLD-${taxYear}-QC-${ageCase.suffix}`,
    revision: 1,
    taxYear,
    sourceAuthorities,
    dependentFacts: ageBoundaryFacts(ageCase.scenario, taxYear),
    expected: ageCase.expected,
  })),
);

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2024-QC-AGE-19-JAN-1-BOUNDARY-001': 'fnv1a-32:794c4d88',
  'PH1-GOLD-2024-QC-AGE-19-JAN-2-BOUNDARY-002': 'fnv1a-32:b7a71365',
  'PH1-GOLD-2024-QC-AGE-24-JAN-1-STUDENT-BOUNDARY-003': 'fnv1a-32:2aa029f9',
  'PH1-GOLD-2024-QC-AGE-24-JAN-2-FIVE-MONTH-STUDENT-004': 'fnv1a-32:9655e055',
  'PH1-GOLD-2024-QC-AGE-24-FOUR-MONTH-STUDENT-005': 'fnv1a-32:d21baa2e',
  'PH1-GOLD-2024-QC-PERMANENT-DISABILITY-ANY-AGE-006': 'fnv1a-32:512eba9e',
  'PH1-GOLD-2026-QC-AGE-19-JAN-1-BOUNDARY-001': 'fnv1a-32:02c1561e',
  'PH1-GOLD-2026-QC-AGE-19-JAN-2-BOUNDARY-002': 'fnv1a-32:441e48cf',
  'PH1-GOLD-2026-QC-AGE-24-JAN-1-STUDENT-BOUNDARY-003': 'fnv1a-32:345ba287',
  'PH1-GOLD-2026-QC-AGE-24-JAN-2-FIVE-MONTH-STUDENT-004': 'fnv1a-32:b3769cbf',
  'PH1-GOLD-2026-QC-AGE-24-FOUR-MONTH-STUDENT-005': 'fnv1a-32:607bacd0',
  'PH1-GOLD-2026-QC-PERMANENT-DISABILITY-ANY-AGE-006': 'fnv1a-32:95cc4a93',
};

export const PHASE1_2024_2026_QUALIFYING_CHILD_AGE_INDEPENDENT_GOLDEN_LOCKS = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);

export const PHASE1_ALL_QUALIFYING_CHILD_AGE_INDEPENDENT_GOLDEN_LOCKS = deepFreeze([
  ...PHASE1_2024_2026_QUALIFYING_CHILD_AGE_INDEPENDENT_GOLDEN_LOCKS,
  ...PHASE1_2025_QUALIFYING_CHILD_AGE_INDEPENDENT_GOLDEN_LOCKS,
]);
