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
  locatorIncludes: 'required hospital stay after birth',
} as const;

const PUBLICATION_2025_AUTHORITY = {
  id: 'irs.pub-501.2025.qualifying-child-residency',
  snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  locatorIncludes: 'required hospital stay after birth',
} as const;

const STATUTE_AUTHORITY = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: '26 U.S.C. § 152(a), (c), (d), and (e)',
} as const;

type SourceAuthority = typeof REGULATION_AUTHORITY
  | typeof PUBLICATION_2024_AUTHORITY
  | typeof PUBLICATION_2025_AUTHORITY
  | typeof STATUTE_AUTHORITY;

export interface Phase1HospitalTemporaryAbsenceIndependentGoldenLock {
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

type LockDraft = Omit<Phase1HospitalTemporaryAbsenceIndependentGoldenLock, 'fixtureFingerprint'>;

function makeLock(args: {
  id: string;
  taxYear: 2024 | 2025 | 2026;
  residencyNightsWithTaxpayer: number;
  firstNight: string;
  lastNight?: string;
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
      relationship: 'daughter',
      dateOfBirth: `${args.taxYear}-07-02`,
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'required_birth_hospital_stay',
      qualifyingChildRequiredHospitalStay: true,
      qualifyingChildHospitalFirstNight: `${args.taxYear}-07-02`,
      qualifyingChildFirstNightHomeAfterHospital: `${args.taxYear}-07-12`,
      qualifyingChildHospitalNightsWithTaxpayer: 2,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
      residencyNightsWithTaxpayer: args.residencyNightsWithTaxpayer,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: args.firstNight,
        lastNight: args.lastNight ?? args.firstNight,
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
    id: 'PH1-GOLD-2024-BIRTH-HOSPITAL-TEMP-ABSENCE-THRESHOLD-001',
    taxYear: 2024,
    residencyNightsWithTaxpayer: 80,
    firstNight: '2024-07-20',
    lastNight: '2024-07-23',
    returnExpected: true,
    sourceAuthorities: [REGULATION_AUTHORITY, PUBLICATION_2024_AUTHORITY],
    expected: {
      classification: 'qualifying_child',
      headOfHousehold: true,
    },
  }),
  makeLock({
    id: 'PH1-GOLD-2025-BIRTH-HOSPITAL-TEMP-ABSENCE-BELOW-THRESHOLD-002',
    taxYear: 2025,
    residencyNightsWithTaxpayer: 79,
    firstNight: '2025-07-20',
    lastNight: '2025-07-23',
    returnExpected: true,
    sourceAuthorities: [REGULATION_AUTHORITY, PUBLICATION_2025_AUTHORITY],
    expected: { classification: 'qualifying_relative', headOfHousehold: false },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-THRESHOLD-003',
    taxYear: 2026,
    residencyNightsWithTaxpayer: 80,
    firstNight: '2026-07-20',
    lastNight: '2026-07-23',
    returnExpected: true,
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: {
      classification: 'qualifying_child',
      headOfHousehold: true,
    },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-NONRETURN-004',
    taxYear: 2026,
    residencyNightsWithTaxpayer: 80,
    firstNight: '2026-07-20',
    lastNight: '2026-07-23',
    returnExpected: false,
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: { classification: 'qualifying_relative', headOfHousehold: false },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-RETURN-UNRESOLVED-005',
    taxYear: 2026,
    residencyNightsWithTaxpayer: 80,
    firstNight: '2026-07-20',
    lastNight: '2026-07-23',
    returnExpected: null,
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'post-hospital temporary-absence return expectation must be resolved',
    },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-HOME-NOT-MAINTAINED-006',
    taxYear: 2026,
    residencyNightsWithTaxpayer: 80,
    firstNight: '2026-07-20',
    lastNight: '2026-07-23',
    returnExpected: true,
    homeMaintained: false,
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: { classification: 'qualifying_child', headOfHousehold: false },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-OVERLAP-007',
    taxYear: 2026,
    residencyNightsWithTaxpayer: 80,
    firstNight: '2026-07-10',
    lastNight: '2026-07-13',
    returnExpected: true,
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'first night at the taxpayer’s home',
    },
  }),
  makeLock({
    id: 'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-UNREVIEWED-008',
    taxYear: 2026,
    residencyNightsWithTaxpayer: 80,
    firstNight: '2026-07-20',
    lastNight: '2026-07-23',
    returnExpected: true,
    evidenceReviewed: false,
    sourceAuthorities: [REGULATION_AUTHORITY, STATUTE_AUTHORITY],
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'require independent evidence review',
    },
  }),
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2024-BIRTH-HOSPITAL-TEMP-ABSENCE-THRESHOLD-001': 'fnv1a-32:310ccdfe',
  'PH1-GOLD-2025-BIRTH-HOSPITAL-TEMP-ABSENCE-BELOW-THRESHOLD-002': 'fnv1a-32:3fa749bf',
  'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-THRESHOLD-003': 'fnv1a-32:1290df90',
  'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-NONRETURN-004': 'fnv1a-32:fd59c3cd',
  'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-RETURN-UNRESOLVED-005': 'fnv1a-32:a0604595',
  'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-HOME-NOT-MAINTAINED-006': 'fnv1a-32:f6c5d154',
  'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-OVERLAP-007': 'fnv1a-32:c9c5bed0',
  'PH1-GOLD-2026-BIRTH-HOSPITAL-TEMP-ABSENCE-UNREVIEWED-008': 'fnv1a-32:be24d30c',
};

export const PHASE1_HOSPITAL_TEMPORARY_ABSENCE_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1HospitalTemporaryAbsenceIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
