import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

export type Phase1UnresolvedResidencyTaxYear = 2024 | 2025 | 2026;

type SourceAuthority = {
  readonly id: string;
  readonly snapshotSha256: string;
  readonly snapshotRef: string;
  readonly locatorIncludes: string;
};

const PUBLICATION_2024_RESIDENCY: SourceAuthority = {
  id: 'irs.pub-501.2024.qualifying-child-residency',
  snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  locatorIncludes: 'children born or died during the year',
};

const PUBLICATION_2025_RESIDENCY: SourceAuthority = {
  id: 'irs.pub-501.2025.qualifying-child-residency',
  snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  locatorIncludes: 'children born or died during the year',
};

const STATUTE_2026: SourceAuthority = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: '26 U.S.C. § 152(a), (c), (d), and (e)',
};

const PROPOSED_REGULATION: SourceAuthority = {
  id: 'irs.reg-137604-07.proposed-qualifying-child-rules',
  snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  locatorIncludes: 'birth/death and adoption/placement periods',
};

const PUBLICATION_2024_SECTION152E: SourceAuthority = {
  id: 'irs.pub-501.2024.qualifying-child-section152e',
  snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  locatorIncludes: 'four § 152(e) conditions',
};

const PUBLICATION_2025_SECTION152E: SourceAuthority = {
  id: 'irs.pub-501.2025.qualifying-child-section152e',
  snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  locatorIncludes: 'four § 152(e) conditions',
};

const FORM_8332_2024: SourceAuthority = {
  id: 'irs.form-8332.2018.section152e-release',
  snapshotSha256: '61a06e5e6482c816fdd3f20736c3d48fc56aa981652b498b24d244c0758a81e2',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/f8332--2018.pdf',
  locatorIncludes: 'applicable retained form revision for 2024',
};

const FORM_8332_2025: SourceAuthority = {
  id: 'irs.form-8332.2025.section152e-release',
  snapshotSha256: '527e99ce5812bfcb61cde80dcac3858f7dde5cfcbd74f894f6deb1a7472089f7',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/f8332--2025.pdf',
  locatorIncludes: 'conditions, child-credit-only scope',
};

const SOURCES_BY_YEAR: Readonly<Record<Phase1UnresolvedResidencyTaxYear, readonly SourceAuthority[]>> = {
  2024: [PUBLICATION_2024_RESIDENCY, PROPOSED_REGULATION],
  2025: [PUBLICATION_2025_RESIDENCY, PROPOSED_REGULATION],
  2026: [STATUTE_2026, PROPOSED_REGULATION],
};

export interface Phase1UnresolvedResidencyInteractionLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: Phase1UnresolvedResidencyTaxYear;
  readonly sourceAuthorities: readonly SourceAuthority[];
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly expected: {
    readonly classification: 'needs_review';
    readonly reasonIncludes: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1UnresolvedResidencyInteractionLock, 'fixtureFingerprint'>;

function createInteractionLock(args: {
  readonly id: string;
  readonly taxYear: Phase1UnresolvedResidencyTaxYear;
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly reasonIncludes: string;
  readonly sourceAuthorities?: readonly SourceAuthority[];
}): LockDraft {
  return {
    id: args.id,
    revision: 1,
    taxYear: args.taxYear,
    sourceAuthorities: args.sourceAuthorities ?? SOURCES_BY_YEAR[args.taxYear],
    dependentFacts: args.dependentFacts,
    expected: {
      classification: 'needs_review',
      reasonIncludes: args.reasonIncludes,
    },
  };
}

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-2024-003',
    revision: 1,
    taxYear: 2024,
    sourceAuthorities: [{
      id: 'irs.pub-501.2024.qualifying-child-residency',
      snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
      locatorIncludes: 'required hospital stay after birth',
    }],
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2024-01-01',
      dateOfDeath: '2024-01-02',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'required_birth_hospital_stay',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildRequiredHospitalStay: true,
      qualifyingChildHospitalFirstNight: '2024-01-01',
      qualifyingChildFirstNightHomeAfterHospital: '2024-01-03',
      qualifyingChildHospitalNightsWithTaxpayer: 0,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'must precede the child’s death date',
    },
  },
  {
    id: 'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-2025-004',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [{
      id: 'irs.pub-501.2025.qualifying-child-residency',
      snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
      locatorIncludes: 'required hospital stay after birth',
    }],
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2025-01-01',
      dateOfDeath: '2025-01-02',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'required_birth_hospital_stay',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildRequiredHospitalStay: true,
      qualifyingChildHospitalFirstNight: '2025-01-01',
      qualifyingChildFirstNightHomeAfterHospital: '2025-01-03',
      qualifyingChildHospitalNightsWithTaxpayer: 0,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'must precede the child’s death date',
    },
  },
  {
    id: 'PH1-UNRESOLVED-TEMPORARY-ABSENCE-OVERLAP-2024-005',
    revision: 1,
    taxYear: 2024,
    sourceAuthorities: [{
      id: 'irs.pub-501.2024.qualifying-child-residency',
      snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
      locatorIncludes: 'temporary absences',
    }],
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 170,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [
        { firstNight: '2024-05-01', lastNight: '2024-05-10', absentPerson: 'dependent', reason: 'education', returnExpected: true, homeMaintained: true },
        { firstNight: '2024-05-08', lastNight: '2024-05-15', absentPerson: 'taxpayer', reason: 'business', returnExpected: true, homeMaintained: true },
      ],
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'Temporary-absence periods cannot overlap or be out of order',
    },
  },
  {
    id: 'PH1-UNRESOLVED-TEMPORARY-ABSENCE-OVERLAP-2025-006',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [{
      id: 'irs.pub-501.2025.qualifying-child-residency',
      snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
      snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
      locatorIncludes: 'temporary absences',
    }],
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 170,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [
        { firstNight: '2025-05-01', lastNight: '2025-05-10', absentPerson: 'dependent', reason: 'education', returnExpected: true, homeMaintained: true },
        { firstNight: '2025-05-08', lastNight: '2025-05-15', absentPerson: 'taxpayer', reason: 'business', returnExpected: true, homeMaintained: true },
      ],
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'Temporary-absence periods cannot overlap or be out of order',
    },
  },
  createInteractionLock({
    id: 'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-SAME-HOME-NIGHT-2024-007',
    taxYear: 2024,
    dependentFacts: {
      relationship: 'daughter',
      dateOfBirth: '2024-07-02',
      dateOfDeath: '2024-07-12',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'required_birth_hospital_stay',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildRequiredHospitalStay: true,
      qualifyingChildHospitalFirstNight: '2024-07-02',
      qualifyingChildFirstNightHomeAfterHospital: '2024-07-12',
      qualifyingChildHospitalNightsWithTaxpayer: 0,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
    },
    reasonIncludes: 'must precede the child’s death date',
  }),
  createInteractionLock({
    id: 'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-SAME-HOME-NIGHT-2025-008',
    taxYear: 2025,
    dependentFacts: {
      relationship: 'daughter',
      dateOfBirth: '2025-07-02',
      dateOfDeath: '2025-07-12',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'required_birth_hospital_stay',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildRequiredHospitalStay: true,
      qualifyingChildHospitalFirstNight: '2025-07-02',
      qualifyingChildFirstNightHomeAfterHospital: '2025-07-12',
      qualifyingChildHospitalNightsWithTaxpayer: 0,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
    },
    reasonIncludes: 'must precede the child’s death date',
  }),
  createInteractionLock({
    id: 'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-BEFORE-DISCHARGE-2026-009',
    taxYear: 2026,
    dependentFacts: {
      relationship: 'daughter',
      dateOfBirth: '2026-07-02',
      dateOfDeath: '2026-07-11',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'required_birth_hospital_stay',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildRequiredHospitalStay: true,
      qualifyingChildHospitalFirstNight: '2026-07-02',
      qualifyingChildFirstNightHomeAfterHospital: '2026-07-12',
      qualifyingChildHospitalNightsWithTaxpayer: 0,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
    },
    reasonIncludes: 'must precede the child’s death date',
  }),
  createInteractionLock({
    id: 'PH1-UNRESOLVED-TEMPORARY-ABSENCE-OVERLAP-2026-010',
    taxYear: 2026,
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 170,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [
        { firstNight: '2026-05-01', lastNight: '2026-05-10', absentPerson: 'dependent', reason: 'education', returnExpected: true, homeMaintained: true },
        { firstNight: '2026-05-10', lastNight: '2026-05-15', absentPerson: 'taxpayer', reason: 'business', returnExpected: true, homeMaintained: true },
      ],
    },
    reasonIncludes: 'Temporary-absence periods cannot overlap or be out of order',
  }),
  ...([2024, 2025, 2026] as const).map((taxYear) => createInteractionLock({
    id: `PH1-UNRESOLVED-PLACEMENT-KIDNAPPING-${taxYear}-011`,
    taxYear,
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: `${taxYear}-07-01`,
      residencyNightsWithTaxpayer: 100,
      residencyNightsWithTaxpayerSincePlacement: 50,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: `${taxYear}-04-01`,
        returnDate: null,
        deathDeterminationDate: null,
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 90,
        nightsWithTaxpayerAfterReturn: null,
      },
      qualifyingChildKidnappingEvidenceReviewed: true,
    },
    reasonIncludes: 'Adoption or foster placement combined with kidnapping or an IRC § 152(e) claim needs a dedicated interaction analysis',
  })),
  ...([2024, 2025, 2026] as const).map((taxYear) => createInteractionLock({
    id: `PH1-UNRESOLVED-PLACEMENT-SECTION152E-${taxYear}-012`,
    taxYear,
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: `${taxYear}-07-01`,
      residencyNightsWithTaxpayer: 100,
      residencyNightsWithTaxpayerSincePlacement: 50,
      // An intentionally unadjudicated § 152(e) package must trip the
      // interaction blocker before any field can authorize a tax result.
      qualifyingChildSection152eFacts: {} as NonNullable<FamilyDependentFacts['qualifyingChildSection152eFacts']>,
    },
    sourceAuthorities: taxYear === 2024
      ? [PUBLICATION_2024_SECTION152E, FORM_8332_2024, PROPOSED_REGULATION]
      : taxYear === 2025
        ? [PUBLICATION_2025_SECTION152E, FORM_8332_2025, PROPOSED_REGULATION]
        : [STATUTE_2026, PROPOSED_REGULATION],
    reasonIncludes: 'Adoption or foster placement combined with kidnapping or an IRC § 152(e) claim needs a dedicated interaction analysis',
  })),
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-2024-003': 'fnv1a-32:b15ce456',
  'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-2025-004': 'fnv1a-32:61c496a3',
  'PH1-UNRESOLVED-TEMPORARY-ABSENCE-OVERLAP-2024-005': 'fnv1a-32:5ac13bf5',
  'PH1-UNRESOLVED-TEMPORARY-ABSENCE-OVERLAP-2025-006': 'fnv1a-32:0f656f74',
  'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-SAME-HOME-NIGHT-2024-007': 'fnv1a-32:f914e35f',
  'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-SAME-HOME-NIGHT-2025-008': 'fnv1a-32:e02f57ac',
  'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-BEFORE-DISCHARGE-2026-009': 'fnv1a-32:cc160f4c',
  'PH1-UNRESOLVED-TEMPORARY-ABSENCE-OVERLAP-2026-010': 'fnv1a-32:601aa93f',
  'PH1-UNRESOLVED-PLACEMENT-KIDNAPPING-2024-011': 'fnv1a-32:411adb3f',
  'PH1-UNRESOLVED-PLACEMENT-KIDNAPPING-2025-011': 'fnv1a-32:b6fa65e9',
  'PH1-UNRESOLVED-PLACEMENT-KIDNAPPING-2026-011': 'fnv1a-32:169c2400',
  'PH1-UNRESOLVED-PLACEMENT-SECTION152E-2024-012': 'fnv1a-32:cc392dba',
  'PH1-UNRESOLVED-PLACEMENT-SECTION152E-2025-012': 'fnv1a-32:0c2b3597',
  'PH1-UNRESOLVED-PLACEMENT-SECTION152E-2026-012': 'fnv1a-32:ec2ddae2',
};

export const PHASE1_UNRESOLVED_RESIDENCY_INTERACTION_LOCKS: readonly Phase1UnresolvedResidencyInteractionLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
