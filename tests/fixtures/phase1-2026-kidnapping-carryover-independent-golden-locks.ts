import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts } from '@/engines/tax/accuracy/family-status';

type EventYear = 2024 | 2025 | 2026;
type StatuteAuthorityLock = {
  readonly id: 'usc.26.152.dependents';
  readonly snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a';
  readonly snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html';
  readonly locatorIncludes:
    | 'missing-child residence and comparable qualifying-relative treatment'
    | 'including duration limits';
};
type PublicationAuthorityLock = {
  readonly id:
    | 'irs.pub-501.2024.qualifying-child-residency'
    | 'irs.pub-501.2025.qualifying-child-residency'
    | 'irs.pub-501.2024.qualifying-relative-kidnapping'
    | 'irs.pub-501.2025.qualifying-relative-kidnapping';
  readonly sourceSnapshotSha256:
    | 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352'
    | '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6';
  readonly immutableSnapshotRef:
    | 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf'
    | 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf';
  readonly locatorIncludes: string;
};
type RegulationAuthorityLock = {
  readonly id: 'irs.reg-137604-07.proposed-qualifying-child-rules';
  readonly sourceSnapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50';
  readonly immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf';
  readonly locatorIncludes: 'kidnapped-child rules';
};
type SourceAuthorityLock = StatuteAuthorityLock | PublicationAuthorityLock | RegulationAuthorityLock;

export interface Phase1KidnappingCarryover2026IndependentGoldenLock {
  readonly id: string;
  readonly revision: 1 | 2;
  readonly baseScenarioId: 'FED-FAM-031';
  readonly taxYear: 2026;
  readonly kidnappingYear: EventYear;
  readonly sourceAuthorities: readonly SourceAuthorityLock[];
  readonly sourceLocator: string;
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly expected: {
    readonly classification: 'qualifying_child' | 'qualifying_relative' | 'not_qualified' | 'needs_review';
    readonly isQualifyingPersonForHeadOfHousehold: boolean | null;
    readonly isQualifyingChildForSurvivingSpouse: boolean | null;
    readonly resolutionStatus: 'needs_review' | 'resolved';
    readonly reasonIncludes?: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1KidnappingCarryover2026IndependentGoldenLock, 'fixtureFingerprint'>;

const STATUTE_AUTHORITY: StatuteAuthorityLock = {
  id: 'usc.26.152.dependents',
  snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
  snapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  locatorIncludes: 'missing-child residence and comparable qualifying-relative treatment',
};
const AGE_TERMINATION_STATUTE_AUTHORITY: StatuteAuthorityLock = {
  ...STATUTE_AUTHORITY,
  locatorIncludes: 'including duration limits',
};
const REGULATION_AUTHORITY: RegulationAuthorityLock = {
  id: 'irs.reg-137604-07.proposed-qualifying-child-rules',
  sourceSnapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  locatorIncludes: 'kidnapped-child rules',
};
const PUBLICATION_AUTHORITIES: Readonly<Record<2024 | 2025, PublicationAuthorityLock>> = {
  2024: {
    id: 'irs.pub-501.2024.qualifying-child-residency',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
    locatorIncludes: 'kidnapped children',
  },
  2025: {
    id: 'irs.pub-501.2025.qualifying-child-residency',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
    locatorIncludes: 'kidnapped children',
  },
};
const QUALIFYING_RELATIVE_AUTHORITIES: Readonly<Record<2024 | 2025, PublicationAuthorityLock>> = {
  2024: {
    id: 'irs.pub-501.2024.qualifying-relative-kidnapping',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
    locatorIncludes: 'qualifying-relative tests before kidnapping and after return',
  },
  2025: {
    id: 'irs.pub-501.2025.qualifying-relative-kidnapping',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
    locatorIncludes: 'qualifying-relative tests before kidnapping and after return',
  },
};

function qualifyingChildSources(eventYear: EventYear): readonly SourceAuthorityLock[] {
  return eventYear === 2026
    ? [STATUTE_AUTHORITY, REGULATION_AUTHORITY]
    : [STATUTE_AUTHORITY, PUBLICATION_AUTHORITIES[eventYear], REGULATION_AUTHORITY];
}

function qualifyingRelativeSources(eventYear: EventYear): readonly SourceAuthorityLock[] {
  if (eventYear === 2026) return [STATUTE_AUTHORITY, REGULATION_AUTHORITY];
  const pub501 = QUALIFYING_RELATIVE_AUTHORITIES[eventYear];
  return [STATUTE_AUTHORITY, pub501, REGULATION_AUTHORITY];
}

const reviewedKidnappingFacts = {
  lawEnforcementPresumesNonFamilyKidnapping: true,
} as const;

const qrReviewFacts: Partial<FamilyDependentFacts> = {
  qualifyingRelativeKidnappingPrePeriodReviewed: true,
  qualifyingRelativeKidnappingReturnPeriodReviewed: true,
  citizenship: 'us_citizen',
  grossIncomeCents: 900_000,
  totalSupportCents: 1_000_000,
  supportProvidedByTaxpayerCents: 250_000,
  supportProvidedByMemberCents: 600_000,
  filedJointReturn: false,
  jointReturnOnlyForRefund: false,
  hasValidTaxpayerIdentification: true,
  relationshipValidUnderLocalLaw: true,
  isQualifyingChildOfAnotherTaxpayer: false,
  isDesignatedClaimantUnderMultipleSupportAgreement: false,
};

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-GOLD-2026-KIDNAP-2024-EVENT-MISSING-YEAR-001',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: qualifyingChildSources(2024),
    sourceLocator: 'Publication 501 (2024) establishes 92 of 183 pre-kidnapping nights; IRC § 152 and proposed regulation REG-137604-07 § 1.152-4(e)(1) carry the rule through a missing year.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 92,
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
    id: 'PH1-GOLD-2026-KIDNAP-2025-EVENT-MISSING-YEAR-002',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2025,
    sourceAuthorities: qualifyingChildSources(2025),
    sourceLocator: 'Publication 501 (2025) establishes 91 of 181 pre-kidnapping nights; IRC § 152 and proposed regulation REG-137604-07 § 1.152-4(e)(1) carry the rule through a missing year.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: null,
        ...reviewedKidnappingFacts,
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
    id: 'PH1-GOLD-2026-KIDNAP-2024-EVENT-RETURN-YEAR-92-OF-183-003',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: qualifyingChildSources(2024),
    sourceLocator: 'Publication 501 (2024) establishes the pre-kidnapping threshold; proposed regulation REG-137604-07 § 1.152-4(e)(1) requires more than half of the portion of 2026 following the July 1 return.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 92,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: '2026-07-01',
        ...reviewedKidnappingFacts,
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
  {
    id: 'PH1-GOLD-2026-KIDNAP-2025-EVENT-RETURN-YEAR-92-OF-183-004',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2025,
    sourceAuthorities: qualifyingChildSources(2025),
    sourceLocator: 'Publication 501 (2025) establishes the pre-kidnapping threshold; proposed regulation REG-137604-07 § 1.152-4(e)(1) requires more than half of the portion of 2026 following the July 1 return.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 92,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: '2026-07-01',
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 91,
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
  {
    id: 'PH1-GOLD-2026-KIDNAP-2025-EVENT-RETURN-UNRESOLVED-PERIOD-005',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2025,
    sourceAuthorities: qualifyingChildSources(2025),
    sourceLocator: 'The 2026 return-year residency window cannot be computed without reviewed post-return nights, even though the 2025 event-year threshold is met.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 92,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: '2026-07-01',
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 91,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'needs_review',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
      reasonIncludes: 'Exact taxpayer-home nights following return must fit within the post-return part of that tax year.',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-2024-EVENT-QUALIFYING-RELATIVE-MISSING-YEAR-006',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: qualifyingRelativeSources(2024),
    sourceLocator: 'Publication 501 (2024) and proposed regulation REG-137604-07 establish the reviewed qualifying-relative predicate and carry the child through the 2026 missing period; other 2026 qualifying-child and qualifying-relative predicates fail in the locked facts.',
    dependentFacts: {
      ...qrReviewFacts,
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'qualifying_relative',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
      reasonIncludes: 'kidnapped-child rule carries qualifying-relative status through the missing period',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-2025-EVENT-QUALIFYING-RELATIVE-RETURN-YEAR-007',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2025,
    sourceAuthorities: qualifyingRelativeSources(2025),
    sourceLocator: 'Publication 501 (2025) and proposed regulation REG-137604-07 establish the reviewed qualifying-relative predicates before kidnapping and after return in 2026.',
    dependentFacts: {
      ...qrReviewFacts,
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2025-07-01',
        returnDate: '2026-07-01',
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 91,
        nightsWithTaxpayerAfterReturn: 92,
      },
    },
    expected: {
      classification: 'qualifying_relative',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
      reasonIncludes: 'The child also met all qualifying-relative tests in the reviewed post-return portion of the return year.',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-2026-EVENT-YEAR-91-OF-181-008',
    revision: 2,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2026,
    sourceAuthorities: [STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    sourceLocator: 'Current IRC § 152(f)(6)(A) and proposed regulation REG-137604-07 § 1.152-4(e)(1) support 91 of the 181 days before the 2026 kidnapping; 91 exceeds half of that period.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 91,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2026-07-01',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 91,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
      reasonIncludes: 'All modeled qualifying-child tests passed.',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-2026-EVENT-YEAR-90-OF-181-009',
    revision: 2,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2026,
    sourceAuthorities: qualifyingChildSources(2026),
    sourceLocator: 'Current IRC § 152(f)(6)(A) and proposed regulation REG-137604-07 § 1.152-4(e)(1): 90 of the 181 days before kidnapping is not more than half.',
    dependentFacts: {
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      isQualifyingChildOfAnotherTaxpayer: true,
      residencyNightsWithTaxpayer: 90,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2026-07-01',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 90,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'not_qualified',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      reasonIncludes: 'The reviewed pre-kidnapping or post-return residency period did not exceed half of that partial tax year.',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-2026-EVENT-QUALIFYING-RELATIVE-010',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2026,
    sourceAuthorities: qualifyingRelativeSources(2026),
    sourceLocator: 'Current IRC § 152(f)(6)(C) and proposed regulation REG-137604-07 § 1.152-4(e)(2) carry a reviewed qualifying-relative finding from the pre-kidnapping portion through the missing period.',
    dependentFacts: {
      ...qrReviewFacts,
      dateOfBirth: '2012-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2026-07-01',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 91,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'qualifying_relative',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
      reasonIncludes: 'kidnapped-child rule carries qualifying-relative status through the missing period',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-CHILD-TURNS-18-THAT-YEAR-011',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: [AGE_TERMINATION_STATUTE_AUTHORITY, PUBLICATION_AUTHORITIES[2024], REGULATION_AUTHORITY],
    sourceLocator: 'IRC § 152(f)(6)(D) and proposed regulation REG-137604-07 § 1.152-4(e)(3) retain the missing-child rule through the calendar year in which the child would have attained age 18, so the 2026 return remains within that period.',
    dependentFacts: {
      dateOfBirth: '2008-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
      reasonIncludes: 'All modeled qualifying-child tests passed.',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-FIRST-TAX-YEAR-AFTER-AGE-18-012',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: [AGE_TERMINATION_STATUTE_AUTHORITY, PUBLICATION_AUTHORITIES[2024], REGULATION_AUTHORITY],
    sourceLocator: 'IRC § 152(f)(6)(D) and proposed regulation REG-137604-07 § 1.152-4(e)(3) stop the missing-child rule in the first tax year beginning after the calendar year the child would have attained age 18; a child who turned 18 in 2025 receives no kidnapping-residency carryover for 2026.',
    dependentFacts: {
      dateOfBirth: '2007-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      isQualifyingChildOfAnotherTaxpayer: true,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'not_qualified',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      reasonIncludes: 'The kidnapped-child exception has ended',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QR-CHILD-TURNS-18-THAT-YEAR-013',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: [AGE_TERMINATION_STATUTE_AUTHORITY, QUALIFYING_RELATIVE_AUTHORITIES[2024], REGULATION_AUTHORITY],
    sourceLocator: 'IRC § 152(f)(6)(C) and (D) and proposed regulation REG-137604-07 § 1.152-4(e)(2)–(3) carry forward the reviewed pre-kidnapping qualifying-relative finding through the calendar year the child would have attained 18, even when current-year gross income would fail the ordinary test.',
    dependentFacts: {
      ...qrReviewFacts,
      dateOfBirth: '2008-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      grossIncomeCents: 20_000_000,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'qualifying_relative',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
      reasonIncludes: 'kidnapped-child rule carries qualifying-relative status through the missing period',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QR-FIRST-TAX-YEAR-AFTER-AGE-18-014',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: [AGE_TERMINATION_STATUTE_AUTHORITY, QUALIFYING_RELATIVE_AUTHORITIES[2024], REGULATION_AUTHORITY],
    sourceLocator: 'IRC § 152(f)(6)(C) and (D) and proposed regulation REG-137604-07 § 1.152-4(e)(2)–(3) terminate missing-child qualifying-relative treatment starting with 2026 when the child would have attained age 18 in 2025; the current-year ordinary gross-income test also fails.',
    dependentFacts: {
      ...qrReviewFacts,
      dateOfBirth: '2007-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: true,
      grossIncomeCents: 20_000_000,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: null,
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'not_qualified',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-FIRST-TAX-YEAR-AFTER-DEATH-DETERMINATION-015',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: [AGE_TERMINATION_STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    sourceLocator: 'IRC § 152(f)(6)(D) and proposed regulation REG-137604-07 § 1.152-4(e)(3) end kidnapped-child treatment after the calendar year death is determined; a child determined dead in 2025 receives no kidnapped-child qualifying-relative carryover for 2026.',
    dependentFacts: {
      ...qrReviewFacts,
      dateOfBirth: '2010-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: false,
      grossIncomeCents: 20_000_000,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: null,
        deathDeterminationDate: '2025-08-01',
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'not_qualified',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      reasonIncludes: 'does not carry into a later tax year',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QC-FIRST-TAX-YEAR-AFTER-DEATH-DETERMINATION-016',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    kidnappingYear: 2024,
    sourceAuthorities: [AGE_TERMINATION_STATUTE_AUTHORITY, REGULATION_AUTHORITY],
    sourceLocator: 'IRC § 152(f)(6)(D) and proposed regulation REG-137604-07 § 1.152-4(e)(3) end kidnapped-child qualifying-child treatment after the calendar year death is determined; a child determined dead in 2025 receives no qualifying-child carryover for 2026.',
    dependentFacts: {
      dateOfBirth: '2010-04-10',
      dateOfDeath: null,
      wasAliveAtTaxYearEnd: false,
      grossIncomeCents: 20_000_000,
      qualifyingChildResidencyException: 'kidnapping',
      residencyNightsWithTaxpayer: 0,
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2024-07-02',
        returnDate: null,
        deathDeterminationDate: '2025-08-01',
        ...reviewedKidnappingFacts,
        nightsWithTaxpayerBeforeKidnapping: 92,
        nightsWithTaxpayerAfterReturn: null,
      },
    },
    expected: {
      classification: 'not_qualified',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      reasonIncludes: 'The kidnapped-child exception ended after the year death was determined (2025)',
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2026-KIDNAP-2024-EVENT-MISSING-YEAR-001': 'fnv1a-32:6dc72492',
  'PH1-GOLD-2026-KIDNAP-2025-EVENT-MISSING-YEAR-002': 'fnv1a-32:cb06c8e8',
  'PH1-GOLD-2026-KIDNAP-2024-EVENT-RETURN-YEAR-92-OF-183-003': 'fnv1a-32:01126777',
  'PH1-GOLD-2026-KIDNAP-2025-EVENT-RETURN-YEAR-92-OF-183-004': 'fnv1a-32:5e4094d4',
  'PH1-GOLD-2026-KIDNAP-2025-EVENT-RETURN-UNRESOLVED-PERIOD-005': 'fnv1a-32:5932dc6b',
  'PH1-GOLD-2026-KIDNAP-2024-EVENT-QUALIFYING-RELATIVE-MISSING-YEAR-006': 'fnv1a-32:2966b194',
  'PH1-GOLD-2026-KIDNAP-2025-EVENT-QUALIFYING-RELATIVE-RETURN-YEAR-007': 'fnv1a-32:ecc68047',
  'PH1-GOLD-2026-KIDNAP-2026-EVENT-YEAR-91-OF-181-008': 'fnv1a-32:2d1f0874',
  'PH1-GOLD-2026-KIDNAP-2026-EVENT-YEAR-90-OF-181-009': 'fnv1a-32:40c6a79a',
  'PH1-GOLD-2026-KIDNAP-2026-EVENT-QUALIFYING-RELATIVE-010': 'fnv1a-32:024f6cb8',
  'PH1-GOLD-2026-KIDNAP-CHILD-TURNS-18-THAT-YEAR-011': 'fnv1a-32:b3dbd6cd',
  'PH1-GOLD-2026-KIDNAP-FIRST-TAX-YEAR-AFTER-AGE-18-012': 'fnv1a-32:abf00063',
  'PH1-GOLD-2026-KIDNAP-QR-CHILD-TURNS-18-THAT-YEAR-013': 'fnv1a-32:16ed9cc1',
  'PH1-GOLD-2026-KIDNAP-QR-FIRST-TAX-YEAR-AFTER-AGE-18-014': 'fnv1a-32:8586e188',
  'PH1-GOLD-2026-KIDNAP-FIRST-TAX-YEAR-AFTER-DEATH-DETERMINATION-015': 'fnv1a-32:cf77d801',
  'PH1-GOLD-2026-KIDNAP-QC-FIRST-TAX-YEAR-AFTER-DEATH-DETERMINATION-016': 'fnv1a-32:fa0857d0',
};

export const PHASE1_2026_KIDNAPPING_CARRYOVER_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1KidnappingCarryover2026IndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
