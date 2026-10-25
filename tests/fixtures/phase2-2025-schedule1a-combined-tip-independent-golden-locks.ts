import { createDeterministicFingerprint, deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { Phase2Schedule1ACombinedTipCandidateInput } from '@/engines/tax/accuracy/phase2-schedule1a-combined-tip-candidate';

const IRS_2025_INSTRUCTIONS = {
  id: 'irs.form-1040-instructions.2025',
  sha256: '482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf',
  locator: 'Instructions for Schedule 1-A Part II, lines 5–13; Multiple Trades or Businesses Worksheet; Net income limitation Examples 1–3.',
} as const;

const IRS_2025_SCHEDULE_1A = {
  id: 'irs.schedule-1-a.additional-deductions.2025',
  sha256: '64f97b38ff4218e2f188fd55a8aab7043556687487c82bbefe0b6dd1a956ecd4',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040s1a--2025.pdf',
  locator: 'Part II lines 4c–13; $25,000 cap; $150,000/$300,000 threshold; line 11 whole $1,000 increments.',
} as const;

type CombinedTipGoldenLockDraft = {
  readonly id: string;
  readonly sourceAuthorities: readonly (typeof IRS_2025_INSTRUCTIONS | typeof IRS_2025_SCHEDULE_1A)[];
  readonly independentDerivation: string;
  readonly input: Phase2Schedule1ACombinedTipCandidateInput;
  readonly expected: {
    readonly status: 'candidate_only';
    readonly lines: Readonly<Record<string, number>>;
    readonly businessLine5Cents: readonly number[];
  };
};

const LOCK_DRAFTS: readonly CombinedTipGoldenLockDraft[] = [
  {
    id: 'PH2-GOLD-2025-SCHEDULE1A-EMPLOYEE-PLUS-MULTI-BUSINESS-TIPS',
    sourceAuthorities: [IRS_2025_INSTRUCTIONS, IRS_2025_SCHEDULE_1A],
    independentDerivation: 'The IRS instructions examples independently limit $500 tutoring tips to $500 and $1,800 rideshare tips to $1,000, for $1,500 on line 5. Add the independently supplied $20,000 employee line 4c: line 6 and line 7 are $21,500. At $151,000 MAGI, line 10 is $1,000, line 11 is 1, line 12 is $100, and line 13 is $21,400.',
    input: {
      taxYear: 2025,
      filingStatus: 'single',
      employeeQualifiedTipsCents: 2_000_000,
      completeBusinessActivityInventory: true,
      completeCurrentBusinessSourceMatches: true,
      allPotentialTipActivitiesSupported: true,
      businesses: [
        { businessId: 'tutoring', reviewStatus: 'eligible_candidate', adjudicationCurrent: true, reportedQualifiedTipsCents: 50_000, netIncomeLimitCents: 450_000 },
        { businessId: 'rideshare', reviewStatus: 'eligible_candidate', adjudicationCurrent: true, reportedQualifiedTipsCents: 180_000, netIncomeLimitCents: 100_000 },
      ],
      schedule1AMagiLine3Cents: 15_100_000,
      completeSchedule1AMagiSourceSet: true,
    },
    expected: {
      status: 'candidate_only',
      lines: { '4c': 2_000_000, '5': 150_000, '6': 2_150_000, '7': 2_150_000, '8': 15_100_000, '9': 15_000_000, '10': 100_000, '11': 1, '12': 10_000, '13': 2_140_000 },
      businessLine5Cents: [50_000, 100_000],
    },
  },
  {
    id: 'PH2-GOLD-2025-SCHEDULE1A-COMBINED-25000-CAP-AND-FULL-PHASEOUT',
    sourceAuthorities: [IRS_2025_INSTRUCTIONS, IRS_2025_SCHEDULE_1A],
    independentDerivation: 'The IRS Schedule 1-A caps the combined line 4c and line 5 amount at $25,000. A $24,000 employee amount plus $5,000 business amount gives $29,000 on line 6 and $25,000 on line 7. At $400,000 single MAGI, 250 whole $1,000 increments above $150,000 reduce the deduction by $25,000, so line 13 is zero.',
    input: {
      taxYear: 2025,
      filingStatus: 'single',
      employeeQualifiedTipsCents: 2_400_000,
      completeBusinessActivityInventory: true,
      completeCurrentBusinessSourceMatches: true,
      allPotentialTipActivitiesSupported: true,
      businesses: [{ businessId: 'salon', reviewStatus: 'eligible_candidate', adjudicationCurrent: true, reportedQualifiedTipsCents: 500_000, netIncomeLimitCents: 700_000 }],
      schedule1AMagiLine3Cents: 40_000_000,
      completeSchedule1AMagiSourceSet: true,
    },
    expected: {
      status: 'candidate_only',
      lines: { '4c': 2_400_000, '5': 500_000, '6': 2_900_000, '7': 2_500_000, '8': 40_000_000, '9': 15_000_000, '10': 25_000_000, '11': 250, '12': 2_500_000, '13': 0 },
      businessLine5Cents: [500_000],
    },
  },
  {
    id: 'PH2-GOLD-2025-SCHEDULE1A-PHASEOUT-FRACTIONAL-THOUSAND-FLOOR',
    sourceAuthorities: [IRS_2025_INSTRUCTIONS, IRS_2025_SCHEDULE_1A],
    independentDerivation: 'The Schedule 1-A line 11 instruction decreases a non-whole result to the next lower whole number. $150,999.99 MAGI is only $999.99 above the single threshold, so line 11 is zero and the $10,500 combined deduction candidate is not reduced.',
    input: {
      taxYear: 2025,
      filingStatus: 'single',
      employeeQualifiedTipsCents: 1_000_000,
      completeBusinessActivityInventory: true,
      completeCurrentBusinessSourceMatches: true,
      allPotentialTipActivitiesSupported: true,
      businesses: [{ businessId: 'tutoring', reviewStatus: 'eligible_candidate', adjudicationCurrent: true, reportedQualifiedTipsCents: 50_000, netIncomeLimitCents: 450_000 }],
      schedule1AMagiLine3Cents: 15_099_999,
      completeSchedule1AMagiSourceSet: true,
    },
    expected: {
      status: 'candidate_only',
      lines: { '4c': 1_000_000, '5': 50_000, '6': 1_050_000, '7': 1_050_000, '8': 15_099_999, '9': 15_000_000, '10': 99_999, '11': 0, '12': 0, '13': 1_050_000 },
      businessLine5Cents: [50_000],
    },
  },
  {
    id: 'PH2-GOLD-2025-SCHEDULE1A-JOINT-MAGI-THRESHOLD',
    sourceAuthorities: [IRS_2025_INSTRUCTIONS, IRS_2025_SCHEDULE_1A],
    independentDerivation: 'For married filing jointly, the Schedule 1-A threshold is $300,000. At $301,000 MAGI, exactly one whole $1,000 increment reduces the combined $15,500 line 7 amount by $100 to $15,400.',
    input: {
      taxYear: 2025,
      filingStatus: 'married_jointly',
      employeeQualifiedTipsCents: 1_500_000,
      completeBusinessActivityInventory: true,
      completeCurrentBusinessSourceMatches: true,
      allPotentialTipActivitiesSupported: true,
      businesses: [{ businessId: 'tutoring', reviewStatus: 'eligible_candidate', adjudicationCurrent: true, reportedQualifiedTipsCents: 50_000, netIncomeLimitCents: 450_000 }],
      schedule1AMagiLine3Cents: 30_100_000,
      completeSchedule1AMagiSourceSet: true,
    },
    expected: {
      status: 'candidate_only',
      lines: { '4c': 1_500_000, '5': 50_000, '6': 1_550_000, '7': 1_550_000, '8': 30_100_000, '9': 30_000_000, '10': 100_000, '11': 1, '12': 10_000, '13': 1_540_000 },
      businessLine5Cents: [50_000],
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH2-GOLD-2025-SCHEDULE1A-EMPLOYEE-PLUS-MULTI-BUSINESS-TIPS': 'fnv1a-32:6fdcabcb',
  'PH2-GOLD-2025-SCHEDULE1A-COMBINED-25000-CAP-AND-FULL-PHASEOUT': 'fnv1a-32:dc0b0886',
  'PH2-GOLD-2025-SCHEDULE1A-PHASEOUT-FRACTIONAL-THOUSAND-FLOOR': 'fnv1a-32:29ca0900',
  'PH2-GOLD-2025-SCHEDULE1A-JOINT-MAGI-THRESHOLD': 'fnv1a-32:54389935',
};

export const PHASE2_SCHEDULE1A_COMBINED_TIP_GOLDEN_LOCKS = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
    computedFingerprint: createDeterministicFingerprint(lock),
  })),
);
