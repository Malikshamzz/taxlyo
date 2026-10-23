import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type {
  QualifyingChildSection152eFacts,
  QualifyingChildSection152eInput,
  QualifyingChildSection152eResult,
} from '@/engines/tax/accuracy/qualifying-child-section152e';

export interface Phase1Section152eIndependentGoldenLock {
  readonly id: string;
  readonly revision: 1;
  readonly taxYear: 2025;
  readonly sourceAuthorities: readonly [
    {
      readonly id: 'irs.pub-501.2025.qualifying-child-section152e';
      readonly sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6';
      readonly immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf';
    },
    {
      readonly id: 'irs.form-8332.2025.section152e-release';
      readonly sourceSnapshotSha256: '527e99ce5812bfcb61cde80dcac3858f7dde5cfcbd74f894f6deb1a7472089f7';
      readonly immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/f8332--2025.pdf';
    },
  ];
  readonly sourceLocator: string;
  readonly input: QualifyingChildSection152eInput;
  readonly expected: Pick<
    QualifyingChildSection152eResult,
    | 'status'
    | 'custodialParent'
    | 'currentTaxpayerRole'
    | 'currentTaxpayerMayClaimDependentUnderSection152e'
    | 'currentTaxpayerMayClaimCtcOdcActcUnderSection152e'
    | 'noncustodialParentBenefitScope'
    | 'noncustodialParentExcludedBenefits'
    | 'custodialParentPreservedBenefitTests'
    | 'claimAuthorization'
  >;
  readonly fixtureFingerprint: string;
}

const BASE_FACTS: QualifyingChildSection152eFacts = {
  separationBasis: 'lived_apart_last_six_months',
  parent1: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 40_000 },
  parent2: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 25_000 },
  currentTaxpayerParent: 'parent_2',
  currentReturnIncludesBothParents: false,
  totalChildSupportCents: 1_000_000,
  supportProvidedByOneOrBothParentsCents: 700_000,
  multipleSupportAgreementApplies: false,
  custody: {
    nightsWithParent1: 210,
    nightsWithParent2: 155,
    nightsInCustodyOfEitherParent: 365,
    separationOccurredDuringTaxYear: false,
    childLivedWithBothParentsBeforeSeparation: null,
    postSeparationPeriodNights: null,
    postSeparationNightsWithParent1: null,
    postSeparationNightsWithParent2: null,
    temporaryAbsencesAllocated: true,
    nightWorkScheduleAffectsCustodialParent: false,
    childEmancipatedDuringTaxYear: false,
    nightsExcludeTimeAfterEmancipation: false,
  },
  release: {
    method: 'form_8332_or_similar_statement',
    releaseTaxYears: [2025],
    releaseAllFutureYears: false,
    releaseSignedYear: 2025,
    releaseIdentifiesThisChild: true,
    releaseContainsRequiredFormInformation: true,
    releaseOnlyPurposeIsClaimRelease: true,
    signedByCustodialParent: true,
    releaseIsUnconditional: true,
    attachedToCurrentReturn: true,
    decreeEffectiveYear: null,
    decreeStatesNoncustodialParentMayClaim: null,
    decreeStatesCustodialParentWillNotClaim: null,
    decreePagesAndSignatureAttached: null,
    decreeChangedAfter1984ToDisallowClaim: null,
    noncustodialParentSupportCents: null,
    revocationStatusReviewed: true,
    revocationPresent: false,
    revocationTaxYears: null,
    revocationNoticeYear: null,
    revocationNoticeProvidedOrReasonablyAttempted: null,
  },
  review: {
    separationStatusVerified: true,
    parentIdentityVerified: true,
    supportAmountsVerified: true,
    custodyRecordVerified: true,
    releaseAndRevocationEvidenceVerified: true,
  },
};

type FactOverrides = Pick<
  Partial<QualifyingChildSection152eFacts>,
  'totalChildSupportCents' | 'supportProvidedByOneOrBothParentsCents'
> & {
  readonly custody?: Partial<QualifyingChildSection152eFacts['custody']>;
};

function inputWithRelease(
  release: Partial<QualifyingChildSection152eFacts['release']>,
  factOverrides: FactOverrides = {},
): QualifyingChildSection152eInput {
  return {
    taxYear: 2025,
    facts: {
      ...BASE_FACTS,
      ...factOverrides,
      custody: { ...BASE_FACTS.custody, ...factOverrides.custody },
      release: { ...BASE_FACTS.release, ...release },
    },
  };
}

const authorityLocks: Phase1Section152eIndependentGoldenLock['sourceAuthorities'] = [
  {
    id: 'irs.pub-501.2025.qualifying-child-section152e',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.form-8332.2025.section152e-release',
    sourceSnapshotSha256: '527e99ce5812bfcb61cde80dcac3858f7dde5cfcbd74f894f6deb1a7472089f7',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/f8332--2025.pdf',
  },
];

const LOCK_DRAFTS: readonly Omit<Phase1Section152eIndependentGoldenLock, 'fixtureFingerprint'>[] = [
  {
    id: 'PH1-GOLD-152E-2025-FORM8332-RELEASE-CURRENT-YEAR-001',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: authorityLocks,
    sourceLocator: 'Publication 501 (2025), Children of divorced or separated parents, four § 152(e) conditions and benefit-specific limits; Form 8332 (Rev. December 2025), Part I.',
    input: inputWithRelease({}),
    expected: {
      status: 'applies',
      custodialParent: 'parent_1',
      currentTaxpayerRole: 'noncustodial_parent',
      currentTaxpayerMayClaimDependentUnderSection152e: true,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: true,
      noncustodialParentBenefitScope: [
        'dependent_claim',
        'child_tax_credit',
        'credit_for_other_dependents',
        'additional_child_tax_credit',
      ],
      noncustodialParentExcludedBenefits: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      custodialParentPreservedBenefitTests: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      claimAuthorization: {
        status: 'eligible',
        taxYear: 2025,
        claimantRole: 'noncustodial_parent',
        ruleId: 'federal.2025.dependents.qualifying-child-section152e',
        allowedBenefits: [
          'dependent_claim',
          'child_tax_credit',
          'credit_for_other_dependents',
          'additional_child_tax_credit',
        ],
      },
    },
  },
  {
    id: 'PH1-GOLD-152E-2025-FORM8332-WRONG-TAX-YEAR-002',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: authorityLocks,
    sourceLocator: 'Publication 501 (2025), written declaration must release the claim for the current tax year; Form 8332 (Rev. December 2025), Part I tax-year field.',
    input: inputWithRelease({ releaseTaxYears: [2024], releaseSignedYear: 2024 }),
    expected: {
      status: 'does_not_apply',
      custodialParent: 'parent_1',
      currentTaxpayerRole: 'noncustodial_parent',
      currentTaxpayerMayClaimDependentUnderSection152e: false,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: false,
      noncustodialParentBenefitScope: [
        'dependent_claim',
        'child_tax_credit',
        'credit_for_other_dependents',
        'additional_child_tax_credit',
      ],
      noncustodialParentExcludedBenefits: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      custodialParentPreservedBenefitTests: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
    },
  },
  {
    id: 'PH1-GOLD-152E-2025-REVOCATION-PRIOR-YEAR-NOTICE-003',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: authorityLocks,
    sourceLocator: 'Publication 501 (2025), revocation notice timing; Form 8332 (Rev. December 2025), Part III instructions: a 2024 notice can take effect for 2025.',
    input: inputWithRelease({
      revocationPresent: true,
      revocationTaxYears: [2025],
      revocationNoticeYear: 2024,
      revocationNoticeProvidedOrReasonablyAttempted: true,
    }),
    expected: {
      status: 'does_not_apply',
      custodialParent: 'parent_1',
      currentTaxpayerRole: 'noncustodial_parent',
      currentTaxpayerMayClaimDependentUnderSection152e: false,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: false,
      noncustodialParentBenefitScope: [
        'dependent_claim',
        'child_tax_credit',
        'credit_for_other_dependents',
        'additional_child_tax_credit',
      ],
      noncustodialParentExcludedBenefits: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      custodialParentPreservedBenefitTests: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
    },
  },
  {
    id: 'PH1-GOLD-152E-2025-REVOCATION-CURRENT-YEAR-NOTICE-004',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: authorityLocks,
    sourceLocator: 'Publication 501 (2025), revocation notice timing; Form 8332 (Rev. December 2025), Part III instructions: a 2025 notice cannot revoke a 2025 release.',
    input: inputWithRelease({
      releaseTaxYears: [2025, 2026, 2027],
      releaseAllFutureYears: true,
      revocationPresent: true,
      revocationTaxYears: [2026, 2027],
      revocationNoticeYear: 2025,
      revocationNoticeProvidedOrReasonablyAttempted: true,
    }),
    expected: {
      status: 'applies',
      custodialParent: 'parent_1',
      currentTaxpayerRole: 'noncustodial_parent',
      currentTaxpayerMayClaimDependentUnderSection152e: true,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: true,
      noncustodialParentBenefitScope: [
        'dependent_claim',
        'child_tax_credit',
        'credit_for_other_dependents',
        'additional_child_tax_credit',
      ],
      noncustodialParentExcludedBenefits: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      custodialParentPreservedBenefitTests: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      claimAuthorization: {
        status: 'eligible',
        taxYear: 2025,
        claimantRole: 'noncustodial_parent',
        ruleId: 'federal.2025.dependents.qualifying-child-section152e',
        allowedBenefits: [
          'dependent_claim',
          'child_tax_credit',
          'credit_for_other_dependents',
          'additional_child_tax_credit',
        ],
      },
    },
  },
  {
    id: 'PH1-GOLD-152E-2025-PARENT-SUPPORT-EXACTLY-HALF-005',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: authorityLocks,
    sourceLocator: 'Publication 501 (2025), Support Test for Children of Divorced or Separated Parents: parent support must be over half of total support.',
    input: inputWithRelease({}, {
      totalChildSupportCents: 10_000,
      supportProvidedByOneOrBothParentsCents: 5_000,
    }),
    expected: {
      status: 'does_not_apply',
      custodialParent: null,
      currentTaxpayerRole: null,
      currentTaxpayerMayClaimDependentUnderSection152e: false,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: false,
      noncustodialParentBenefitScope: [
        'dependent_claim',
        'child_tax_credit',
        'credit_for_other_dependents',
        'additional_child_tax_credit',
      ],
      noncustodialParentExcludedBenefits: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      custodialParentPreservedBenefitTests: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
    },
  },
  {
    id: 'PH1-GOLD-152E-2025-PARENT-SUPPORT-OVER-HALF-BY-ONE-CENT-006',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: authorityLocks,
    sourceLocator: 'Publication 501 (2025), Support Test for Children of Divorced or Separated Parents: parent support over half satisfies the support fraction, subject to the remaining conditions.',
    input: inputWithRelease({}, {
      totalChildSupportCents: 10_000,
      supportProvidedByOneOrBothParentsCents: 5_001,
    }),
    expected: {
      status: 'applies',
      custodialParent: 'parent_1',
      currentTaxpayerRole: 'noncustodial_parent',
      currentTaxpayerMayClaimDependentUnderSection152e: true,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: true,
      noncustodialParentBenefitScope: [
        'dependent_claim',
        'child_tax_credit',
        'credit_for_other_dependents',
        'additional_child_tax_credit',
      ],
      noncustodialParentExcludedBenefits: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      custodialParentPreservedBenefitTests: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      claimAuthorization: {
        status: 'eligible',
        taxYear: 2025,
        claimantRole: 'noncustodial_parent',
        ruleId: 'federal.2025.dependents.qualifying-child-section152e',
        allowedBenefits: [
          'dependent_claim',
          'child_tax_credit',
          'credit_for_other_dependents',
          'additional_child_tax_credit',
        ],
      },
    },
  },
  {
    id: 'PH1-GOLD-152E-2025-PARENT-CUSTODY-EXACTLY-HALF-007',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: authorityLocks,
    sourceLocator: 'Publication 501 (2025), Support Test for Children of Divorced or Separated Parents: the child must be in one or both parents custody for more than half the year.',
    input: inputWithRelease({}, {
      custody: {
        nightsWithParent1: 100,
        nightsWithParent2: 82,
        nightsInCustodyOfEitherParent: 182,
      },
    }),
    expected: {
      status: 'does_not_apply',
      custodialParent: null,
      currentTaxpayerRole: null,
      currentTaxpayerMayClaimDependentUnderSection152e: false,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: false,
      noncustodialParentBenefitScope: [
        'dependent_claim',
        'child_tax_credit',
        'credit_for_other_dependents',
        'additional_child_tax_credit',
      ],
      noncustodialParentExcludedBenefits: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      custodialParentPreservedBenefitTests: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
    },
  },
  {
    id: 'PH1-GOLD-152E-2025-PARENT-CUSTODY-OVER-HALF-008',
    revision: 1,
    taxYear: 2025,
    sourceAuthorities: authorityLocks,
    sourceLocator: 'Publication 501 (2025), Support Test for Children of Divorced or Separated Parents: 183 custody nights is more than half of 2025.',
    input: inputWithRelease({}, {
      custody: {
        nightsWithParent1: 100,
        nightsWithParent2: 83,
        nightsInCustodyOfEitherParent: 183,
      },
    }),
    expected: {
      status: 'applies',
      custodialParent: 'parent_1',
      currentTaxpayerRole: 'noncustodial_parent',
      currentTaxpayerMayClaimDependentUnderSection152e: true,
      currentTaxpayerMayClaimCtcOdcActcUnderSection152e: true,
      noncustodialParentBenefitScope: [
        'dependent_claim',
        'child_tax_credit',
        'credit_for_other_dependents',
        'additional_child_tax_credit',
      ],
      noncustodialParentExcludedBenefits: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      custodialParentPreservedBenefitTests: [
        'head_of_household',
        'child_and_dependent_care_credit',
        'dependent_care_benefits_exclusion',
        'earned_income_credit',
      ],
      claimAuthorization: {
        status: 'eligible',
        taxYear: 2025,
        claimantRole: 'noncustodial_parent',
        ruleId: 'federal.2025.dependents.qualifying-child-section152e',
        allowedBenefits: [
          'dependent_claim',
          'child_tax_credit',
          'credit_for_other_dependents',
          'additional_child_tax_credit',
        ],
      },
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH1-GOLD-152E-2025-FORM8332-RELEASE-CURRENT-YEAR-001': 'fnv1a-32:0e961c3e',
  'PH1-GOLD-152E-2025-FORM8332-WRONG-TAX-YEAR-002': 'fnv1a-32:2b625677',
  'PH1-GOLD-152E-2025-REVOCATION-PRIOR-YEAR-NOTICE-003': 'fnv1a-32:7c52e7a5',
  'PH1-GOLD-152E-2025-REVOCATION-CURRENT-YEAR-NOTICE-004': 'fnv1a-32:10e58738',
  'PH1-GOLD-152E-2025-PARENT-SUPPORT-EXACTLY-HALF-005': 'fnv1a-32:51eebfdb',
  'PH1-GOLD-152E-2025-PARENT-SUPPORT-OVER-HALF-BY-ONE-CENT-006': 'fnv1a-32:84e5cabf',
  'PH1-GOLD-152E-2025-PARENT-CUSTODY-EXACTLY-HALF-007': 'fnv1a-32:d95f532b',
  'PH1-GOLD-152E-2025-PARENT-CUSTODY-OVER-HALF-008': 'fnv1a-32:f6998f8e',
};

export const PHASE1_SECTION152E_INDEPENDENT_GOLDEN_LOCKS: readonly Phase1Section152eIndependentGoldenLock[] = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
