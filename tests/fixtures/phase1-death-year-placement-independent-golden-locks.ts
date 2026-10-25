import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

export type Phase1DeathYearPlacementTaxYear = 2024 | 2025 | 2026;

type PlacementAuthorityLock = {
  readonly id:
    | 'irs.pub-501.2024.qualifying-child-placement-residency'
    | 'irs.pub-501.2025.qualifying-child-placement-residency'
    | 'usc.26.152.dependents'
    | 'irs.reg-137604-07.proposed-qualifying-child-rules';
  readonly snapshotSha256: string;
  readonly snapshotRef: string;
  readonly locatorIncludes: string;
};

export interface Phase1DeathYearPlacementLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: Phase1DeathYearPlacementTaxYear;
  readonly sourceAuthorities: readonly PlacementAuthorityLock[];
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly expected: {
    readonly classification: 'qualifying_child' | 'qualifying_relative';
    readonly reasonIncludes: string;
    readonly headOfHousehold?: boolean;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1DeathYearPlacementLock, 'fixtureFingerprint'>;

const PROPOSED_REGULATION = {
  id: 'irs.reg-137604-07.proposed-qualifying-child-rules',
  snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  locatorIncludes: 'qualifying-child post-placement window',
} as const;

function makeLock(args: {
  id: string;
  taxYear: Phase1DeathYearPlacementTaxYear;
  deathDate: string;
  residencyNights: 15 | 16;
  sourceAuthorities: readonly PlacementAuthorityLock[];
  expected: LockDraft['expected'];
}): LockDraft {
  return {
    id: args.id,
    revision: 1,
    taxYear: args.taxYear,
    sourceAuthorities: args.sourceAuthorities,
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: args.deathDate,
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: `${args.taxYear}-07-01`,
      residencyNightsWithTaxpayer: args.residencyNights,
      residencyNightsWithTaxpayerSincePlacement: args.residencyNights,
    },
    expected: args.expected,
  };
}

const LOCK_DRAFTS: readonly LockDraft[] = [
  makeLock({
    id: 'PH1-GOLD-DEATH-PLACEMENT-2024-15-OF-30-BELOW-001',
    taxYear: 2024,
    deathDate: '2024-07-30',
    residencyNights: 15,
    sourceAuthorities: [{
      id: 'irs.pub-501.2024.qualifying-child-placement-residency',
      snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
      locatorIncludes: 'main-home period since placement',
    }, PROPOSED_REGULATION],
    expected: {
      classification: 'qualifying_relative',
      reasonIncludes: 'All modeled qualifying-relative tests passed.',
    },
  }),
  makeLock({
    id: 'PH1-GOLD-DEATH-PLACEMENT-2024-16-OF-30-ABOVE-002',
    taxYear: 2024,
    deathDate: '2024-07-30',
    residencyNights: 16,
    sourceAuthorities: [{
      id: 'irs.pub-501.2024.qualifying-child-placement-residency',
      snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
      locatorIncludes: 'main-home period since placement',
    }, PROPOSED_REGULATION],
    expected: {
      classification: 'qualifying_child',
      reasonIncludes: 'All modeled qualifying-child tests passed.',
      headOfHousehold: true,
    },
  }),
  makeLock({
    id: 'PH1-GOLD-DEATH-PLACEMENT-2025-15-OF-30-BELOW-003',
    taxYear: 2025,
    deathDate: '2025-07-30',
    residencyNights: 15,
    sourceAuthorities: [{
      id: 'irs.pub-501.2025.qualifying-child-placement-residency',
      snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
      locatorIncludes: 'main-home period since placement',
    }, PROPOSED_REGULATION],
    expected: {
      classification: 'qualifying_relative',
      reasonIncludes: 'All modeled qualifying-relative tests passed.',
    },
  }),
  makeLock({
    id: 'PH1-GOLD-DEATH-PLACEMENT-2025-16-OF-30-ABOVE-004',
    taxYear: 2025,
    deathDate: '2025-07-30',
    residencyNights: 16,
    sourceAuthorities: [{
      id: 'irs.pub-501.2025.qualifying-child-placement-residency',
      snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
      locatorIncludes: 'main-home period since placement',
    }, PROPOSED_REGULATION],
    expected: {
      classification: 'qualifying_child',
      reasonIncludes: 'All modeled qualifying-child tests passed.',
      headOfHousehold: true,
    },
  }),
  makeLock({
    id: 'PH1-GOLD-DEATH-PLACEMENT-2026-15-OF-30-BELOW-005',
    taxYear: 2026,
    deathDate: '2026-07-30',
    residencyNights: 15,
    sourceAuthorities: [{
      id: 'usc.26.152.dependents',
      snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
      locatorIncludes: '§ 152(c)(1)(B)',
    }, PROPOSED_REGULATION],
    expected: {
      classification: 'qualifying_relative',
      reasonIncludes: 'All modeled qualifying-relative tests passed.',
    },
  }),
  makeLock({
    id: 'PH1-GOLD-DEATH-PLACEMENT-2026-16-OF-30-ABOVE-006',
    taxYear: 2026,
    deathDate: '2026-07-30',
    residencyNights: 16,
    sourceAuthorities: [{
      id: 'usc.26.152.dependents',
      snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
      locatorIncludes: '§ 152(c)(1)(B)',
    }, PROPOSED_REGULATION],
    expected: {
      classification: 'qualifying_child',
      reasonIncludes: 'All modeled qualifying-child tests passed.',
      headOfHousehold: true,
    },
  }),
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-DEATH-PLACEMENT-2024-15-OF-30-BELOW-001': 'fnv1a-32:86c585ea',
  'PH1-GOLD-DEATH-PLACEMENT-2024-16-OF-30-ABOVE-002': 'fnv1a-32:582ef8e6',
  'PH1-GOLD-DEATH-PLACEMENT-2025-15-OF-30-BELOW-003': 'fnv1a-32:b7e0c782',
  'PH1-GOLD-DEATH-PLACEMENT-2025-16-OF-30-ABOVE-004': 'fnv1a-32:16f5e3d6',
  'PH1-GOLD-DEATH-PLACEMENT-2026-15-OF-30-BELOW-005': 'fnv1a-32:5a0ef482',
  'PH1-GOLD-DEATH-PLACEMENT-2026-16-OF-30-ABOVE-006': 'fnv1a-32:180017fe',
};

export const PHASE1_DEATH_YEAR_PLACEMENT_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1DeathYearPlacementLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
