import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

export type Phase1UnresolvedResidencyTaxYear = 2024 | 2025;

export interface Phase1UnresolvedResidencyInteractionLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: Phase1UnresolvedResidencyTaxYear;
  readonly sourceAuthorities: readonly {
    readonly id: string;
    readonly snapshotSha256: string;
    readonly snapshotRef: string;
    readonly locatorIncludes: string;
  }[];
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly expected: {
    readonly classification: 'needs_review';
    readonly reasonIncludes: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1UnresolvedResidencyInteractionLock, 'fixtureFingerprint'>;

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-UNRESOLVED-DEATH-YEAR-PLACEMENT-2024-001',
    revision: 1,
    taxYear: 2024,
    sourceAuthorities: [
      {
        id: 'irs.pub-501.2024.qualifying-child-residency',
        snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
        snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
        locatorIncludes: 'born or died during the year',
      },
      {
        id: 'irs.pub-501.2024.qualifying-child-placement-residency',
        snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
        snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
        locatorIncludes: 'main-home period since placement',
      },
      {
        id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
        snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
        snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
        locatorIncludes: '(d)(1)–(2)',
      },
    ],
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: '2024-07-31',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: '2024-07-01',
      residencyNightsWithTaxpayer: 20,
      residencyNightsWithTaxpayerSincePlacement: 20,
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'combined with death-year residency needs a dedicated interaction analysis',
    },
  },
  {
    id: 'PH1-UNRESOLVED-DEATH-YEAR-PLACEMENT-2025-002',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: [
      {
        id: 'irs.pub-501.2025.qualifying-child-residency',
        snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
        snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
        locatorIncludes: 'born or died during the year',
      },
      {
        id: 'irs.pub-501.2025.qualifying-child-placement-residency',
        snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
        snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
        locatorIncludes: 'main-home period since placement',
      },
      {
        id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
        snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
        snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
        locatorIncludes: '(d)(1)–(2)',
      },
    ],
    dependentFacts: {
      relationship: 'son',
      dateOfBirth: '2015-03-10',
      dateOfDeath: '2025-07-31',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'adoption_or_foster_placement',
      qualifyingChildPlacementType: 'lawful_adoption',
      qualifyingChildPlacementDate: '2025-07-01',
      residencyNightsWithTaxpayer: 20,
      residencyNightsWithTaxpayerSincePlacement: 20,
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'combined with death-year residency needs a dedicated interaction analysis',
    },
  },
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
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-UNRESOLVED-DEATH-YEAR-PLACEMENT-2024-001': 'fnv1a-32:975365fb',
  'PH1-UNRESOLVED-DEATH-YEAR-PLACEMENT-2025-002': 'fnv1a-32:3ace83c4',
  'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-2024-003': 'fnv1a-32:b15ce456',
  'PH1-UNRESOLVED-BIRTH-HOSPITAL-DEATH-2025-004': 'fnv1a-32:61c496a3',
  'PH1-UNRESOLVED-TEMPORARY-ABSENCE-OVERLAP-2024-005': 'fnv1a-32:5ac13bf5',
  'PH1-UNRESOLVED-TEMPORARY-ABSENCE-OVERLAP-2025-006': 'fnv1a-32:0f656f74',
};

export const PHASE1_UNRESOLVED_RESIDENCY_INTERACTION_LOCKS: readonly Phase1UnresolvedResidencyInteractionLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
