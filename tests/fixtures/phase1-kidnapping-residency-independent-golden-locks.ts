import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

type KidnappingYear = 2024 | 2025;
type PublicationChildAuthorityLock = {
  readonly id:
    | 'irs.pub-501.2024.qualifying-child-residency'
    | 'irs.pub-501.2025.qualifying-child-residency';
  readonly sourceSnapshotSha256:
    | 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352'
    | '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6';
  readonly immutableSnapshotRef:
    | 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf'
    | 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf';
};
type PublicationRelativeAuthorityLock = {
  readonly id:
    | 'irs.pub-501.2024.qualifying-relative-kidnapping'
    | 'irs.pub-501.2025.qualifying-relative-kidnapping';
  readonly sourceSnapshotSha256:
    | 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352'
    | '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6';
  readonly immutableSnapshotRef:
    | 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf'
    | 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf';
};
type RegulationAuthorityLock = {
  readonly id: 'irs.td-9803.2017.qualifying-child-residency-regulation';
  readonly sourceSnapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50';
  readonly immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf';
};
type SourceAuthorityLock = PublicationChildAuthorityLock | PublicationRelativeAuthorityLock | RegulationAuthorityLock;

export interface Phase1KidnappingResidencyIndependentGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly baseScenarioId: 'FED-FAM-031';
  readonly taxYear: 2025;
  readonly kidnappingYear: KidnappingYear;
  readonly sourceAuthorities: readonly SourceAuthorityLock[];
  readonly sourceLocator: string;
  readonly dependentFacts: Pick<
    FamilyDependentFacts,
    | 'dateOfBirth'
    | 'dateOfDeath'
    | 'wasAliveAtTaxYearEnd'
    | 'qualifyingChildResidencyException'
    | 'residencyNightsWithTaxpayer'
    | 'qualifyingChildKidnappingEvidenceReviewed'
    | 'qualifyingChildKidnappingFacts'
  >;
  readonly expected: {
    readonly classification: 'qualifying_child' | 'qualifying_relative';
    readonly isQualifyingPersonForHeadOfHousehold: boolean | null;
    readonly isQualifyingChildForSurvivingSpouse: boolean | null;
    readonly resolutionStatus: 'resolved' | 'needs_review';
    readonly filingStatus?: 'single';
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1KidnappingResidencyIndependentGoldenLock, 'fixtureFingerprint'>;

const REGULATION_AUTHORITY = {
  id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
  sourceSnapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
} as const;

const PUBLICATION_AUTHORITIES: Readonly<Record<KidnappingYear, PublicationChildAuthorityLock>> = {
  2024: {
    id: 'irs.pub-501.2024.qualifying-child-residency',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  2025: {
    id: 'irs.pub-501.2025.qualifying-child-residency',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
};

const QUALIFYING_RELATIVE_AUTHORITIES: Readonly<Record<KidnappingYear, PublicationRelativeAuthorityLock>> = {
  2024: {
    id: 'irs.pub-501.2024.qualifying-relative-kidnapping',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  2025: {
    id: 'irs.pub-501.2025.qualifying-relative-kidnapping',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
};

function sourcesFor(
  kidnappingYear: KidnappingYear,
  includesQualifyingRelativeRule = false,
): LockDraft['sourceAuthorities'] {
  const taxYearAuthorities = kidnappingYear === 2025
    ? [PUBLICATION_AUTHORITIES[2025]]
    : [PUBLICATION_AUTHORITIES[2024], PUBLICATION_AUTHORITIES[2025]];
  return includesQualifyingRelativeRule
    ? [...taxYearAuthorities, QUALIFYING_RELATIVE_AUTHORITIES[kidnappingYear], REGULATION_AUTHORITY]
    : [...taxYearAuthorities, REGULATION_AUTHORITY];
}

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-GOLD-PUB501-2025-KIDNAP-EVENT-YEAR-91-OF-181-001',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2025,
    kidnappingYear: 2025,
    sourceAuthorities: sourcesFor(2025),
    sourceLocator: 'Publication 501 (2025), Qualifying Child Residency Test, Kidnapped child: 91 nights is more than half of the 181-day pre-kidnapping part of 2025.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 91,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: null,
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 91,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
    },
  },
  {
    id: 'PH1-GOLD-PUB501-2025-KIDNAP-EVENT-YEAR-90-OF-181-002',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2025,
    kidnappingYear: 2025,
    sourceAuthorities: sourcesFor(2025, true),
    sourceLocator: 'Publication 501 (2025), Qualifying Child Residency Test, Kidnapped child: 90 nights is not more than half of the 181-day pre-kidnapping part of 2025.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 90,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: null,
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 90,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'qualifying_relative',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      filingStatus: 'single',
    },
  },
  {
    id: 'PH1-GOLD-PUB501-2025-KIDNAP-MISSING-YEAR-2024-EVENT-003',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2025,
    kidnappingYear: 2024,
    sourceAuthorities: sourcesFor(2024),
    sourceLocator: 'Publication 501 (2024), event-year kidnapping residence test, and Publication 501 (2025), continuation through an intervening missing year.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: '2026-12-01',
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: 0,
      },
    },
    expected: {
      classification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
    },
  },
  {
    id: 'PH1-GOLD-PUB501-2025-KIDNAP-RETURN-YEAR-2024-EVENT-004',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2025,
    kidnappingYear: 2024,
    sourceAuthorities: sourcesFor(2024),
    sourceLocator: 'Publication 501 (2024), event-year kidnapping residence test; Publication 501 (2025), return-year test: 92 nights is more than half of the 183-day post-return part of 2025.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 92,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: '2025-07-01',
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: 92,
      },
    },
    expected: {
      classification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-PUB501-2025-KIDNAP-EVENT-YEAR-91-OF-181-001': 'fnv1a-32:bd4bda11',
  'PH1-GOLD-PUB501-2025-KIDNAP-EVENT-YEAR-90-OF-181-002': 'fnv1a-32:95c02f5d',
  'PH1-GOLD-PUB501-2025-KIDNAP-MISSING-YEAR-2024-EVENT-003': 'fnv1a-32:83dcf6f3',
  'PH1-GOLD-PUB501-2025-KIDNAP-RETURN-YEAR-2024-EVENT-004': 'fnv1a-32:a3b2dd0a',
};

export const PHASE1_KIDNAPPING_RESIDENCY_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1KidnappingResidencyIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
