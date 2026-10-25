import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { Phase2Schedule1ABusinessTipWorksheetInput } from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-worksheet';

const IRS_2025_INSTRUCTIONS = {
  id: 'irs.form-1040-instructions.2025',
  sha256: '482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf',
  locator: 'Instructions for Schedule 1-A, Line 5; Multiple Trades or Businesses Worksheet; Net income limitation Examples 1–3.',
} as const;

const IRS_2025_SCHEDULE_1A = {
  id: 'irs.schedule-1-a.additional-deductions.2025',
  sha256: '64f97b38ff4218e2f188fd55a8aab7043556687487c82bbefe0b6dd1a956ecd4',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040s1a--2025.pdf',
  locator: 'Part II, Schedule 1-A line 5.',
} as const;

const IRS_2026_DRAFT_SCHEDULE_1A = {
  id: 'irs.schedule-1-a.additional-deductions.2026-draft',
  sha256: 'e22aec7feb2f5b734e16ee74d70acfdfdc0d66a5292f69cf0ced3b87543d95ac',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f1040s1a--2026-draft.pdf',
  locator: 'Draft Part II, line 6 columns (iii)–(xiii), and line 7. Draft form created June 16, 2026.',
} as const;

const IRS_2026_FINAL_TIP_REGULATION = {
  id: 'irs.internal-revenue-bulletin.2026-18.section-224',
  sha256: '7a424e393915da2218968067bcd0a1c1ab758e13102c07796e2ca37a4b1f6cb0',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/irb26-18.pdf',
  locator: '26 CFR 1.224-1(c), self-employed qualified-tip deduction limit.',
} as const;

interface BusinessTipGoldenLockDraft {
  readonly id: string;
  readonly taxYear: 2025 | 2026;
  readonly sourceAuthorities: readonly (typeof IRS_2025_INSTRUCTIONS | typeof IRS_2025_SCHEDULE_1A | typeof IRS_2026_DRAFT_SCHEDULE_1A | typeof IRS_2026_FINAL_TIP_REGULATION)[];
  readonly independentDerivation: string;
  readonly input: Phase2Schedule1ABusinessTipWorksheetInput;
  readonly expected: {
    readonly destinationLine: '5' | '7';
    readonly candidateAmountCents: number;
    readonly businesses: readonly {
      readonly businessId: string;
      readonly netIncomeLimitCents: number;
      readonly totalReportedQualifiedTipsCents: number;
      readonly limitedBusinessTipAmountCents: number;
      readonly formWorksheetLines: Readonly<Record<string, number>>;
    }[];
  };
}

const LOCK_DRAFTS: readonly BusinessTipGoldenLockDraft[] = [
  {
    id: 'PH2-GOLD-SCHEDULE1A-2025-BUSINESS-TIPS-IRS-EXAMPLE-1',
    taxYear: 2025,
    sourceAuthorities: [IRS_2025_INSTRUCTIONS, IRS_2025_SCHEDULE_1A],
    independentDerivation: 'The IRS instructions state $5,000 gross business income less $500 Schedule C expenses yields $4,500 Schedule C line 31 profit. With no additional allocable deductions and $500 qualified tips, the worksheet amount is the lesser of $4,500 and $500: $500.',
    input: {
      taxYear: 2025,
      businesses: [{
        businessId: 'tutoring',
        recipient: 'primary',
        businessSchedule: 'schedule_c',
        scheduleCLine31NetProfitCents: 450_000,
        allocableDeductions: {
          deductibleSelfEmploymentTaxCents: 0,
          selfEmployedRetirementPlanCents: 0,
          selfEmployedHealthInsuranceCents: 0,
          otherAllocableExcludingNamedCents: 0,
        },
        forms1099: [{
          formId: 'tutoring-1099-nec',
          formType: '1099_nec',
          reportedGrossCents: 500_000,
          reportedQualifiedTipsCents: 50_000,
        }],
      }],
    },
    expected: {
      destinationLine: '5',
      candidateAmountCents: 50_000,
      businesses: [{
        businessId: 'tutoring',
        netIncomeLimitCents: 450_000,
        totalReportedQualifiedTipsCents: 50_000,
        limitedBusinessTipAmountCents: 50_000,
        formWorksheetLines: {
          '1b-net-profit-from-Schedule-C-line-31': 450_000,
          '1c-other-allocable-deductions': 0,
          '1d-net-income-limit-zero-floored': 450_000,
          '1i-qualified-tips-total': 50_000,
          '1j-lesser-of-net-income-limit-or-tips': 50_000,
        },
      }],
    },
  },
  {
    id: 'PH2-GOLD-SCHEDULE1A-2025-BUSINESS-TIPS-IRS-EXAMPLE-2',
    taxYear: 2025,
    sourceAuthorities: [IRS_2025_INSTRUCTIONS, IRS_2025_SCHEDULE_1A],
    independentDerivation: 'The IRS instructions state $15,000 gross business income less $14,000 Schedule C expenses yields $1,000 Schedule C line 31 profit. With no additional allocable deductions and $1,800 qualified tips, the worksheet amount is limited to $1,000.',
    input: {
      taxYear: 2025,
      businesses: [{
        businessId: 'rideshare',
        recipient: 'primary',
        businessSchedule: 'schedule_c',
        scheduleCLine31NetProfitCents: 100_000,
        allocableDeductions: {
          deductibleSelfEmploymentTaxCents: 0,
          selfEmployedRetirementPlanCents: 0,
          selfEmployedHealthInsuranceCents: 0,
          otherAllocableExcludingNamedCents: 0,
        },
        forms1099: [{
          formId: 'rideshare-1099-nec',
          formType: '1099_nec',
          reportedGrossCents: 1_800_000,
          reportedQualifiedTipsCents: 180_000,
        }],
      }],
    },
    expected: {
      destinationLine: '5',
      candidateAmountCents: 100_000,
      businesses: [{
        businessId: 'rideshare',
        netIncomeLimitCents: 100_000,
        totalReportedQualifiedTipsCents: 180_000,
        limitedBusinessTipAmountCents: 100_000,
        formWorksheetLines: {
          '1b-net-profit-from-Schedule-C-line-31': 100_000,
          '1c-other-allocable-deductions': 0,
          '1d-net-income-limit-zero-floored': 100_000,
          '1i-qualified-tips-total': 180_000,
          '1j-lesser-of-net-income-limit-or-tips': 100_000,
        },
      }],
    },
  },
  {
    id: 'PH2-GOLD-SCHEDULE1A-2025-BUSINESS-TIPS-IRS-EXAMPLE-3',
    taxYear: 2025,
    sourceAuthorities: [IRS_2025_INSTRUCTIONS, IRS_2025_SCHEDULE_1A],
    independentDerivation: 'The IRS instructions combine Examples 1 and 2 for one taxpayer: $500 allowed from tutoring plus $1,000 allowed from rideshare equals $1,500 on Schedule 1-A line 5. The net-income limitation is applied separately to each business before summing.',
    input: {
      taxYear: 2025,
      businesses: [
        {
          businessId: 'tutoring',
          recipient: 'primary',
          businessSchedule: 'schedule_c',
          scheduleCLine31NetProfitCents: 450_000,
          allocableDeductions: {
            deductibleSelfEmploymentTaxCents: 0,
            selfEmployedRetirementPlanCents: 0,
            selfEmployedHealthInsuranceCents: 0,
            otherAllocableExcludingNamedCents: 0,
          },
          forms1099: [{
            formId: 'tutoring-1099-nec',
            formType: '1099_nec',
            reportedGrossCents: 500_000,
            reportedQualifiedTipsCents: 50_000,
          }],
        },
        {
          businessId: 'rideshare',
          recipient: 'primary',
          businessSchedule: 'schedule_c',
          scheduleCLine31NetProfitCents: 100_000,
          allocableDeductions: {
            deductibleSelfEmploymentTaxCents: 0,
            selfEmployedRetirementPlanCents: 0,
            selfEmployedHealthInsuranceCents: 0,
            otherAllocableExcludingNamedCents: 0,
          },
          forms1099: [{
            formId: 'rideshare-1099-nec',
            formType: '1099_nec',
            reportedGrossCents: 1_800_000,
            reportedQualifiedTipsCents: 180_000,
          }],
        },
      ],
    },
    expected: {
      destinationLine: '5',
      candidateAmountCents: 150_000,
      businesses: [
        {
          businessId: 'tutoring',
          netIncomeLimitCents: 450_000,
          totalReportedQualifiedTipsCents: 50_000,
          limitedBusinessTipAmountCents: 50_000,
          formWorksheetLines: {
            '1b-net-profit-from-Schedule-C-line-31': 450_000,
            '1c-other-allocable-deductions': 0,
            '1d-net-income-limit-zero-floored': 450_000,
            '1i-qualified-tips-total': 50_000,
            '1j-lesser-of-net-income-limit-or-tips': 50_000,
          },
        },
        {
          businessId: 'rideshare',
          netIncomeLimitCents: 100_000,
          totalReportedQualifiedTipsCents: 180_000,
          limitedBusinessTipAmountCents: 100_000,
          formWorksheetLines: {
            '1b-net-profit-from-Schedule-C-line-31': 100_000,
            '1c-other-allocable-deductions': 0,
            '1d-net-income-limit-zero-floored': 100_000,
            '1i-qualified-tips-total': 180_000,
            '1j-lesser-of-net-income-limit-or-tips': 100_000,
          },
        },
      ],
    },
  },
  {
    id: 'PH2-GOLD-SCHEDULE1A-2026-DRAFT-BUSINESS-TIPS-THREE-1099S',
    taxYear: 2026,
    sourceAuthorities: [IRS_2026_DRAFT_SCHEDULE_1A, IRS_2026_FINAL_TIP_REGULATION],
    independentDerivation: 'The draft Schedule 1-A line 6(v) subtracts other allocable deductions from Schedule C line 31, floored at zero under final 26 CFR 1.224-1(c). Here $2,500 profit less $500 in four separately transcribed deduction components leaves $2,000. Three draft 1099 tip boxes sum to $2,200, so line 6(xiii) is $2,000 and line 7 is $2,000.',
    input: {
      taxYear: 2026,
      businesses: [{
        businessId: 'salon',
        recipient: 'primary',
        businessSchedule: 'schedule_c',
        scheduleCLine31NetProfitCents: 250_000,
        allocableDeductions: {
          deductibleSelfEmploymentTaxCents: 10_000,
          selfEmployedRetirementPlanCents: 5_000,
          selfEmployedHealthInsuranceCents: 10_000,
          otherAllocableExcludingNamedCents: 25_000,
        },
        forms1099: [
          { formId: 'salon-1099-nec', formType: '1099_nec', reportedGrossCents: 120_000, reportedQualifiedTipsCents: 100_000 },
          { formId: 'salon-1099-misc', formType: '1099_misc', reportedGrossCents: 100_000, reportedQualifiedTipsCents: 90_000 },
          { formId: 'salon-1099-k', formType: '1099_k', reportedGrossCents: 80_000, reportedQualifiedTipsCents: 30_000 },
        ],
      }],
    },
    expected: {
      destinationLine: '7',
      candidateAmountCents: 200_000,
      businesses: [{
        businessId: 'salon',
        netIncomeLimitCents: 200_000,
        totalReportedQualifiedTipsCents: 220_000,
        limitedBusinessTipAmountCents: 200_000,
        formWorksheetLines: {
          '6-iii-net-profit': 250_000,
          '6-iv-other-allocable-deductions': 50_000,
          '6-v-net-income-limit-zero-floored': 200_000,
          '6-xii-qualified-tips-total': 220_000,
          '6-xiii-lesser-of-net-income-limit-or-tips': 200_000,
        },
      }],
    },
  },
  {
    id: 'PH2-GOLD-SCHEDULE1A-2026-DRAFT-BUSINESS-TIPS-ZERO-FLOOR',
    taxYear: 2026,
    sourceAuthorities: [IRS_2026_DRAFT_SCHEDULE_1A, IRS_2026_FINAL_TIP_REGULATION],
    independentDerivation: 'Final 26 CFR 1.224-1(c) limits self-employed qualified tips to gross business income, including tips, less other allocable deductions. Schedule 1-A draft line 6(v) implements the subtraction. Because $1,000 Schedule C line 31 profit less $1,200 allocable deductions is negative, the statutory/form limit is zero; $500 reported tips yield zero allowed business tips.',
    input: {
      taxYear: 2026,
      businesses: [{
        businessId: 'photography',
        recipient: 'primary',
        businessSchedule: 'schedule_c',
        scheduleCLine31NetProfitCents: 100_000,
        allocableDeductions: {
          deductibleSelfEmploymentTaxCents: 20_000,
          selfEmployedRetirementPlanCents: 30_000,
          selfEmployedHealthInsuranceCents: 40_000,
          otherAllocableExcludingNamedCents: 30_000,
        },
        forms1099: [{
          formId: 'photography-1099-nec',
          formType: '1099_nec',
          reportedGrossCents: 600_000,
          reportedQualifiedTipsCents: 50_000,
        }],
      }],
    },
    expected: {
      destinationLine: '7',
      candidateAmountCents: 0,
      businesses: [{
        businessId: 'photography',
        netIncomeLimitCents: 0,
        totalReportedQualifiedTipsCents: 50_000,
        limitedBusinessTipAmountCents: 0,
        formWorksheetLines: {
          '6-iii-net-profit': 100_000,
          '6-iv-other-allocable-deductions': 120_000,
          '6-v-net-income-limit-zero-floored': 0,
          '6-xii-qualified-tips-total': 50_000,
          '6-xiii-lesser-of-net-income-limit-or-tips': 0,
        },
      }],
    },
  },
];

const LOCK_FINGERPRINTS: Readonly<Record<string, string>> = {
  'PH2-GOLD-SCHEDULE1A-2025-BUSINESS-TIPS-IRS-EXAMPLE-1': 'fnv1a-32:990767d4',
  'PH2-GOLD-SCHEDULE1A-2025-BUSINESS-TIPS-IRS-EXAMPLE-2': 'fnv1a-32:658d2297',
  'PH2-GOLD-SCHEDULE1A-2025-BUSINESS-TIPS-IRS-EXAMPLE-3': 'fnv1a-32:e29eabab',
  'PH2-GOLD-SCHEDULE1A-2026-DRAFT-BUSINESS-TIPS-THREE-1099S': 'fnv1a-32:17b08f4b',
  'PH2-GOLD-SCHEDULE1A-2026-DRAFT-BUSINESS-TIPS-ZERO-FLOOR': 'fnv1a-32:1a8096d3',
};

export const PHASE2_SCHEDULE1A_BUSINESS_TIP_WORKSHEET_GOLDEN_LOCKS = deepFreeze(
  LOCK_DRAFTS.map((lock) => ({
    ...lock,
    fixtureFingerprint: LOCK_FINGERPRINTS[lock.id]!,
  })),
);
