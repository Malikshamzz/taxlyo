import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FamilyDependentFacts, FamilyMaritalFacts } from '@/engines/tax/accuracy/family-status';

type FilingStatus = 'head_of_household' | 'qualifying_surviving_spouse';
type BaseScenario = 'FED-FAM-031' | 'FED-FAM-041';

interface AuthorityLock {
  readonly id:
    | 'usc.26.2.filing-status-special-rules-2026'
    | 'usc.26.152.dependents'
    | 'usc.26.7703.marital-status-2026'
    | 'irs.td-9803.2017.qualifying-child-residency-regulation';
  readonly snapshotSha256: string;
  readonly immutableSnapshotRef: string;
}

export interface Phase1KidnappedFilingStatusGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly baseScenarioId: BaseScenario;
  readonly taxYear: 2026;
  readonly filingStatus: FilingStatus;
  readonly authorities: readonly AuthorityLock[];
  readonly sourceLocator: string;
  readonly dependentFacts: Partial<FamilyDependentFacts>;
  readonly maritalFacts?: Partial<FamilyMaritalFacts>;
  readonly taxpayerCanBeClaimedAsDependent?: boolean;
  readonly expected: {
    readonly dependentClassification: 'qualifying_child' | 'qualifying_relative' | 'not_qualified';
    readonly isQualifyingPersonForHeadOfHousehold: boolean | null;
    readonly isQualifyingChildForSurvivingSpouse: boolean | null;
    readonly resolutionStatus: 'resolved' | 'needs_review';
    readonly filingStatus?: string;
  };
  readonly fixtureFingerprint: string;
}

type LockDraft = Omit<Phase1KidnappedFilingStatusGoldenLock, 'fixtureFingerprint'>;

const AUTHORITIES: readonly AuthorityLock[] = [
  {
    id: 'usc.26.2.filing-status-special-rules-2026',
    snapshotSha256: '60634bdfbb11974312259f66b53c576746e413fd3e095cf5d2005991837f864d',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-2-119-121.html',
  },
  {
    id: 'usc.26.152.dependents',
    snapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  },
  {
    id: 'usc.26.7703.marital-status-2026',
    snapshotSha256: '3516483ea5d17663dc8d2e685bb54ba87e14d60e3a73f024a14d63c85f33444b',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-7703-119-121.html',
  },
  {
    id: 'irs.td-9803.2017.qualifying-child-residency-regulation',
    snapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  },
];

function kidnappedChildFacts(args: {
  readonly eventDate: string;
  readonly returnDate: string | null;
  readonly preEventNights: number;
  readonly postReturnNights: number | null;
  readonly review?: boolean;
  readonly filingStatus: FilingStatus;
  readonly dateOfBirth?: string;
}): Partial<FamilyDependentFacts> {
  return {
    dateOfBirth: args.dateOfBirth ?? '2012-04-10',
    dateOfDeath: null,
    wasAliveAtTaxYearEnd: true,
    qualifyingChildResidencyException: 'kidnapping',
    residencyNightsWithTaxpayer: args.returnDate === null ? args.preEventNights : args.postReturnNights,
    qualifyingChildKidnappingEvidenceReviewed: true,
    qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: args.filingStatus === 'head_of_household'
      ? args.review
      : undefined,
    qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: args.filingStatus === 'qualifying_surviving_spouse'
      ? args.review
      : undefined,
    qualifyingChildKidnappingFacts: {
      kidnappingDate: args.eventDate,
      returnDate: args.returnDate,
      lawEnforcementPresumesNonFamilyKidnapping: true,
      nightsWithTaxpayerBeforeKidnapping: args.preEventNights,
      nightsWithTaxpayerAfterReturn: args.postReturnNights,
    },
  };
}

const LOCK_DRAFTS: readonly LockDraft[] = [
  {
    id: 'PH1-GOLD-2026-KIDNAP-HOH-EVENT-91-OF-181-001',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    filingStatus: 'head_of_household',
    authorities: AUTHORITIES,
    sourceLocator: '26 U.S.C. §§ 2(b) and 152(f)(6)(A)(ii), and Treas. Reg. § 1.152-4(e)(1), with the separately reviewed HOH would-have-qualified condition supplied.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2026-07-01', returnDate: null, preEventNights: 91, postReturnNights: null,
      review: true, filingStatus: 'head_of_household',
    }),
    expected: {
      dependentClassification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: true,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'resolved',
      filingStatus: 'head_of_household',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-HOH-UNREVIEWED-EVENT-002',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    filingStatus: 'head_of_household',
    authorities: AUTHORITIES,
    sourceLocator: 'The statutory event-year threshold is met, but no independent HOH would-have-qualified finding is supplied; status must stay review-only.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2026-07-01', returnDate: null, preEventNights: 91, postReturnNights: null,
      filingStatus: 'head_of_household',
    }),
    expected: {
      dependentClassification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-HOH-EVENT-90-OF-181-003',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    filingStatus: 'head_of_household',
    authorities: AUTHORITIES,
    sourceLocator: 'Ninety taxpayer-home nights do not exceed half of the 181 pre-kidnapping days, so the qualifying-child and special HOH child predicates fail.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2026-07-01', returnDate: null, preEventNights: 90, postReturnNights: null,
      review: true, filingStatus: 'head_of_household',
    }),
    expected: {
      dependentClassification: 'qualifying_relative',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      filingStatus: 'single',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-HOH-RETURN-92-OF-183-004',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    filingStatus: 'head_of_household',
    authorities: AUTHORITIES,
    sourceLocator: 'The 2025 kidnapping met its event-year threshold and the child returned July 1, 2026; 92 reviewed taxpayer-home nights exceed half of the 183 post-return days, with a separate HOH review finding.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2025-07-01', returnDate: '2026-07-01', preEventNights: 91, postReturnNights: 92,
      review: true, filingStatus: 'head_of_household',
    }),
    expected: {
      dependentClassification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: true,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'resolved',
      filingStatus: 'head_of_household',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QSS-EVENT-91-OF-181-005',
    revision: 1,
    baseScenarioId: 'FED-FAM-041',
    taxYear: 2026,
    filingStatus: 'qualifying_surviving_spouse',
    authorities: AUTHORITIES,
    sourceLocator: '26 U.S.C. §§ 2(a) and 152(f)(6)(A)(ii), and Treas. Reg. § 1.152-4(e)(1), with spouse-death, QSS-child relationship, household-cost, and separately reviewed QSS child conditions supplied.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2026-07-01', returnDate: null, preEventNights: 91, postReturnNights: null,
      review: true, filingStatus: 'qualifying_surviving_spouse',
    }),
    maritalFacts: { spouseDeathDate: '2024-06-15' },
    taxpayerCanBeClaimedAsDependent: true,
    expected: {
      dependentClassification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: true,
      resolutionStatus: 'resolved',
      filingStatus: 'qualifying_surviving_spouse',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QSS-UNREVIEWED-EVENT-006',
    revision: 1,
    baseScenarioId: 'FED-FAM-041',
    taxYear: 2026,
    filingStatus: 'qualifying_surviving_spouse',
    authorities: AUTHORITIES,
    sourceLocator: 'The event-year qualifying-child threshold is met but the separate QSS child would-have-qualified finding is absent; filing status stays review-only.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2026-07-01', returnDate: null, preEventNights: 91, postReturnNights: null,
      filingStatus: 'qualifying_surviving_spouse',
    }),
    maritalFacts: { spouseDeathDate: '2024-06-15' },
    taxpayerCanBeClaimedAsDependent: true,
    expected: {
      dependentClassification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'needs_review',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QSS-EVENT-90-OF-181-007',
    revision: 1,
    baseScenarioId: 'FED-FAM-041',
    taxYear: 2026,
    filingStatus: 'qualifying_surviving_spouse',
    authorities: AUTHORITIES,
    sourceLocator: 'Ninety taxpayer-home nights do not exceed half of the 181 pre-kidnapping days, so the qualifying-child and special QSS child predicates fail.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2026-07-01', returnDate: null, preEventNights: 90, postReturnNights: null,
      review: true, filingStatus: 'qualifying_surviving_spouse',
    }),
    maritalFacts: { spouseDeathDate: '2024-06-15' },
    taxpayerCanBeClaimedAsDependent: false,
    expected: {
      dependentClassification: 'qualifying_relative',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      filingStatus: 'single',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QSS-RETURN-92-OF-183-008',
    revision: 1,
    baseScenarioId: 'FED-FAM-041',
    taxYear: 2026,
    filingStatus: 'qualifying_surviving_spouse',
    authorities: AUTHORITIES,
    sourceLocator: 'The 2025 kidnapping met its event-year threshold and the child returned July 1, 2026; 92 reviewed taxpayer-home nights exceed half of the 183 post-return days, with a separate QSS review finding.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2025-07-01', returnDate: '2026-07-01', preEventNights: 91, postReturnNights: 92,
      review: true, filingStatus: 'qualifying_surviving_spouse',
    }),
    maritalFacts: { spouseDeathDate: '2024-06-15' },
    taxpayerCanBeClaimedAsDependent: true,
    expected: {
      dependentClassification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: true,
      resolutionStatus: 'resolved',
      filingStatus: 'qualifying_surviving_spouse',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-HOH-AGE18-YEAR-009',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    filingStatus: 'head_of_household',
    authorities: AUTHORITIES,
    sourceLocator: 'IRC § 152(f)(6)(D) and Treas. Reg. § 1.152-4(e)(3) keep the special status period through 2026 when the child would attain age 18 in 2026; an independent HOH would-have-qualified finding is supplied.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2024-07-02', returnDate: null, preEventNights: 92, postReturnNights: null,
      review: true, filingStatus: 'head_of_household', dateOfBirth: '2008-04-10',
    }),
    expected: {
      dependentClassification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: true,
      isQualifyingChildForSurvivingSpouse: null,
      resolutionStatus: 'resolved',
      filingStatus: 'head_of_household',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-HOH-AFTER-AGE18-YEAR-010',
    revision: 1,
    baseScenarioId: 'FED-FAM-031',
    taxYear: 2026,
    filingStatus: 'head_of_household',
    authorities: AUTHORITIES,
    sourceLocator: 'IRC § 152(f)(6)(D) and Treas. Reg. § 1.152-4(e)(3) end the special HOH child rule for 2026 when the child would have attained age 18 in 2025.',
    dependentFacts: {
      ...kidnappedChildFacts({
        eventDate: '2024-07-02', returnDate: null, preEventNights: 92, postReturnNights: null,
        review: true, filingStatus: 'head_of_household', dateOfBirth: '2007-04-10',
      }),
      isQualifyingChildOfAnotherTaxpayer: true,
      residencyNightsWithTaxpayer: 0,
    },
    expected: {
      dependentClassification: 'not_qualified',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      filingStatus: 'single',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QSS-AGE18-YEAR-011',
    revision: 1,
    baseScenarioId: 'FED-FAM-041',
    taxYear: 2026,
    filingStatus: 'qualifying_surviving_spouse',
    authorities: AUTHORITIES,
    sourceLocator: 'IRC § 152(f)(6)(D) and Treas. Reg. § 1.152-4(e)(3) keep the special QSS child period through 2026 when the child would attain age 18 in 2026; an independent QSS would-have-qualified finding is supplied.',
    dependentFacts: kidnappedChildFacts({
      eventDate: '2024-07-02', returnDate: null, preEventNights: 92, postReturnNights: null,
      review: true, filingStatus: 'qualifying_surviving_spouse', dateOfBirth: '2008-04-10',
    }),
    maritalFacts: { spouseDeathDate: '2024-06-15' },
    taxpayerCanBeClaimedAsDependent: true,
    expected: {
      dependentClassification: 'qualifying_child',
      isQualifyingPersonForHeadOfHousehold: null,
      isQualifyingChildForSurvivingSpouse: true,
      resolutionStatus: 'resolved',
      filingStatus: 'qualifying_surviving_spouse',
    },
  },
  {
    id: 'PH1-GOLD-2026-KIDNAP-QSS-AFTER-AGE18-YEAR-012',
    revision: 1,
    baseScenarioId: 'FED-FAM-041',
    taxYear: 2026,
    filingStatus: 'qualifying_surviving_spouse',
    authorities: AUTHORITIES,
    sourceLocator: 'IRC § 152(f)(6)(D) and Treas. Reg. § 1.152-4(e)(3) end the special QSS child rule for 2026 when the child would have attained age 18 in 2025.',
    dependentFacts: {
      ...kidnappedChildFacts({
        eventDate: '2024-07-02', returnDate: null, preEventNights: 92, postReturnNights: null,
        review: true, filingStatus: 'qualifying_surviving_spouse', dateOfBirth: '2007-04-10',
      }),
      isQualifyingChildOfAnotherTaxpayer: true,
      residencyNightsWithTaxpayer: 0,
    },
    maritalFacts: { spouseDeathDate: '2024-06-15' },
    taxpayerCanBeClaimedAsDependent: false,
    expected: {
      dependentClassification: 'not_qualified',
      isQualifyingPersonForHeadOfHousehold: false,
      isQualifyingChildForSurvivingSpouse: false,
      resolutionStatus: 'resolved',
      filingStatus: 'single',
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-2026-KIDNAP-HOH-EVENT-91-OF-181-001': 'fnv1a-32:2fad99e2',
  'PH1-GOLD-2026-KIDNAP-HOH-UNREVIEWED-EVENT-002': 'fnv1a-32:8d0b9028',
  'PH1-GOLD-2026-KIDNAP-HOH-EVENT-90-OF-181-003': 'fnv1a-32:ce2a182b',
  'PH1-GOLD-2026-KIDNAP-HOH-RETURN-92-OF-183-004': 'fnv1a-32:8397858e',
  'PH1-GOLD-2026-KIDNAP-QSS-EVENT-91-OF-181-005': 'fnv1a-32:5dbed2e8',
  'PH1-GOLD-2026-KIDNAP-QSS-UNREVIEWED-EVENT-006': 'fnv1a-32:2cd328f5',
  'PH1-GOLD-2026-KIDNAP-QSS-EVENT-90-OF-181-007': 'fnv1a-32:ad462f8b',
  'PH1-GOLD-2026-KIDNAP-QSS-RETURN-92-OF-183-008': 'fnv1a-32:d8758fae',
  'PH1-GOLD-2026-KIDNAP-HOH-AGE18-YEAR-009': 'fnv1a-32:abd083b3',
  'PH1-GOLD-2026-KIDNAP-HOH-AFTER-AGE18-YEAR-010': 'fnv1a-32:e1f41ec1',
  'PH1-GOLD-2026-KIDNAP-QSS-AGE18-YEAR-011': 'fnv1a-32:50a11507',
  'PH1-GOLD-2026-KIDNAP-QSS-AFTER-AGE18-YEAR-012': 'fnv1a-32:6869c5bd',
};

export const PHASE1_2026_KIDNAPPED_FILING_STATUS_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1KidnappedFilingStatusGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
