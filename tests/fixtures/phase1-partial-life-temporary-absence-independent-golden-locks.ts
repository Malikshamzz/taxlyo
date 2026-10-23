import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

const REGULATION_AUTHORITY = {
  id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
  snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  locatorIncludes: 'birth/death',
} as const;

const PUBLICATION_2024_AUTHORITY = {
  id: 'irs.pub-501.2024.qualifying-child-residency',
  snapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  locatorIncludes: 'temporary absences',
} as const;

const PUBLICATION_2025_AUTHORITY = {
  id: 'irs.pub-501.2025.qualifying-child-residency',
  snapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  locatorIncludes: 'temporary absences',
} as const;

const STATUTE_AUTHORITY = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: '26 U.S.C. § 152(a), (c), (d), and (e)',
} as const;

type SourceAuthority =
  | typeof REGULATION_AUTHORITY
  | typeof PUBLICATION_2024_AUTHORITY
  | typeof PUBLICATION_2025_AUTHORITY
  | typeof STATUTE_AUTHORITY;

export interface Phase1PartialLifeTemporaryAbsenceLock {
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

type LockDraft = Omit<Phase1PartialLifeTemporaryAbsenceLock, 'fixtureFingerprint'>;

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-GOLD-2024-BIRTH-WINDOW-TEMP-ABSENCE-THRESHOLD-001',
    revision: 1,
    taxYear: 2024,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [PUBLICATION_2024_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2024-07-02',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 90,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: '2024-07-04',
        lastNight: '2024-07-05',
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected: true,
        homeMaintained: true,
      }],
    },
    expected: { classification: 'qualifying_child', headOfHousehold: true },
  },
  {
    id: 'PH1-GOLD-2025-DEATH-WINDOW-TEMP-ABSENCE-THRESHOLD-002',
    revision: 1,
    taxYear: 2025,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [PUBLICATION_2025_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      dateOfDeath: '2025-07-02',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 90,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: '2025-06-27',
        lastNight: '2025-06-28',
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected: true,
        homeMaintained: true,
      }],
    },
    expected: { classification: 'qualifying_child', headOfHousehold: true },
  },
  {
    id: 'PH1-GOLD-2026-BIRTH-AND-DEATH-WINDOW-TEMP-ABSENCE-THRESHOLD-003',
    revision: 1,
    taxYear: 2026,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2026-06-01',
      dateOfDeath: '2026-08-01',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 30,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: '2026-07-15',
        lastNight: '2026-07-16',
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected: true,
        homeMaintained: true,
      }],
    },
    expected: { classification: 'qualifying_child', headOfHousehold: true },
  },
  {
    id: 'PH1-GOLD-2025-DEATH-WINDOW-UNRESOLVED-RETURN-004',
    revision: 1,
    taxYear: 2025,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [PUBLICATION_2025_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      dateOfDeath: '2025-07-02',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 90,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: '2025-06-27',
        lastNight: '2025-06-28',
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected: null,
        homeMaintained: true,
      }],
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'return-to-home expectation for temporary-absence nights must be resolved',
    },
  },
  {
    id: 'PH1-GOLD-2025-DEATH-WINDOW-NO-HOH-HOME-MAINTENANCE-005',
    revision: 1,
    taxYear: 2025,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [PUBLICATION_2025_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      dateOfDeath: '2025-07-02',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 90,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: '2025-06-27',
        lastNight: '2025-06-28',
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected: true,
        homeMaintained: false,
      }],
    },
    expected: { classification: 'qualifying_child', headOfHousehold: false },
  },
  {
    id: 'PH1-BLOCK-2025-DEATH-WINDOW-POST-DEATH-ABSENCE-006',
    revision: 1,
    taxYear: 2025,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [PUBLICATION_2025_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      dateOfDeath: '2025-07-02',
      wasAliveAtTaxYearEnd: false,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 90,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: '2025-07-03',
        lastNight: '2025-07-04',
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected: true,
        homeMaintained: true,
      }],
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'on or outside a birth/death boundary',
    },
  },
  {
    id: 'PH1-BLOCK-2024-BIRTH-WINDOW-BIRTH-DATE-ABSENCE-007',
    revision: 1,
    taxYear: 2024,
    baseScenarioId: 'FED-FAM-031',
    sourceAuthorities: [PUBLICATION_2024_AUTHORITY, REGULATION_AUTHORITY],
    dependentFacts: {
      dateOfBirth: '2024-07-02',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'temporary_absence',
      residencyNightsWithTaxpayer: 90,
      qualifyingChildTemporaryAbsenceEvidenceReviewed: true,
      qualifyingChildTemporaryAbsencePeriods: [{
        firstNight: '2024-07-02',
        lastNight: '2024-07-03',
        absentPerson: 'dependent',
        reason: 'education',
        returnExpected: true,
        homeMaintained: true,
      }],
    },
    expected: {
      classification: 'needs_review',
      reasonIncludes: 'on or outside a birth/death boundary',
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2024-BIRTH-WINDOW-TEMP-ABSENCE-THRESHOLD-001': 'fnv1a-32:39ce4d6a',
  'PH1-GOLD-2025-DEATH-WINDOW-TEMP-ABSENCE-THRESHOLD-002': 'fnv1a-32:47c47865',
  'PH1-GOLD-2026-BIRTH-AND-DEATH-WINDOW-TEMP-ABSENCE-THRESHOLD-003': 'fnv1a-32:95f8f474',
  'PH1-GOLD-2025-DEATH-WINDOW-UNRESOLVED-RETURN-004': 'fnv1a-32:74bd93a6',
  'PH1-GOLD-2025-DEATH-WINDOW-NO-HOH-HOME-MAINTENANCE-005': 'fnv1a-32:206eba07',
  'PH1-BLOCK-2025-DEATH-WINDOW-POST-DEATH-ABSENCE-006': 'fnv1a-32:3ad407ec',
  'PH1-BLOCK-2024-BIRTH-WINDOW-BIRTH-DATE-ABSENCE-007': 'fnv1a-32:ab761a5a',
};

export const PHASE1_PARTIAL_LIFE_TEMPORARY_ABSENCE_LOCKS: readonly Phase1PartialLifeTemporaryAbsenceLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
