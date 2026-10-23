import { deepFreeze } from './integrity';
import type {
  FederalScheduleCAccuracyInput,
  FederalScheduleCBusinessInput,
} from './federal-schedule-c-accuracy';
import type {
  TaxScenarioBoundaryMetadata,
  TaxScenarioClass,
  TaxScenarioLayer,
} from './types';

export interface FederalScheduleCScenarioDraft {
  readonly id: string;
  readonly title: string;
  readonly layer: TaxScenarioLayer;
  readonly scenarioClass: TaxScenarioClass;
  readonly tags: readonly string[];
  readonly boundary: TaxScenarioBoundaryMetadata;
  readonly input: FederalScheduleCAccuracyInput;
}

function singleBiz(
  bizId: string,
  overrides: Partial<FederalScheduleCBusinessInput>,
): FederalScheduleCBusinessInput {
  const { receiptsReconciliation, ...businessOverrides } = overrides;
  return {
    businessId: bizId,
    businessName: `${bizId} Consulting`,
    recipient: 'primary',
    ...businessOverrides,
    receiptsReconciliation: {
      costOfGoodsSoldCents: 0,
      costOfGoodsSoldReconciliationVerified: true,
      otherBusinessIncomeCents: 0,
      otherBusinessIncomeReconciliationVerified: true,
      ...receiptsReconciliation,
    },
  };
}

function baseInput(
  businesses: FederalScheduleCBusinessInput[],
  overrides: Partial<FederalScheduleCAccuracyInput> = {},
): FederalScheduleCAccuracyInput {
  const filingStatus = overrides.filingStatus ?? 'single';
  return {
    taxYear: 2025,
    filingStatus,
    primaryHasValidEmploymentSsn: true,
    businesses,
    ...overrides,
    scheduleSeWageCoordinationByRecipient: overrides.scheduleSeWageCoordinationByRecipient ?? [
      {
        recipient: 'primary',
        churchEmployeeIncomeCents: 0,
        churchEmployeeIncomeReconciliationVerified: true,
        form4137Filed: false,
        form4137Line10SocialSecurityTipsCents: 0,
        form8919Filed: false,
        form8919Line10SocialSecurityWagesCents: 0,
        railroadTier1CompensationCents: 0,
        reconciliationVerified: true,
      },
      ...(filingStatus === 'married_jointly' ? [{
        recipient: 'spouse' as const,
        churchEmployeeIncomeCents: 0,
        churchEmployeeIncomeReconciliationVerified: true,
        form4137Filed: false,
        form4137Line10SocialSecurityTipsCents: 0,
        form8919Filed: false,
        form8919Line10SocialSecurityWagesCents: 0,
        railroadTier1CompensationCents: 0,
        reconciliationVerified: true,
      }] : []),
    ],
  };
}

const BASE_SCENARIOS: readonly FederalScheduleCScenarioDraft[] = [
  // Group A: Basic 1099 Income (FED-SC-001 through FED-SC-010)
  {
    id: 'FED-SC-001',
    title: 'Single freelancer with one Form 1099-NEC ($60,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['1099-nec', 'single-business', 'group-a'],
    boundary: { dimension: 'gross income', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Acme Corp', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-002',
    title: 'Freelancer with multiple 1099-NECs ($30,000 + $45,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['multiple-1099-nec', 'single-business', 'group-a'],
    boundary: { dimension: 'gross income', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [
          { id: 'nec-1', payerName: 'Client Alpha', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 3_000_000 },
          { id: 'nec-2', payerName: 'Client Beta', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_500_000 },
        ],
      }),
    ]),
  },
  {
    id: 'FED-SC-003',
    title: 'Freelancer with 1099-NEC ($50,000) and unreported cash receipts ($12,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['1099-nec', 'cash-receipts', 'group-a'],
    boundary: { dimension: 'gross income', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client Gamma', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        receiptsReconciliation: { unreportedCashReceiptsCents: 1_200_000 },
      }),
    ]),
  },
  {
    id: 'FED-SC-004',
    title: 'Freelancer with 1099-K income ($75,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['1099-k', 'platform-income', 'group-a'],
    boundary: { dimension: 'gross income', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099K: [{ id: 'k-1', platformName: 'Stripe', recipient: 'primary', reportingStatus: 'original', box1aGrossPaymentAmountCents: 7_500_000 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-005',
    title: 'Freelancer with 1099-NEC ($40,000) + 1099-K ($35,000) from same business',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['1099-nec', '1099-k', 'same-business', 'group-a'],
    boundary: { dimension: 'gross income', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Direct Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_000_000 }],
        forms1099K: [{ id: 'k-1', platformName: 'Payment Gateway', recipient: 'primary', reportingStatus: 'original', box1aGrossPaymentAmountCents: 3_500_000 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-006',
    title: 'Freelancer with payment-platform income but no 1099 ($15,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['platform-no-1099', 'under-threshold', 'group-a'],
    boundary: { dimension: 'gross income', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        receiptsReconciliation: { paymentPlatformDirectSalesCents: 1_500_000 },
      }),
    ]),
  },
  {
    id: 'FED-SC-007',
    title: 'Freelancer with business income reported on 1099-MISC Box 3 ($25,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['1099-misc', 'trade-income', 'group-a'],
    boundary: { dimension: 'gross income', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Misc: [{ id: 'misc-1', payerName: 'Publishing Partner', recipient: 'primary', reportingStatus: 'original', box3OtherIncomeCents: 2_500_000, isBusinessTradeIncome: true, businessIncomeClassificationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-008',
    title: 'Freelancer with W-2 ($65,000) + 1099-NEC ($35,000)',
    layer: 'cross_engine',
    scenarioClass: 'normal',
    tags: ['w2-plus-1099', 'cross-income', 'group-a'],
    boundary: { dimension: 'combined wages', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client Delta', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 3_500_000 }],
      })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'DayJob Inc', recipient: 'primary',
          box1FederalTaxableWagesCents: 6_500_000, box2FederalIncomeTaxWithheldCents: 700_000,
          box3SocialSecurityWagesCents: 6_500_000, box4SocialSecurityTaxWithheldCents: 403_000,
          box5MedicareWagesCents: 6_500_000, box6MedicareTaxWithheldCents: 94_250, box7SocialSecurityTipsCents: 0
        }],
      },
    ),
  },
  {
    id: 'FED-SC-009',
    title: 'Freelancer with W-2 ($80,000) + 1099-K ($20,000)',
    layer: 'cross_engine',
    scenarioClass: 'normal',
    tags: ['w2-plus-1099k', 'group-a'],
    boundary: { dimension: 'combined income', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', {
        forms1099K: [{ id: 'k-1', platformName: 'Online Marketplace', recipient: 'primary', reportingStatus: 'original', box1aGrossPaymentAmountCents: 2_000_000 }],
      })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'Tech Corp', recipient: 'primary',
          box1FederalTaxableWagesCents: 8_000_000, box2FederalIncomeTaxWithheldCents: 950_000,
          box3SocialSecurityWagesCents: 8_000_000, box4SocialSecurityTaxWithheldCents: 496_000,
          box5MedicareWagesCents: 8_000_000, box6MedicareTaxWithheldCents: 116_000, box7SocialSecurityTipsCents: 0
        }],
      },
    ),
  },
  {
    id: 'FED-SC-010',
    title: 'Freelancer with W-2 ($50,000) + multiple 1099 forms ($25,000 NEC + $15,000 K)',
    layer: 'cross_engine',
    scenarioClass: 'normal',
    tags: ['w2-plus-multiple-1099', 'group-a'],
    boundary: { dimension: 'combined income', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client Epsilon', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 2_500_000 }],
        forms1099K: [{ id: 'k-1', platformName: 'Platform Hub', recipient: 'primary', reportingStatus: 'original', box1aGrossPaymentAmountCents: 1_500_000 }],
      })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'Primary Employer', recipient: 'primary',
          box1FederalTaxableWagesCents: 5_000_000, box2FederalIncomeTaxWithheldCents: 500_000,
          box3SocialSecurityWagesCents: 5_000_000, box4SocialSecurityTaxWithheldCents: 310_000,
          box5MedicareWagesCents: 5_000_000, box6MedicareTaxWithheldCents: 72_500, box7SocialSecurityTipsCents: 0
        }],
      },
    ),
  },

  // Group B: Revenue Reconciliation (FED-SC-011 through FED-SC-020)
  {
    id: 'FED-SC-011',
    title: '1099 amount equals actual business receipts ($50,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['exact-reconciliation', 'group-b'],
    boundary: { dimension: 'reconciliation', relation: 'exact' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Exact Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        receiptsReconciliation: { grossReceiptsPerTaxpayerLedgerCents: 5_000_000 },
      }),
    ]),
  },
  {
    id: 'FED-SC-012',
    title: '1099 amount is lower than actual business receipts ($40,000 1099 vs $55,000 ledger)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['higher-ledger-receipts', 'group-b'],
    boundary: { dimension: 'gross receipts', relation: 'above' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Payer A', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_000_000 }],
        receiptsReconciliation: { grossReceiptsPerTaxpayerLedgerCents: 5_500_000 },
      }),
    ]),
  },
  {
    id: 'FED-SC-013',
    title: '1099 amount higher than taxpayer accounting records ($60,000 1099 vs $50,000 ledger)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['ledger-override', 'group-b'],
    boundary: { dimension: 'gross receipts', relation: 'below' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Payer B', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        receiptsReconciliation: { grossReceiptsPerTaxpayerLedgerCents: 5_000_000 },
      }),
    ]),
  },
  {
    id: 'FED-SC-014',
    title: 'Duplicate 1099 received from payer ($50,000 original + $50,000 duplicate)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['duplicate-1099-resolution', 'group-b'],
    boundary: { dimension: 'duplicate resolution', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [
          { id: 'nec-orig', payerName: 'Payer C', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 },
          { id: 'nec-dup', payerName: 'Payer C', recipient: 'primary', reportingStatus: 'duplicate_disputed', box1NonemployeeCompensationCents: 5_000_000 },
        ],
      }),
    ]),
  },
  {
    id: 'FED-SC-015',
    title: 'Corrected 1099 replacement ($60,000 original replaced by $45,000 corrected)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['corrected-1099', 'group-b'],
    boundary: { dimension: 'corrected form', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [
          { id: 'nec-orig', payerName: 'Payer D', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 },
          { id: 'nec-corr', payerName: 'Payer D', recipient: 'primary', reportingStatus: 'corrected_replacement', correctsFormId: 'nec-orig', box1NonemployeeCompensationCents: 4_500_000 },
        ],
      }),
    ]),
  },
  {
    id: 'FED-SC-016',
    title: '1099 issued to taxpayer but $15,000 payment belongs to business partner (nominee distribution)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['nominee-distribution', 'group-b'],
    boundary: { dimension: 'nominee exclusion', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client Group', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        receiptsReconciliation: { nomineeDistributionsToPartnersCents: 1_500_000 },
      }),
    ]),
  },
  {
    id: 'FED-SC-017',
    title: 'Customer refund reduces gross receipts ($80,000 gross − $5,000 refund)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['customer-refund', 'returns-allowances', 'group-b'],
    boundary: { dimension: 'returns', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099K: [{ id: 'k-1', platformName: 'Online Store', recipient: 'primary', reportingStatus: 'original', box1aGrossPaymentAmountCents: 8_000_000 }],
        receiptsReconciliation: { customerRefundsCents: 500_000 },
      }),
    ]),
  },
  {
    id: 'FED-SC-018',
    title: 'Chargeback reduces receipts ($70,000 gross − $3,000 chargeback)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['chargeback', 'group-b'],
    boundary: { dimension: 'chargebacks', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099K: [{ id: 'k-1', platformName: 'SaaS Platform', recipient: 'primary', reportingStatus: 'original', box1aGrossPaymentAmountCents: 7_000_000 }],
        receiptsReconciliation: { chargebacksCents: 300_000 },
      }),
    ]),
  },
  {
    id: 'FED-SC-019',
    title: 'Payment processor fees deducted before deposit ($50,000 gross, $1,500 fee netted)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['processor-fee-netted', 'group-b'],
    boundary: { dimension: 'processing fee deduction', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        receiptsReconciliation: {
          paymentPlatformDirectSalesCents: 5_000_000,
          paymentPlatformFeesDeductedAtSourceCents: 150_000,
        },
      }),
    ]),
  },
  {
    id: 'FED-SC-020',
    title: 'Gross payment and processor fee separately reported ($60,000 1099-K, $1,800 fee)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['gross-vs-net-fee', 'group-b'],
    boundary: { dimension: 'separate fee reporting', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099K: [{ id: 'k-1', platformName: 'Shopify', recipient: 'primary', reportingStatus: 'original', box1aGrossPaymentAmountCents: 6_000_000, paymentProcessorFeesIncludedCents: 180_000 }],
      }),
    ]),
  },

  // Group C: Multiple Businesses (FED-SC-021 through FED-SC-030)
  {
    id: 'FED-SC-021',
    title: 'Taxpayer operates one Schedule C business ($80,000 profit)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['single-biz', 'group-c'],
    boundary: { dimension: 'business count', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client 1', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 10_000_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 2_000_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-022',
    title: 'Taxpayer operates two unrelated Schedule C businesses ($50k and $40k profit)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['two-businesses', 'group-c'],
    boundary: { dimension: 'business count', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-consulting', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Consulting Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        expenses: [{ id: 'exp-1', category: 'software_subscription', grossAmountCents: 1_000_000, businessUsePercent: 100 }],
      }),
      singleBiz('biz-design', {
        forms1099Nec: [{ id: 'nec-2', payerName: 'Design Agency', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_500_000 }],
        expenses: [{ id: 'exp-2', category: 'office_supplies', grossAmountCents: 500_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-023',
    title: 'Taxpayer operates three Schedule C businesses ($30k, $25k, $20k profit)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['three-businesses', 'group-c'],
    boundary: { dimension: 'business count', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'P1', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 3_000_000 }] }),
      singleBiz('biz-2', { forms1099Nec: [{ id: 'nec-2', payerName: 'P2', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 2_500_000 }] }),
      singleBiz('biz-3', { forms1099Nec: [{ id: 'nec-3', payerName: 'P3', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 2_000_000 }] }),
    ]),
  },
  {
    id: 'FED-SC-024',
    title: 'One profitable Schedule C ($80,000) + one loss Schedule C ($20,000 loss)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['profit-and-loss-biz', 'netting', 'group-c'],
    boundary: { dimension: 'loss netting', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-profit', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client A', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 9_000_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 1_000_000, businessUsePercent: 100 }],
      }),
      singleBiz('biz-loss', {
        forms1099Nec: [{ id: 'nec-2', payerName: 'Client B', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 1_000_000 }],
        expenses: [{ id: 'exp-2', category: 'advertising', grossAmountCents: 3_000_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-025',
    title: 'Two profitable Schedule C businesses ($60,000 + $40,000)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['two-profitable-biz', 'group-c'],
    boundary: { dimension: 'combined profit', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'P1', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }] }),
      singleBiz('biz-2', { forms1099Nec: [{ id: 'nec-2', payerName: 'P2', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_000_000 }] }),
    ]),
  },
  {
    id: 'FED-SC-026',
    title: 'Two loss Schedule C businesses ($10,000 loss + $15,000 loss)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['two-loss-biz', 'zero-se', 'group-c'],
    boundary: { dimension: 'net loss', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'P1', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 500_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 1_500_000, businessUsePercent: 100 }],
      }),
      singleBiz('biz-2', {
        forms1099Nec: [{ id: 'nec-2', payerName: 'P2', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 500_000 }],
        expenses: [{ id: 'exp-2', category: 'office_supplies', grossAmountCents: 2_000_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-027',
    title: 'W-2 ($70,000) + profitable Schedule C ($30,000)',
    layer: 'cross_engine',
    scenarioClass: 'normal',
    tags: ['w2-plus-profit-sc', 'group-c'],
    boundary: { dimension: 'combined income', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Side Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 3_000_000 }] })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'Fulltime Co', recipient: 'primary',
          box1FederalTaxableWagesCents: 7_000_000, box2FederalIncomeTaxWithheldCents: 800_000,
          box3SocialSecurityWagesCents: 7_000_000, box4SocialSecurityTaxWithheldCents: 434_000,
          box5MedicareWagesCents: 7_000_000, box6MedicareTaxWithheldCents: 101_500, box7SocialSecurityTipsCents: 0
        }],
      },
    ),
  },
  {
    id: 'FED-SC-028',
    title: 'W-2 ($80,000) + loss Schedule C ($15,000 loss)',
    layer: 'cross_engine',
    scenarioClass: 'normal',
    tags: ['w2-plus-loss-sc', 'loss-offset', 'group-c'],
    boundary: { dimension: 'loss offset', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 1_000_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 2_500_000, businessUsePercent: 100 }],
      })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'Primary Job', recipient: 'primary',
          box1FederalTaxableWagesCents: 8_000_000, box2FederalIncomeTaxWithheldCents: 900_000,
          box3SocialSecurityWagesCents: 8_000_000, box4SocialSecurityTaxWithheldCents: 496_000,
          box5MedicareWagesCents: 8_000_000, box6MedicareTaxWithheldCents: 116_000, box7SocialSecurityTipsCents: 0
        }],
      },
    ),
  },
  {
    id: 'FED-SC-029',
    title: 'Schedule C ($50,000 profit) + rental activity ($12,000 rental income)',
    layer: 'cross_engine',
    scenarioClass: 'normal',
    tags: ['sc-plus-rental', 'group-c'],
    boundary: { dimension: 'rental interaction', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }] })],
      { rentalIncomeCents: 1_200_000 },
    ),
  },
  {
    id: 'FED-SC-030',
    title: 'Schedule C ($60,000 profit) + investment activity ($10,000 capital gain)',
    layer: 'cross_engine',
    scenarioClass: 'normal',
    tags: ['sc-plus-investment', 'group-c'],
    boundary: { dimension: 'investment interaction', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }] })],
      { longTermCapitalGainCents: 1_000_000 },
    ),
  },

  // Group D: Ordinary Business Expenses (FED-SC-031 through FED-SC-040)
  {
    id: 'FED-SC-031',
    title: 'Schedule C with Advertising expense ($5,000 on $50,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['advertising-expense', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 500_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-032',
    title: 'Schedule C with Software subscription ($3,600 on $60,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['software-subscription', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        expenses: [{ id: 'exp-1', category: 'software_subscription', grossAmountCents: 360_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-033',
    title: 'Schedule C with Professional services ($4,000 on $70,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['professional-services', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 7_000_000 }],
        expenses: [{ id: 'exp-1', category: 'professional_services', grossAmountCents: 400_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-034',
    title: 'Schedule C with Accounting expense ($2,500 on $65,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['accounting-expense', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_500_000 }],
        expenses: [{ id: 'exp-1', category: 'accounting', grossAmountCents: 250_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-035',
    title: 'Schedule C with Legal expense ($3,000 on $80,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['legal-expense', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 8_000_000 }],
        expenses: [{ id: 'exp-1', category: 'legal', grossAmountCents: 300_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-036',
    title: 'Schedule C with Business insurance ($1,800 on $55,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['business-insurance', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_500_000 }],
        expenses: [{ id: 'exp-1', category: 'business_insurance', grossAmountCents: 180_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-037',
    title: 'Schedule C with Office supplies ($1,200 on $45,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['office-supplies', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_500_000 }],
        expenses: [{ id: 'exp-1', category: 'office_supplies', grossAmountCents: 120_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-038',
    title: 'Schedule C with Business internet expense ($1,440 on $50,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['business-internet', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'business_internet', grossAmountCents: 144_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-039',
    title: 'Schedule C with Business telephone expense ($1,200 on $48,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['business-phone', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_800_000 }],
        expenses: [{ id: 'exp-1', category: 'business_telephone', grossAmountCents: 120_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-040',
    title: 'Schedule C with Bank & payment-processing fees ($2,400 on $75,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['processing-fees', 'group-d'],
    boundary: { dimension: 'expense category', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 7_500_000 }],
        expenses: [{ id: 'exp-1', category: 'bank_and_processing_fees', grossAmountCents: 240_000, businessUsePercent: 100 }],
      }),
    ]),
  },

  // Group E: Mixed Personal/Business Expenses (FED-SC-041 through FED-SC-050)
  {
    id: 'FED-SC-041',
    title: '100% business expense ($3,000 paid, 100% deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['100-percent-business', 'group-e'],
    boundary: { dimension: 'business percentage', relation: 'exact' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'software_subscription', grossAmountCents: 300_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-042',
    title: '50% business / 50% personal expense ($2,400 paid, $1,200 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['50-percent-mixed', 'group-e'],
    boundary: { dimension: 'business percentage', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'business_telephone', grossAmountCents: 240_000, businessUsePercent: 50 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-043',
    title: '75% business / 25% personal expense ($2,000 paid, $1,500 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['75-percent-mixed', 'group-e'],
    boundary: { dimension: 'business percentage', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'business_internet', grossAmountCents: 200_000, businessUsePercent: 75 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-044',
    title: '25% business / 75% personal expense ($2,000 paid, $500 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['25-percent-mixed', 'group-e'],
    boundary: { dimension: 'business percentage', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'business_telephone', grossAmountCents: 200_000, businessUsePercent: 25 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-045',
    title: 'Personal expense incorrectly entered as business expense ($1,800 personal clothing -> $0 allowed)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['personal-disallowance', 'group-e'],
    boundary: { dimension: 'personal expense', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'other_expenses', description: 'Personal clothing', grossAmountCents: 180_000, businessUsePercent: 0, isPersonalExpense: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-046',
    title: 'Business expense paid from personal bank account ($1,500 software -> deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['paid-from-personal-account', 'deductible', 'group-e'],
    boundary: { dimension: 'payment source', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'software_subscription', grossAmountCents: 150_000, businessUsePercent: 100, paymentSource: 'personal_bank_account' }],
      }),
    ]),
  },
  {
    id: 'FED-SC-047',
    title: 'Personal expense paid from business bank account ($2,000 groceries -> $0 allowed)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['personal-paid-from-business', 'nondeductible', 'group-e'],
    boundary: { dimension: 'personal expense', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'other_expenses', description: 'Family groceries', grossAmountCents: 200_000, businessUsePercent: 0, isPersonalExpense: true, paymentSource: 'business_bank_account' }],
      }),
    ]),
  },
  {
    id: 'FED-SC-048',
    title: 'Mixed-use phone (60% business use on $1,800 phone bill -> $1,080 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['mixed-phone', 'group-e'],
    boundary: { dimension: 'phone allocation', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'business_telephone', grossAmountCents: 180_000, businessUsePercent: 60 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-049',
    title: 'Mixed-use internet (80% business use on $1,200 internet -> $960 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['mixed-internet', 'group-e'],
    boundary: { dimension: 'internet allocation', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'business_internet', grossAmountCents: 120_000, businessUsePercent: 80 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-050',
    title: 'Mixed-use computer expense (70% business use on $2,000 safe-harbor laptop -> $1,400 deductible)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['mixed-computer', 'group-e'],
    boundary: { dimension: 'asset allocation', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Laptop', assetType: 'computer', costBasisCents: 200_000, placedInServiceDate: '2025-02-01', businessUsePercent: 70, isDeMinimisSafeHarbor: true }],
      }),
    ]),
  },

  // Group F: Vehicle Expenses (FED-SC-051 through FED-SC-060)
  {
    id: 'FED-SC-051',
    title: 'Business mileage only (10,000 miles @ 70¢/mile = $7,000 deduction in 2025)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['mileage-only', 'group-f'],
    boundary: { dimension: 'business mileage', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Work Van', method: 'standard_mileage', businessMiles: 10_000, documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-052',
    title: 'Business mileage + personal mileage (8,000 biz miles + 12,000 personal miles = $5,600 deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['biz-plus-personal-mileage', 'group-f'],
    boundary: { dimension: 'mixed mileage', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Sedan', method: 'standard_mileage', businessMiles: 8_000, personalMiles: 12_000, documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-053',
    title: 'Business vehicle expenses using actual-expense method ($8,000 actual @ 75% biz use = $6,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['actual-vehicle-expenses', 'group-f'],
    boundary: { dimension: 'actual expense method', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'SUV', method: 'actual_expenses', businessMiles: 15_000, personalMiles: 5_000, actualFuelRepairsInsuranceCents: 800_000, documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-054',
    title: 'Vehicle depreciation under actual-expense method ($4,000 depreciation + $6,000 gas @ 80% = $8,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['vehicle-depreciation', 'group-f'],
    boundary: { dimension: 'vehicle depreciation', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 7_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Truck', method: 'actual_expenses', businessMiles: 16_000, personalMiles: 4_000, actualFuelRepairsInsuranceCents: 600_000, actualDepreciationCents: 400_000, documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-055',
    title: 'Vehicle used for multiple businesses (6,000 miles Biz 1 + 4,000 miles Biz 2)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['multi-biz-vehicle', 'group-f'],
    boundary: { dimension: 'multi-biz mileage', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client 1', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Shared Car', method: 'standard_mileage', businessMiles: 6_000, documentationVerified: true }],
      }),
      singleBiz('biz-2', {
        forms1099Nec: [{ id: 'nec-2', payerName: 'Client 2', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 4_000_000 }],
        vehicles: [{ id: 'veh-2', vehicleDescription: 'Shared Car', method: 'standard_mileage', businessMiles: 4_000, documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-056',
    title: 'Vehicle used for business + commuting (5,000 biz miles + 5,000 commuting miles -> only 5,000 allowed = $3,500)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['commuting-disallowance', 'group-f'],
    boundary: { dimension: 'commuting miles', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Car', method: 'standard_mileage', businessMiles: 5_000, commutingMiles: 5_000, documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-057',
    title: 'Mileage record below documentation requirement (undocumented mileage -> $0 deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['undocumented-mileage-disallowed', 'group-f'],
    boundary: { dimension: 'substantiation', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Car', method: 'standard_mileage', businessMiles: 8_000, documentationVerified: false }],
      }),
    ]),
  },
  {
    id: 'FED-SC-058',
    title: 'Mileage record with valid business-purpose documentation (12,000 miles = $8,400 deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['documented-mileage', 'group-f'],
    boundary: { dimension: 'substantiation', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Car', method: 'standard_mileage', businessMiles: 12_000, documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-059',
    title: 'Vehicle purchased during tax year ($30,000 actual basis, 10,000 biz miles @ standard rate = $7,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['vehicle-purchased', 'group-f'],
    boundary: { dimension: 'vehicle acquisition', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'New Van', method: 'standard_mileage', businessMiles: 10_000, placedInServiceDate: '2025-04-15', documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-060',
    title: 'Vehicle sold after business use ($5,000 mileage deduction claimed prior to sale)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['vehicle-sold', 'group-f'],
    boundary: { dimension: 'vehicle disposition', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Sold Car', method: 'standard_mileage', businessMiles: 7_143, dispositionDate: '2025-10-01', saleProceedsCents: 1_200_000, documentationVerified: true }],
      }),
    ]),
  },

  // Group G: Home Office (FED-SC-061 through FED-SC-068)
  {
    id: 'FED-SC-061',
    title: 'Qualifying home office (simplified method, 200 sq ft @ $5 = $1,000 deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['qualifying-home-office', 'simplified', 'group-g'],
    boundary: { dimension: 'home office', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        homeOffice: { id: 'ho-1', method: 'simplified', officeSquareFeet: 200, isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true },
      }),
    ]),
  },
  {
    id: 'FED-SC-062',
    title: 'Home office used exclusively for business (simplified 300 sq ft max = $1,500 deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['exclusive-home-office', 'simplified-cap', 'group-g'],
    boundary: { dimension: 'simplified cap', relation: 'maximum' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        homeOffice: { id: 'ho-1', method: 'simplified', officeSquareFeet: 300, isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true },
      }),
    ]),
  },
  {
    id: 'FED-SC-063',
    title: 'Home office used for both personal and business purposes (non-exclusive -> $0 deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['non-exclusive-home-office', 'disallowed', 'group-g'],
    boundary: { dimension: 'exclusivity test', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        homeOffice: { id: 'ho-1', method: 'simplified', officeSquareFeet: 250, isExclusiveUse: false, isRegularUse: true, isPrincipalPlaceOfBusiness: true },
      }),
    ]),
  },
  {
    id: 'FED-SC-064',
    title: 'Simplified home-office method (350 sq ft entered -> capped at 300 sq ft = $1,500 max)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['simplified-over-cap', 'group-g'],
    boundary: { dimension: 'square footage cap', relation: 'above' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        homeOffice: { id: 'ho-1', method: 'simplified', officeSquareFeet: 350, isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true },
      }),
    ]),
  },
  {
    id: 'FED-SC-065',
    title: 'Actual home-office expense method (200 sq ft / 1,000 sq ft = 20% on $15,000 rent/utilities = $3,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['actual-home-office', 'group-g'],
    boundary: { dimension: 'actual home office', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        homeOffice: {
          id: 'ho-1', method: 'actual_expenses', officeSquareFeet: 200, totalHomeSquareFeet: 1000,
          isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true,
          indirectRentOrMortgageCents: 1_200_000, indirectUtilitiesInsuranceRepairsCents: 300_000,
        },
      }),
    ]),
  },
  {
    id: 'FED-SC-066',
    title: 'Home-office deduction limited by business income ($4,000 potential deduction limited to $2,000 profit)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['home-office-income-limit', 'group-g'],
    boundary: { dimension: 'sec 280a limit', relation: 'exact' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 4_800_000, businessUsePercent: 100 }],
        homeOffice: {
          id: 'ho-1', method: 'actual_expenses', officeSquareFeet: 250, totalHomeSquareFeet: 1000,
          isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true,
          indirectRentOrMortgageCents: 1_600_000, // 25% of $16,000 = $4,000 potential, capped at $2,000
        },
      }),
    ]),
  },
  {
    id: 'FED-SC-067',
    title: 'Home-office deduction creates carryforward ($2,000 excess actual expense carries over)',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['home-office-carryforward', 'group-g'],
    boundary: { dimension: 'carryforward creation', relation: 'above' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 4_800_000, businessUsePercent: 100 }],
        homeOffice: {
          id: 'ho-1', method: 'actual_expenses', officeSquareFeet: 250, totalHomeSquareFeet: 1000,
          isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true,
          indirectRentOrMortgageCents: 1_600_000,
        },
      }),
    ]),
  },
  {
    id: 'FED-SC-068',
    title: 'Prior-year home-office carryforward used ($1,500 carryforward + $2,000 current = $3,500 allowed)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['prior-carryforward-used', 'group-g'],
    boundary: { dimension: 'carryforward utilization', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 8_000_000 }],
        homeOffice: {
          id: 'ho-1', method: 'actual_expenses', officeSquareFeet: 200, totalHomeSquareFeet: 1000,
          isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true,
          indirectRentOrMortgageCents: 1_000_000, // $2,000 current
          priorYearCarryforwardCents: 150_000, // $1,500 carryforward
        },
      }),
    ]),
  },

  // Group H: Depreciation & Capital Assets (FED-SC-069 through FED-SC-078)
  {
    id: 'FED-SC-069',
    title: 'Computer purchased for business ($2,000 de minimis safe harbor -> $2,000 immediate deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['computer-purchase', 'safe-harbor', 'group-h'],
    boundary: { dimension: 'de minimis safe harbor', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'MacBook Pro', assetType: 'computer', costBasisCents: 200_000, placedInServiceDate: '2025-01-15', businessUsePercent: 100, isDeMinimisSafeHarbor: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-070',
    title: 'Camera/equipment purchased for creator business ($4,000 basis, Section 179 expensing = $4,000)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['creator-camera', 'sec179', 'group-h'],
    boundary: { dimension: 'sec 179', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Sponsor', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 7_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Sony FX3 Cinema Camera', assetType: 'camera_equipment', costBasisCents: 400_000, placedInServiceDate: '2025-03-01', businessUsePercent: 100, electSection179: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-071',
    title: 'Business equipment used partially personally ($5,000 camera @ 80% biz use, Sec 179 = $4,000 deduction)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['mixed-use-equipment', 'group-h'],
    boundary: { dimension: 'asset business use', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Camera', assetType: 'camera_equipment', costBasisCents: 500_000, placedInServiceDate: '2025-02-15', businessUsePercent: 80, electSection179: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-072',
    title: 'Asset placed in service during tax year ($10,000 MACRS 5-yr half-year convention = $2,000 Year 1 depreciation)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['mid-year-placed-in-service', 'macrs', 'group-h'],
    boundary: { dimension: 'macrs convention', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 8_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Server System', assetType: 'computer', costBasisCents: 1_000_000, placedInServiceDate: '2025-06-01', businessUsePercent: 100, recoveryPeriodYears: 5 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-073',
    title: 'Asset disposed of before full depreciation ($8,000 basis, $3,000 prior deprec, sold for $6,000 -> $1,000 recapture gain)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['asset-disposition', 'group-h'],
    boundary: { dimension: 'disposition', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Audio Mixer', assetType: 'other', costBasisCents: 800_000, placedInServiceDate: '2023-01-01', businessUsePercent: 100, priorDepreciationCents: 300_000, dispositionDate: '2025-08-01', saleProceedsCents: 600_000 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-074',
    title: 'Depreciation expense with multiple business assets ($3,000 laptop safe harbor + $5,000 camera Sec 179 = $8,000 total)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['multiple-assets', 'group-h'],
    boundary: { dimension: 'asset count', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 9_000_000 }],
        capitalAssets: [
          { id: 'asset-1', description: 'Laptop', assetType: 'computer', costBasisCents: 240_000, placedInServiceDate: '2025-01-10', businessUsePercent: 100, isDeMinimisSafeHarbor: true },
          { id: 'asset-2', description: 'Camera', assetType: 'camera_equipment', costBasisCents: 500_000, placedInServiceDate: '2025-02-10', businessUsePercent: 100, electSection179: true },
        ],
      }),
    ]),
  },
  {
    id: 'FED-SC-075',
    title: 'Section 179 interaction ($20,000 equipment expensed under §179 on $100,000 revenue)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['sec179-interaction', 'group-h'],
    boundary: { dimension: 'sec 179 election', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 10_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Machinery', assetType: 'machinery', costBasisCents: 2_000_000, placedInServiceDate: '2025-01-20', businessUsePercent: 100, electSection179: true }],
      }),
    ]),
  },
  {
    id: 'FED-SC-076',
    title: 'Bonus depreciation claim requires acquisition-date and election facts before a 2025 rate can be determined',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['bonus-depreciation', 'group-h'],
    boundary: { dimension: 'bonus rate', relation: 'exact' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 8_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Broadcasting Studio Rig', assetType: 'other', costBasisCents: 1_000_000, placedInServiceDate: '2025-04-01', businessUsePercent: 100, claimBonusDepreciation: true, recoveryPeriodYears: 5 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-077',
    title: 'Asset basis differs from purchase price (converted personal property $4,000 adjusted basis, MACRS 5-yr = $800)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['basis-adjustment', 'group-h'],
    boundary: { dimension: 'adjusted basis', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Converted PC', assetType: 'computer', costBasisCents: 400_000, placedInServiceDate: '2025-01-01', businessUsePercent: 100, recoveryPeriodYears: 5 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-078',
    title: 'Depreciation recapture after asset disposition ($6,000 original cost, $4,000 §179 claimed, sold for $5,000 -> $4,000 ordinary recapture gain)',
    layer: 'unit',
    scenarioClass: 'normal',
    tags: ['depreciation-recapture', 'sec1245', 'group-h'],
    boundary: { dimension: 'recapture', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Camera Gear', assetType: 'camera_equipment', costBasisCents: 600_000, placedInServiceDate: '2024-01-01', businessUsePercent: 100, priorDepreciationCents: 400_000, dispositionDate: '2025-09-01', saleProceedsCents: 500_000 }],
      }),
    ]),
  },

  // Group I: Schedule C -> Schedule SE (FED-SC-079 through FED-SC-080)
  {
    id: 'FED-SC-079',
    title: 'Positive Schedule C profit ($100,000 profit -> SE earnings $92,350, SE tax $14,130, Deductible SE tax $7,065)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['schedule-se-flow', 'positive-profit', 'group-i'],
    boundary: { dimension: 'se tax', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Enterprise Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 10_000_000 }],
      }),
    ]),
  },
  {
    id: 'FED-SC-080',
    title: 'Schedule C loss ($20,000 loss -> $0 SE tax, loss flows to AGI)',
    layer: 'engine',
    scenarioClass: 'normal',
    tags: ['schedule-se-loss', 'zero-se', 'group-i'],
    boundary: { dimension: 'business loss', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 1_000_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 3_000_000, businessUsePercent: 100 }],
      }),
    ]),
  },
];

// Critical Cross-Engine Scenarios (SC-X-001 through SC-X-008)
const CROSS_ENGINE_SCENARIOS: readonly FederalScheduleCScenarioDraft[] = [
  {
    id: 'SC-X-001',
    title: 'Cross-Engine: 1099-NEC + Schedule C + SE Tax + QBI ($80,000 revenue, $10,000 expenses)',
    layer: 'cross_engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', '1099', 'schedule-c', 'se-tax', 'qbi'],
    boundary: { dimension: 'cross-engine interaction', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client X', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 8_000_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 1_000_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'SC-X-002',
    title: 'Cross-Engine: W-2 ($20,000) + Schedule C ($15,000 profit) + EITC (2 Children)',
    layer: 'cross_engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'w2', 'schedule-c', 'eitc'],
    boundary: { dimension: 'earned income', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 1_500_000 }] })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'PartTime Job', recipient: 'primary',
          box1FederalTaxableWagesCents: 2_000_000, box2FederalIncomeTaxWithheldCents: 100_000,
          box3SocialSecurityWagesCents: 2_000_000, box4SocialSecurityTaxWithheldCents: 124_000,
          box5MedicareWagesCents: 2_000_000, box6MedicareTaxWithheldCents: 29_000, box7SocialSecurityTipsCents: 0
        }],
        creditFacts: { eitcEligibilityVerified: true, qualifyingChildrenForEitc: 2 },
      },
    ),
  },
  {
    id: 'SC-X-003',
    title: 'Cross-Engine: Schedule C + Home Office ($1,500) + Vehicle ($7,000) + Depreciation ($4,000) on $90,000 revenue',
    layer: 'cross_engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'home-office', 'vehicle', 'depreciation'],
    boundary: { dimension: 'multi-deduction combination', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 9_000_000 }],
        homeOffice: { id: 'ho-1', method: 'simplified', officeSquareFeet: 300, isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true },
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Work Van', method: 'standard_mileage', businessMiles: 10_000, documentationVerified: true }],
        capitalAssets: [{ id: 'asset-1', description: 'Studio Rig', assetType: 'camera_equipment', costBasisCents: 400_000, placedInServiceDate: '2025-01-15', businessUsePercent: 100, electSection179: true }],
      }),
    ]),
  },
  {
    id: 'SC-X-004',
    title: 'Cross-Engine: Schedule C ($100,000 profit) + SEP IRA ($15,000 contribution) + QBI coordination',
    layer: 'cross_engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'sep-ira', 'qbi'],
    boundary: { dimension: 'retirement coordination', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 10_000_000 }] })],
      { sepIraContributionCents: 1_500_000 },
    ),
  },
  {
    id: 'SC-X-005',
    title: 'Cross-Engine: Schedule C ($220,000 high profit) + Capital Gains ($50,000) + NIIT interaction',
    layer: 'cross_engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'niit', 'high-income'],
    boundary: { dimension: 'niit threshold', relation: 'above' },
    input: baseInput(
      [singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Corporate Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 22_000_000 }] })],
      { longTermCapitalGainCents: 5_000_000, netInvestmentIncomeCents: 5_000_000 },
    ),
  },
  {
    id: 'SC-X-006',
    title: 'Cross-Engine: Schedule C Loss ($25,000 loss) + W-2 ($95,000) + QBI + CTC (1 Child)',
    layer: 'cross_engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'loss-plus-w2', 'credits'],
    boundary: { dimension: 'loss and credits', relation: 'normal' },
    input: baseInput(
      [singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 500_000 }],
        expenses: [{ id: 'exp-1', category: 'advertising', grossAmountCents: 3_000_000, businessUsePercent: 100 }],
      })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'Corporate Job', recipient: 'primary',
          box1FederalTaxableWagesCents: 9_500_000, box2FederalIncomeTaxWithheldCents: 1_200_000,
          box3SocialSecurityWagesCents: 9_500_000, box4SocialSecurityTaxWithheldCents: 589_000,
          box5MedicareWagesCents: 9_500_000, box6MedicareTaxWithheldCents: 137_750, box7SocialSecurityTipsCents: 0
        }],
        creditFacts: { ctcEligibilityVerified: true, qualifyingChildrenForCtc: 1 },
      },
    ),
  },
  {
    id: 'SC-X-007',
    title: 'Cross-Engine: Multiple Schedule C Businesses ($70k profit + $20k loss) + QBI Aggregation + SE Tax Netting',
    layer: 'cross_engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'multi-biz-netting', 'qbi'],
    boundary: { dimension: 'multi-biz aggregation', relation: 'normal' },
    input: baseInput([
      singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Client 1', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 7_000_000 }] }),
      singleBiz('biz-2', {
        forms1099Nec: [{ id: 'nec-2', payerName: 'Client 2', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 1_000_000 }],
        expenses: [{ id: 'exp-2', category: 'advertising', grossAmountCents: 3_000_000, businessUsePercent: 100 }],
      }),
    ]),
  },
  {
    id: 'SC-X-008',
    title: 'Cross-Engine: High Earner W-2 ($150,000) + Schedule C ($80,000 profit) + Additional Medicare Tax (Form 8959)',
    layer: 'cross_engine',
    scenarioClass: 'interaction',
    tags: ['cross-engine', 'additional-medicare', 'wage-base-cap'],
    boundary: { dimension: 'additional medicare threshold', relation: 'above' },
    input: baseInput(
      [singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 8_000_000 }] })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'High Pay Corp', recipient: 'primary',
          box1FederalTaxableWagesCents: 15_000_000, box2FederalIncomeTaxWithheldCents: 2_500_000,
          box3SocialSecurityWagesCents: 15_000_000, box4SocialSecurityTaxWithheldCents: 930_000,
          box5MedicareWagesCents: 15_000_000, box6MedicareTaxWithheldCents: 217_500, box7SocialSecurityTipsCents: 0
        }],
      },
    ),
  },
];

// Negative Tests (Strict Disallowances)
const NEGATIVE_SCENARIOS: readonly FederalScheduleCScenarioDraft[] = [
  {
    id: 'SC-NEG-001',
    title: 'Personal Vacation entered as business travel ($4,000 -> $0 deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'personal-vacation', 'nondeductible'],
    boundary: { dimension: 'personal disallowance', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 6_000_000 }],
        expenses: [{ id: 'exp-1', category: 'travel', description: 'Family vacation to Disney', grossAmountCents: 400_000, businessUsePercent: 0, isPersonalExpense: true }],
      }),
    ]),
  },
  {
    id: 'SC-NEG-002',
    title: 'Everyday personal clothing ($1,500 designer suit -> $0 deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'personal-clothing', 'nondeductible'],
    boundary: { dimension: 'personal disallowance', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'other_expenses', description: 'Business suits', grossAmountCents: 150_000, businessUsePercent: 0, isPersonalExpense: true }],
      }),
    ]),
  },
  {
    id: 'SC-NEG-003',
    title: 'Commuting mileage strictly disallowed (6,000 commuting miles -> $0 deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'commuting', 'nondeductible'],
    boundary: { dimension: 'commuting disallowance', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        vehicles: [{ id: 'veh-1', vehicleDescription: 'Sedan', method: 'standard_mileage', businessMiles: 0, commutingMiles: 6_000, documentationVerified: true }],
      }),
    ]),
  },
  {
    id: 'SC-NEG-004',
    title: 'Non-exclusive home office (dining table workspace -> $0 deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'non-exclusive-home-office', 'nondeductible'],
    boundary: { dimension: 'exclusivity disallowance', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        homeOffice: { id: 'ho-1', method: 'simplified', officeSquareFeet: 200, isExclusiveUse: false, isRegularUse: true, isPrincipalPlaceOfBusiness: true },
      }),
    ]),
  },
  {
    id: 'SC-NEG-005',
    title: 'Personal entertainment / streaming subscriptions ($500 Netflix/gym -> $0 deduction)',
    layer: 'unit',
    scenarioClass: 'invalid_or_ineligible',
    tags: ['negative-test', 'personal-entertainment', 'nondeductible'],
    boundary: { dimension: 'entertainment disallowance', relation: 'invalid' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        expenses: [{ id: 'exp-1', category: 'other_expenses', description: 'Gym & Streaming', grossAmountCents: 50_000, businessUsePercent: 0, isPersonalExpense: true }],
      }),
    ]),
  },
];

// Boundary Scenarios (SC-BND-*)
const BOUNDARY_SCENARIOS: readonly FederalScheduleCScenarioDraft[] = [
  {
    id: 'SC-BND-SE-BELOW',
    title: 'SE earnings just below $400 threshold ($430 net profit * 92.35% = $397.10 -> $0 SE tax)',
    layer: 'unit',
    scenarioClass: 'just_below',
    tags: ['boundary', 'se-threshold', 'below-400'],
    boundary: { dimension: 'se earnings threshold', relation: 'below', referenceValue: '$400.00' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 43_000 }],
      }),
    ]),
  },
  {
    id: 'SC-BND-SE-ABOVE',
    title: 'SE earnings at or above $400 threshold ($435 net profit * 92.35% = $401.72 -> SE tax applies)',
    layer: 'unit',
    scenarioClass: 'just_above',
    tags: ['boundary', 'se-threshold', 'above-400'],
    boundary: { dimension: 'se earnings threshold', relation: 'above', referenceValue: '$400.00' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 43_500 }],
      }),
    ]),
  },
  {
    id: 'SC-BND-HO-EXACT-300',
    title: 'Home office simplified exactly 300 sq ft ($1,500 max limit)',
    layer: 'unit',
    scenarioClass: 'maximum',
    tags: ['boundary', 'simplified-cap', 'exact-300'],
    boundary: { dimension: 'simplified square feet', relation: 'maximum', referenceValue: '300 sq ft' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        homeOffice: { id: 'ho-1', method: 'simplified', officeSquareFeet: 300, isExclusiveUse: true, isRegularUse: true, isPrincipalPlaceOfBusiness: true },
      }),
    ]),
  },
  {
    id: 'SC-BND-SAFE-HARBOR-2500',
    title: 'De minimis safe harbor exact $2,500 boundary',
    layer: 'unit',
    scenarioClass: 'boundary',
    tags: ['boundary', 'de-minimis-safe-harbor', 'exact-2500'],
    boundary: { dimension: 'safe harbor invoice limit', relation: 'exact', referenceValue: '$2,500.00' },
    input: baseInput([
      singleBiz('biz-1', {
        forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }],
        capitalAssets: [{ id: 'asset-1', description: 'Equipment Item', assetType: 'other', costBasisCents: 250_000, placedInServiceDate: '2025-01-01', businessUsePercent: 100, isDeMinimisSafeHarbor: true }],
      }),
    ]),
  },
  {
    id: 'SC-BND-SS-WAGE-BASE-EXACT',
    title: 'Combined W-2 ($176,100) + Schedule C ($50,000) hits exact SS wage base (OASDI on SE = $0, Medicare applies)',
    layer: 'cross_engine',
    scenarioClass: 'boundary',
    tags: ['boundary', 'ss-wage-base-cap'],
    boundary: { dimension: 'ss wage base', relation: 'exact', referenceValue: '$176,100' },
    input: baseInput(
      [singleBiz('biz-1', { forms1099Nec: [{ id: 'nec-1', payerName: 'Client', recipient: 'primary', reportingStatus: 'original', box1NonemployeeCompensationCents: 5_000_000 }] })],
      {
        w2Records: [{
          id: 'w2-1', employerId: 'Tech Corp', recipient: 'primary',
          box1FederalTaxableWagesCents: 17_610_000, box2FederalIncomeTaxWithheldCents: 3_000_000,
          box3SocialSecurityWagesCents: 17_610_000, box4SocialSecurityTaxWithheldCents: 1_091_820,
          box5MedicareWagesCents: 17_610_000, box6MedicareTaxWithheldCents: 255_345, box7SocialSecurityTipsCents: 0
        }],
      },
    ),
  },
];

export const FEDERAL_SCHEDULE_C_PHASE3_BASE_SCENARIO_COUNT = BASE_SCENARIOS.length;
export const FEDERAL_SCHEDULE_C_PHASE3_CROSS_ENGINE_SCENARIO_COUNT = CROSS_ENGINE_SCENARIOS.length;
export const FEDERAL_SCHEDULE_C_PHASE3_NEGATIVE_SCENARIO_COUNT = NEGATIVE_SCENARIOS.length;
export const FEDERAL_SCHEDULE_C_PHASE3_BOUNDARY_SCENARIO_COUNT = BOUNDARY_SCENARIOS.length;

export const FEDERAL_SCHEDULE_C_PHASE3_SCENARIO_DRAFTS: readonly FederalScheduleCScenarioDraft[] = deepFreeze([
  ...BASE_SCENARIOS,
  ...CROSS_ENGINE_SCENARIOS,
  ...NEGATIVE_SCENARIOS,
  ...BOUNDARY_SCENARIOS,
]);
