import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

const REGULATION_AUTHORITY = {
  id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
  snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  locatorIncludes: 'infant hospital stay',
} as const;

const PUBLICATION_2024_AUTHORITY = {
  id: 'irs.pub-501.2024.qualifying-child-residency',
  snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  locatorIncludes: 'more than half of the time alive',
} as const;

const PUBLICATION_2025_AUTHORITY = {
  id: 'irs.pub-501.2025.qualifying-child-residency',
  snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  locatorIncludes: 'more than half of the time alive',
} as const;

const STATUTE_AUTHORITY = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: '26 U.S.C. § 152(a), (c), (d), and (e)',
} as const;

type TaxYear = 2024 | 2025 | 2026;
type SourceAuthority = typeof REGULATION_AUTHORITY
  | typeof PUBLICATION_2024_AUTHORITY
  | typeof PUBLICATION_2025_AUTHORITY
  | typeof STATUTE_AUTHORITY;

export interface Phase1HospitalDeathIndependentGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: TaxYear;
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

type LockDraft = Omit<Phase1HospitalDeathIndependentGoldenLock, 'fixtureFingerprint'>;

function makeLock(args: {
  id: string;
  taxYear: TaxYear;
  birthDate: string;
  deathDate: string;
  hospitalFirstNight: string;
  firstHomeNight: string;
  hospitalNightsWithTaxpayer: number;
  residencyNightsWithTaxpayer: number;
  temporaryAbsence?: NonNullable<FamilyDependentFacts['qualifyingChildTemporaryAbsencePeriods']>[number];
  evidenceReviewed?: boolean;
  sourceAuthorities: readonly SourceAuthority[];
  expected: LockDraft['expected'];
}): LockDraft {
  const temporaryAbsencePeriods = args.temporaryAbsence ? [args.temporaryAbsence] : undefined;
  return {
    id: args.id,
    revision: 1,
    taxYear: args.taxYear,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: args.sourceAuthorities,
    dependentFacts: {
      relationship: 'daughter',
      dateOfBirth: args.birthDate,
      dateOfDeath: args.deathDate,
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'required_birth_hospital_stay',
      qualifyingChildRequiredHospitalStay: true,
      qualifyingChildHospitalFirstNight: args.hospitalFirstNight,
      qualifyingChildFirstNightHomeAfterHospital: args.firstHomeNight,
      qualifyingChildHospitalNightsWithTaxpayer: args.hospitalNightsWithTaxpayer,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
      residencyNightsWithTaxpayer: args.residencyNightsWithTaxpayer,
      ...(temporaryAbsencePeriods ? {
        qualifyingChildTemporaryAbsencePeriods: temporaryAbsencePeriods,
        qualifyingChildTemporaryAbsenceEvidenceReviewed: args.evidenceReviewed ?? true,
      } : {}),
    },
    expected: args.expected,
  };
}

const LOCK_DRAFTS: readonly LockDraft[] = [
  makeLock({
    id: 'PH1-GOLD-2024-BIRTH-HOSPITAL-DEATH-TEMP-ABSENCE-THRESHOLD-001',
    taxYear: 2024,
    birthDate: '2024-07-02',
    deathDate: '2024-09-30',
    hospitalFirstNight: '2024-07-02',
    firstHomeNight: '2024-07-12',
    hospitalNightsWithTaxpayer: 2,
    residencyNightsWithTaxpayer: 37,
    temporaryAbsence: {
      firstNight: '2024-07-20',
      lastNight: '2024-07-20',
      absentPerson: 'dependent',
      reason: 'education',
      returnExpected: true,
      homeMaintained: true,
    },
    sourceAuthorities: [REGULATION_AUTHORITY, PUBLICATION_2024_AUTHORITY],
    expected: {
      classification: 'qualifying_child',
      headOfHousehold: true,
    },
  }),
  makeLock({
    id: 'PH1-GOLD-2025-BIRTH-HOSPITAL-DEATH-TEMP-ABSENCE-BELOW-THRESHOLD-002',
    taxYear: 2025,
    birthDate: '2025-01-02',
    deathDate: '2025-04-02',
    hospitalFirstNight: '2025-01-02',
    firstHomeNight: '2025-01-12',
    hospitalNightsWithTaxpayer: 2,
    residencyNightsWithTaxpayer: 37,
    temporaryAbsence: {
      firstNight: '2025-03-01',
      lastNight: '2025-03-10',
      absentPerson: 'dependent',
      reason: 'education',
      returnExpected: false,
      homeMaintained: true,
    },
    sourceAuthorities: [REGULATION_AUTHORITY, PUBLICATION_2025_AUTHORITY],
    expected: {
      classification: 'qualifying_relative',
      headOfHousehold: false,
    },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-BIRTH-HOSPITAL-DEATH-TEMP-ABSENCE-THRESHOLD-003',
    taxYear: 2026,
    birthDate: '2026-06-01',
    deathDate: '2026-09-30',
    hospitalFirstNight: '2026-06-01',
    firstHomeNight: '2026-06-11',
    hospitalNightsWithTaxpayer: 2,
    residencyNightsWithTaxpayer: 52,
    temporaryAbsence: {
      firstNight: '2026-06-20',
      lastNight: '2026-06-21',
      absentPerson: 'dependent',
      reason: 'education',
      returnExpected: true,
      homeMaintained: true,
    },
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: {
      classification: 'qualifying_child',
      headOfHousehold: true,
    },
  }),
  makeLock({
    id: 'PH1-REVIEW-2026-BIRTH-HOSPITAL-DEATH-ON-FIRST-HOME-NIGHT-004',
    taxYear: 2026,
    birthDate: '2026-07-02',
    deathDate: '2026-07-12',
    hospitalFirstNight: '2026-07-02',
    firstHomeNight: '2026-07-12',
    hospitalNightsWithTaxpayer: 0,
    residencyNightsWithTaxpayer: 0,
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'must precede the child’s death date',
    },
  }),
  makeLock({
    id: 'PH1-REVIEW-2026-BIRTH-HOSPITAL-DEATH-DATE-ABSENCE-005',
    taxYear: 2026,
    birthDate: '2026-07-02',
    deathDate: '2026-09-30',
    hospitalFirstNight: '2026-07-02',
    firstHomeNight: '2026-07-12',
    hospitalNightsWithTaxpayer: 0,
    residencyNightsWithTaxpayer: 0,
    temporaryAbsence: {
      firstNight: '2026-09-29',
      lastNight: '2026-09-30',
      absentPerson: 'dependent',
      reason: 'education',
      returnExpected: true,
      homeMaintained: true,
    },
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'on or after the child’s death date',
    },
  }),
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2024-BIRTH-HOSPITAL-DEATH-TEMP-ABSENCE-THRESHOLD-001': 'fnv1a-32:ef6e6fd6',
  'PH1-GOLD-2025-BIRTH-HOSPITAL-DEATH-TEMP-ABSENCE-BELOW-THRESHOLD-002': 'fnv1a-32:3566a673',
  'PH1-GOLD-2026-BIRTH-HOSPITAL-DEATH-TEMP-ABSENCE-THRESHOLD-003': 'fnv1a-32:7be7c9c6',
  'PH1-REVIEW-2026-BIRTH-HOSPITAL-DEATH-ON-FIRST-HOME-NIGHT-004': 'fnv1a-32:c49d22d9',
  'PH1-REVIEW-2026-BIRTH-HOSPITAL-DEATH-DATE-ABSENCE-005': 'fnv1a-32:174a66ca',
};

export const PHASE1_HOSPITAL_DEATH_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1HospitalDeathIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
