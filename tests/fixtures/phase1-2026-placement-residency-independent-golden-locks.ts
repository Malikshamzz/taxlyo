import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

const REGULATION_AUTHORITY = {
  id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
  snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  locatorIncludes: 'adoption/placement periods',
} as const;

const STATUTE_AUTHORITY = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: '26 U.S.C. § 152(a), (c), (d), and (e)',
} as const;

export interface Phase1PlacementResidencyIndependentGoldenLock {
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
    readonly classification: 'qualifying_child' | 'qualifying_relative';
    readonly reasonIncludes?: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1PlacementResidencyIndependentGoldenLock, 'fixtureFingerprint'>;

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-GOLD-2026-LAWFUL-ADOPTION-PLACEMENT-92-OF-183-001',
    revision: 1,
    taxYear: 2026,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      relationship: 'son',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: '2026-07-02',
      residencyNightsWithTaxpayer: 92,
      residencyNightsWithTaxpayerSincePlacement: 92,
    },
    expected: { classification: 'qualifying_child' },
  },
  {
    id: 'PH1-GOLD-2026-LAWFUL-ADOPTION-PLACEMENT-91-OF-183-002',
    revision: 1,
    taxYear: 2026,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      relationship: 'son',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: '2026-07-02',
      residencyNightsWithTaxpayer: 91,
      residencyNightsWithTaxpayerSincePlacement: 91,
    },
    expected: { classification: 'qualifying_relative' },
  },
  {
    id: 'PH1-GOLD-2026-ELIGIBLE-FOSTER-PLACEMENT-92-OF-183-003',
    revision: 1,
    taxYear: 2026,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      relationship: 'foster_child',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'eligible_foster',
      qualifyingChildPlacementDate: '2026-07-02',
      residencyNightsWithTaxpayer: 92,
      residencyNightsWithTaxpayerSincePlacement: 92,
    },
    expected: { classification: 'qualifying_child' },
  },
  {
    id: 'PH1-GOLD-2026-ELIGIBLE-FOSTER-PLACEMENT-91-OF-183-004',
    revision: 1,
    taxYear: 2026,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      relationship: 'foster_child',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'eligible_foster',
      qualifyingChildPlacementDate: '2026-07-02',
      residencyNightsWithTaxpayer: 91,
      residencyNightsWithTaxpayerSincePlacement: 91,
    },
    expected: { classification: 'qualifying_relative' },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2026-LAWFUL-ADOPTION-PLACEMENT-92-OF-183-001': 'fnv1a-32:c7909903',
  'PH1-GOLD-2026-LAWFUL-ADOPTION-PLACEMENT-91-OF-183-002': 'fnv1a-32:b674766d',
  'PH1-GOLD-2026-ELIGIBLE-FOSTER-PLACEMENT-92-OF-183-003': 'fnv1a-32:f2d4a64d',
  'PH1-GOLD-2026-ELIGIBLE-FOSTER-PLACEMENT-91-OF-183-004': 'fnv1a-32:fa087b6d',
};

export const PHASE1_2026_PLACEMENT_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1PlacementResidencyIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
