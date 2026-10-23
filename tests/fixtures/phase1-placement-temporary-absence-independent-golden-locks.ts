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

const PUB_501_2024_AUTHORITY = {
  id: 'irs.pub-501.2024.qualifying-child-placement-residency',
  snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  locatorIncludes: 'main-home period since placement',
} as const;

const PUB_501_2025_AUTHORITY = {
  id: 'irs.pub-501.2025.qualifying-child-placement-residency',
  snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  locatorIncludes: 'main-home period since placement',
} as const;

type SourceAuthority = typeof REGULATION_AUTHORITY
  | typeof STATUTE_AUTHORITY
  | typeof PUB_501_2024_AUTHORITY
  | typeof PUB_501_2025_AUTHORITY;

export interface Phase1PlacementTemporaryAbsenceIndependentGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: 2024 | 2025 | 2026;
  readonly baseScenarioId: 'FED-FAM-031';
  readonly sourceAuthorities: readonly SourceAuthority[];
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly expected: {
    readonly classification: 'qualifying_child' | 'qualifying_relative' | 'needs_review';
    readonly headOfHousehold?: boolean;
    readonly reasonIncludes?: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1PlacementTemporaryAbsenceIndependentGoldenLock, 'fixtureFingerprint'>;

function makeLock(args: {
  id: string;
  taxYear: 2024 | 2025 | 2026;
  placementDate: string;
  absenceFirstNight: string;
  absenceLastNight?: string;
  returnExpected: boolean | null;
  homeMaintained?: boolean | null;
  evidenceReviewed?: boolean;
  sourceAuthorities: readonly SourceAuthority[];
  expected: LockDraft['expected'];
}): LockDraft {
  return {
    id: args.id,
    revision: 1,
    taxYear: args.taxYear,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: args.sourceAuthorities,
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: args.placementDate,
      residencyNightsWithTaxpayer: 91,
      residencyNightsWithTaxpayerSincePlacement: 91,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: args.absenceFirstNight,
        lastNight: args.absenceLastNight ?? args.absenceFirstNight,
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected: args.returnExpected,
        homeMaintained: args.homeMaintained ?? true,
      }],
      qualifyingChildTemporaryAbsenceEvidenceReviewed: args.evidenceReviewed ?? true,
    },
    expected: args.expected,
  };
}

const LOCK_DRAFTS: readonly LockDraft[] = [
  makeLock({
    id: 'PH1-GOLD-2024-PLACEMENT-ABSENCE-92-OF-183-001',
    taxYear: 2024,
    placementDate: '2024-07-02',
    absenceFirstNight: '2024-08-01',
    returnExpected: true,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY, PUB_501_2024_AUTHORITY],
    expected: { classification: 'qualifying_child', headOfHousehold: true },
  }),
  makeLock({
    id: 'PH1-GOLD-2025-PLACEMENT-ABSENCE-92-OF-182-002',
    taxYear: 2025,
    placementDate: '2025-07-03',
    absenceFirstNight: '2025-08-01',
    returnExpected: true,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY, PUB_501_2025_AUTHORITY],
    expected: { classification: 'qualifying_child', headOfHousehold: true },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-PLACEMENT-ABSENCE-92-OF-183-003',
    taxYear: 2026,
    placementDate: '2026-07-02',
    absenceFirstNight: '2026-08-01',
    returnExpected: true,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    expected: { classification: 'qualifying_child', headOfHousehold: true },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-PLACEMENT-ABSENCE-NONRETURN-004',
    taxYear: 2026,
    placementDate: '2026-07-02',
    absenceFirstNight: '2026-08-01',
    returnExpected: false,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    expected: { classification: 'qualifying_relative', headOfHousehold: false },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-PLACEMENT-ABSENCE-UNRESOLVED-005',
    taxYear: 2026,
    placementDate: '2026-07-02',
    absenceFirstNight: '2026-08-01',
    returnExpected: null,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'post-placement temporary-absence return expectation must be resolved',
    },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-PLACEMENT-ABSENCE-UNREVIEWED-006',
    taxYear: 2026,
    placementDate: '2026-07-02',
    absenceFirstNight: '2026-08-01',
    returnExpected: true,
    evidenceReviewed: false,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'require independent evidence review',
    },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-PLACEMENT-ABSENCE-BEFORE-PLACEMENT-007',
    taxYear: 2026,
    placementDate: '2026-07-02',
    absenceFirstNight: '2026-07-01',
    returnExpected: true,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'from the placement date through year end',
    },
  }),
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2024-PLACEMENT-ABSENCE-92-OF-183-001': 'fnv1a-32:87d28cd8',
  'PH1-GOLD-2025-PLACEMENT-ABSENCE-92-OF-182-002': 'fnv1a-32:cbc1be52',
  'PH1-GOLD-2026-PLACEMENT-ABSENCE-92-OF-183-003': 'fnv1a-32:77a91deb',
  'PH1-GOLD-2026-PLACEMENT-ABSENCE-NONRETURN-004': 'fnv1a-32:b4778f71',
  'PH1-GOLD-2026-PLACEMENT-ABSENCE-UNRESOLVED-005': 'fnv1a-32:d4d6d94d',
  'PH1-GOLD-2026-PLACEMENT-ABSENCE-UNREVIEWED-006': 'fnv1a-32:6e30b454',
  'PH1-GOLD-2026-PLACEMENT-ABSENCE-BEFORE-PLACEMENT-007': 'fnv1a-32:237bbf4e',
};

export const PHASE1_PLACEMENT_TEMPORARY_ABSENCE_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1PlacementTemporaryAbsenceIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
