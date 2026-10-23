import { deepFreeze } from '@/engines/tax/accuracy/integrity';

const REGULATION_AUTHORITY = {
  id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
  snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  locatorIncludes: 'birth/death',
} as const;

const STATUTE_AUTHORITY = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: '26 U.S.C. § 152(a), (c), (d), and (e)',
} as const;

export interface Phase1DeathYearResidencyIndependentGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: 2026;
  readonly sourceAuthorities: readonly (
    | typeof REGULATION_AUTHORITY
    | typeof STATUTE_AUTHORITY
  )[];
  readonly input: {
    readonly dateOfBirth: string;
    readonly dateOfDeath: string;
    readonly wasAliveAtTaxYearEnd: boolean;
    readonly residencyNightsWithTaxpayer: number;
  };
  readonly expected: {
    readonly classification: 'qualifying_child' | 'qualifying_relative' | 'needs_review';
    readonly reasonIncludes?: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1DeathYearResidencyIndependentGoldenLock, 'fixtureFingerprint'>;

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-GOLD-2026-DEATH-ALIVE-PERIOD-92-OF-183-001',
    revision: 1,
    taxYear: 2026,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    input: {
      dateOfBirth: '2015-03-10',
      dateOfDeath: '2026-07-02',
      wasAliveAtTaxYearEnd: false,
      residencyNightsWithTaxpayer: 92,
    },
    expected: { classification: 'qualifying_child' },
  },
  {
    id: 'PH1-GOLD-2026-DEATH-ALIVE-PERIOD-91-OF-183-002',
    revision: 1,
    taxYear: 2026,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    input: {
      dateOfBirth: '2015-03-10',
      dateOfDeath: '2026-07-02',
      wasAliveAtTaxYearEnd: false,
      residencyNightsWithTaxpayer: 91,
    },
    expected: { classification: 'qualifying_relative' },
  },
  {
    id: 'PH1-GOLD-2026-DEATH-CONTRADICTORY-LIVENESS-003',
    revision: 1,
    taxYear: 2026,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    input: {
      dateOfBirth: '2015-03-10',
      dateOfDeath: '2026-07-02',
      wasAliveAtTaxYearEnd: true,
      residencyNightsWithTaxpayer: 92,
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'cannot have a death date during the tax year and also be recorded alive at year end',
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2026-DEATH-ALIVE-PERIOD-92-OF-183-001': 'fnv1a-32:06d7bebb',
  'PH1-GOLD-2026-DEATH-ALIVE-PERIOD-91-OF-183-002': 'fnv1a-32:1818d874',
  'PH1-GOLD-2026-DEATH-CONTRADICTORY-LIVENESS-003': 'fnv1a-32:824ef359',
};

export const PHASE1_2026_DEATH_YEAR_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1DeathYearResidencyIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
