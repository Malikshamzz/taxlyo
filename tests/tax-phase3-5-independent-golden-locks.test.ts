import { describe, expect, it } from 'vitest';
import {
  calculateFederalScheduleCAccuracy,
  FEDERAL_SCHEDULE_C_2025_AUTHORITIES,
} from '@/engines/tax/accuracy/federal-schedule-c-accuracy';
import { calculateFederalScheduleCCogsWorksheet2025 } from '@/engines/tax/accuracy/federal-schedule-c-cogs-worksheet-2025';
import {
  calculateFederalAdjustmentsAccuracy,
  FEDERAL_ADJUSTMENTS_2025_AUTHORITIES,
} from '@/engines/tax/accuracy/federal-adjustments-accuracy';
import {
  calculateFederalItemizedAccuracy,
  FEDERAL_ITEMIZED_AUTHORITIES,
} from '@/engines/tax/accuracy/federal-itemized-accuracy';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';
import {
  PHASE3_2025_INDEPENDENT_GOLDEN,
  PHASE3_2025_CORRECTED_1099_GOLDEN,
  PHASE3_2025_RETURNS_ALLOWANCES_GOLDEN,
  PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN,
  PHASE3_2025_COGS_GOLDEN,
  PHASE3_2025_1099_MISC_LINE6_GOLDEN,
  PHASE3_2025_COGS_EXCEEDS_NET_SALES_GOLDEN,
  PHASE3_2025_SCHEDULE_SE_WAGE_BASE_GOLDEN,
  PHASE3_2025_SCHEDULE_SE_BOX7_TIPS_GOLDEN,
  PHASE3_2025_SCHEDULE_SE_FORM4137_FORM8919_RRTA_GOLDEN,
  PHASE3_2025_SCHEDULE_SE_NONFARM_OPTIONAL_METHOD_GOLDEN,
  PHASE3_2025_SCHEDULE_SE_CHURCH_EMPLOYEE_GOLDEN,
  PHASE3_2025_SCHEDULE_SE_FARM_OPTIONAL_METHOD_GOLDEN,
  PHASE3_2025_SCHEDULE_SE_COMBINED_OPTIONAL_METHOD_GOLDEN,
  PHASE3_2025_SPOUSE_SE_WAGE_BASE_GOLDEN,
  PHASE4_2025_INDEPENDENT_GOLDEN,
  PHASE4_2025_HSA_GOLDEN,
  PHASE5_2025_INDEPENDENT_GOLDEN,
  PHASE5_2025_MEDICAL_FLOOR_GOLDEN,
} from './fixtures/phase3-5-independent-golden-locks';
import { calculateFederalForm4952_2025 } from '@/engines/tax/accuracy/federal-form-4952';
import {
  PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN,
  PHASE5_2025_FORM4952_INPUT,
} from './fixtures/phase2-form4952-independent-golden-locks';
import { createDeterministicFingerprint } from '@/engines/tax/accuracy/integrity';

function verifySources(
  sources: readonly { readonly id: string; readonly sha256: string; readonly locator: string }[],
  authorities: readonly { readonly id: string; readonly sourceEvidenceStatus?: string; readonly contentSha256?: string; readonly immutableSnapshotRef?: string }[],
): void {
  for (const source of sources) {
    expect(source.locator.length).toBeGreaterThan(0);
    const authority = authorities.find(({ id }) => id === source.id);
    expect(authority, source.id).toBeDefined();
    expect(authority!.contentSha256, source.id).toBe(source.sha256);
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: source.id,
      sourceEvidenceStatus: authority!.sourceEvidenceStatus,
      contentSha256: authority!.contentSha256,
      immutableSnapshotRef: authority!.immutableSnapshotRef,
    });
  }
}

describe('Phases 3–5 first independent worksheet locks', () => {
  it('freezes the scenario facts and static expected values', () => {
    expect(Object.isFrozen(PHASE3_2025_INDEPENDENT_GOLDEN)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_INDEPENDENT_GOLDEN.input.businesses[0])).toBe(true);
    expect(Object.isFrozen(PHASE4_2025_INDEPENDENT_GOLDEN.input.educatorExpenses)).toBe(true);
    expect(Object.isFrozen(PHASE5_2025_INDEPENDENT_GOLDEN.input.saltFacts)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_CORRECTED_1099_GOLDEN.input.businesses[0]?.forms1099Nec)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_RETURNS_ALLOWANCES_GOLDEN.input.businesses[0]?.receiptsReconciliation)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_COGS_GOLDEN.input.businesses[0]?.receiptsReconciliation)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN.input)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_1099_MISC_LINE6_GOLDEN.input.businesses[0]?.forms1099Misc)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_COGS_EXCEEDS_NET_SALES_GOLDEN.input.businesses[0]?.receiptsReconciliation)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SCHEDULE_SE_WAGE_BASE_GOLDEN.input.w2Records)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SPOUSE_SE_WAGE_BASE_GOLDEN.input.w2Records)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SPOUSE_SE_WAGE_BASE_GOLDEN.input.businesses[0])).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SCHEDULE_SE_BOX7_TIPS_GOLDEN.input.w2Records)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SCHEDULE_SE_FORM4137_FORM8919_RRTA_GOLDEN.input.scheduleSeWageCoordinationByRecipient)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SCHEDULE_SE_NONFARM_OPTIONAL_METHOD_GOLDEN.input.scheduleSeOptionalMethodElections)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SCHEDULE_SE_CHURCH_EMPLOYEE_GOLDEN.input.scheduleSeWageCoordinationByRecipient)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SCHEDULE_SE_FARM_OPTIONAL_METHOD_GOLDEN.input.scheduleSeOptionalMethodElections)).toBe(true);
    expect(Object.isFrozen(PHASE3_2025_SCHEDULE_SE_COMBINED_OPTIONAL_METHOD_GOLDEN.input.scheduleSeOptionalMethodElections)).toBe(true);
    expect(Object.isFrozen(PHASE4_2025_HSA_GOLDEN.input.hsaContributions)).toBe(true);
    expect(Object.isFrozen(PHASE5_2025_MEDICAL_FLOOR_GOLDEN.input.medicalExpenses)).toBe(true);
  });

  it('locks 2025 Schedule C gross receipts and net profit from a Form 1099-NEC', () => {
    verifySources(PHASE3_2025_INDEPENDENT_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_INDEPENDENT_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_INDEPENDENT_GOLDEN.expected);
    expect(result.status).not.toBe('supported');
  });

  it('locks a corrected 1099-NEC chain so the superseded amount is excluded from Schedule C once', () => {
    verifySources(PHASE3_2025_CORRECTED_1099_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_CORRECTED_1099_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_CORRECTED_1099_GOLDEN.expected);
    expect(result.status).not.toBe('supported');
  });

  it('locks Schedule C returns and allowances through gross income and net profit', () => {
    verifySources(PHASE3_2025_RETURNS_ALLOWANCES_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_RETURNS_ALLOWANCES_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_RETURNS_ALLOWANCES_GOLDEN.expected);
    expect(result.status).not.toBe('supported');
  });

  it('locks Schedule C Part III cost of goods sold through lines 4, 5, 7, and 31', () => {
    verifySources(PHASE3_2025_COGS_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_COGS_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_COGS_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'totalCostOfGoodsSold',
      label: 'Schedule C Line 4 Cost of Goods Sold',
      amountCents: 1_250_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'totalNetSalesReceipts',
      label: 'Schedule C Line 3 Net Receipts',
      amountCents: 4_750_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'totalGrossProfit',
      label: 'Schedule C Line 5 Gross Profit',
      amountCents: 3_500_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'totalNetGrossIncome',
      label: 'Schedule C Line 7 Gross Income',
      amountCents: 3_500_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'netScheduleCIncome',
      label: 'Schedule C Line 31 Net Profit or Loss',
      amountCents: 3_500_000,
    });
    expect(result.status).not.toBe('supported');
  });

  it('independently locks reported-input Schedule C Part III lines 35–42 and keeps the result review-only', () => {
    verifySources(
      PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN.sourceAuthorities,
      FEDERAL_SCHEDULE_C_2025_AUTHORITIES,
    );
    const result = calculateFederalScheduleCCogsWorksheet2025(
      PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN.input,
    );

    expect(result.status).toBe('needs_review');
    expect(result).toMatchObject(PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN.expected);
    expect(result.calculationPermitted).toBe(false);
    expect(result.blockers).toContain(
      'Inventory valuation-method eligibility and the reported inventory, purchases, labor, materials, and other costs are not independently source-reviewed here.',
    );
  });

  it('fails closed on unsupported years/forms, omitted amounts, overflow, and unresolved accounting-method changes', () => {
    const input = PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN.input;
    const otherYear = calculateFederalScheduleCCogsWorksheet2025({ ...input, taxYear: 2024 });
    const socialSecurityForm = calculateFederalScheduleCCogsWorksheet2025({ ...input, returnForm: '1040-SS' });
    const missingCost = { ...input } as Record<string, unknown>;
    delete missingCost.materialsAndSuppliesCents;
    const overflow = calculateFederalScheduleCCogsWorksheet2025({
      ...input,
      beginningInventoryCents: Number.MAX_SAFE_INTEGER,
      priorYearEndingInventoryCents: Number.MAX_SAFE_INTEGER,
      purchasesCents: 1,
    });
    const methodChange = calculateFederalScheduleCCogsWorksheet2025({
      ...input,
      inventoryAccountingMethodChanged: true,
    });

    expect(otherYear.status).toBe('unsupported');
    expect(otherYear.candidateLine42Cents).toBeNull();
    expect(socialSecurityForm.status).toBe('unsupported');
    expect(calculateFederalScheduleCCogsWorksheet2025(missingCost).status).toBe('invalid_input');
    expect(overflow.status).toBe('invalid_input');
    expect(overflow.candidateLine42Cents).toBeNull();
    expect(methodChange.status).toBe('needs_review');
    expect(methodChange.candidateLine42Cents).toBeNull();
    expect(methodChange.blockers).toContain(
      'Inventory accounting-method changes, Form 3115, and any section 481(a) adjustment are outside this worksheet.',
    );
    expect(methodChange.calculationPermitted).toBe(false);
  });

  it('requires Part III explanations and suppresses the candidate for taxpayer labor or impossible ending inventory', () => {
    const input = PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN.input;
    const unresolvedLine33And34 = calculateFederalScheduleCCogsWorksheet2025({
      ...input,
      inventoryValuationMethod: 'other',
      otherInventoryValuationMethodExplanation: null,
      quantitiesCostsOrValuationsChanged: true,
      quantitiesCostsOrValuationsChangeExplanation: null,
      priorYearEndingInventoryCents: null,
      priorYearEndingInventoryNotApplicableReason: 'The business was not operating in 2024.',
    });
    const includesTaxpayerLabor = calculateFederalScheduleCCogsWorksheet2025({
      ...input,
      laborIncludesTaxpayerServices: true,
    });
    const endingInventoryExceedsCosts = calculateFederalScheduleCCogsWorksheet2025({
      ...input,
      endingInventoryCents: 3_000_000,
    });

    expect(unresolvedLine33And34.status).toBe('needs_review');
    expect(unresolvedLine33And34.blockers).toContain(
      'When line 33 uses another valuation method, provide the method and its required attachment for review.',
    );
    expect(unresolvedLine33And34.blockers).toContain(
      'Line 34 reports a change; its required explanation has not been supplied.',
    );
    expect(unresolvedLine33And34.candidateLine42Cents).toBe(1_348_000);
    expect(includesTaxpayerLabor.candidateLine42Cents).toBeNull();
    expect(includesTaxpayerLabor.lineValues?.line42CostOfGoodsSoldCents).toBeNull();
    expect(endingInventoryExceedsCosts.status).toBe('invalid_input');
    expect(endingInventoryExceedsCosts.candidateLine42Cents).toBeNull();
  });

  it('locks verified Form 1099-MISC box 3 trade income on Schedule C line 6', () => {
    verifySources(PHASE3_2025_1099_MISC_LINE6_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_1099_MISC_LINE6_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_1099_MISC_LINE6_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'totalOtherBusinessIncome',
      label: 'Schedule C Line 6 Other Business Income',
      amountCents: 250_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'totalNetGrossIncome',
      label: 'Schedule C Line 7 Gross Income',
      amountCents: 250_000,
    });
    expect(result.status).not.toBe('supported');
  });

  it('preserves a verified COGS-driven gross loss through Schedule C lines 5, 7, and 31', () => {
    verifySources(PHASE3_2025_COGS_EXCEEDS_NET_SALES_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_COGS_EXCEEDS_NET_SALES_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_COGS_EXCEEDS_NET_SALES_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'totalGrossProfit',
      label: 'Schedule C Line 5 Gross Profit',
      amountCents: -50_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'totalNetGrossIncome',
      label: 'Schedule C Line 7 Gross Income',
      amountCents: -50_000,
    });
    expect(result.status).not.toBe('supported');
  });

  it('locks the Schedule SE Social Security wage-base coordination with W-2 wages', () => {
    verifySources(PHASE3_2025_SCHEDULE_SE_WAGE_BASE_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_SCHEDULE_SE_WAGE_BASE_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_SCHEDULE_SE_WAGE_BASE_GOLDEN.expected);
    expect(result.status).not.toBe('supported');
  });

  it('locks separate spouse Schedule SE wage bases on a joint return', () => {
    verifySources(PHASE3_2025_SPOUSE_SE_WAGE_BASE_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_SPOUSE_SE_WAGE_BASE_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_SPOUSE_SE_WAGE_BASE_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-spouse-line8a-box3-and-box7',
      label: 'Spouse Schedule SE Line 8a W-2 Box 3 Wages Plus Box 7 Social Security Tips',
      amountCents: 0,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-spouse-line9',
      label: 'Spouse Schedule SE Line 9 Remaining Social Security Wage Base',
      amountCents: 17_610_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-spouse-line12',
      label: 'Spouse Schedule SE Line 12 Total Self-Employment Tax',
      amountCents: 706_478,
    });
    expect(result.status).not.toBe('supported');
  });

  it('locks Schedule SE line 8a with W-2 box 3 wages plus box 7 tips', () => {
    verifySources(PHASE3_2025_SCHEDULE_SE_BOX7_TIPS_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_SCHEDULE_SE_BOX7_TIPS_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_SCHEDULE_SE_BOX7_TIPS_GOLDEN.expected);
    expect(result.outputs.selfEmploymentByRecipient[0]).toMatchObject({
      recipient: 'primary',
      socialSecurityWagesCents: 16_000_000,
      remainingSocialSecurityWageBaseCents: 1_610_000,
      oasdiTaxCents: 199_640,
      totalSelfEmploymentTaxCents: 333_548,
      deductibleHalfSelfEmploymentTaxCents: 166_774,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-primary-line8a-box3-and-box7',
      label: 'Primary Schedule SE Line 8a W-2 Box 3 Wages Plus Box 7 Social Security Tips',
      amountCents: 16_000_000,
    });
    expect(result.status).not.toBe('supported');
  });

  it('locks Schedule SE lines 8a–9 with completed Form 4137, Form 8919, and RRTA Tier 1 facts', () => {
    verifySources(
      PHASE3_2025_SCHEDULE_SE_FORM4137_FORM8919_RRTA_GOLDEN.sourceAuthorities,
      FEDERAL_SCHEDULE_C_2025_AUTHORITIES,
    );
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_SCHEDULE_SE_FORM4137_FORM8919_RRTA_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_SCHEDULE_SE_FORM4137_FORM8919_RRTA_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-primary-line8a',
      label: 'Primary Schedule SE Line 8a Total W-2 Social Security Wages and RRTA Tier 1 Compensation',
      amountCents: 15_610_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-primary-line8b',
      label: 'Primary Schedule SE Line 8b Form 4137 Line 10 Social Security Tips',
      amountCents: 1_000_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-primary-line8c',
      label: 'Primary Schedule SE Line 8c Form 8919 Line 10 Social Security Wages',
      amountCents: 1_000_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-primary-line8d',
      label: 'Primary Schedule SE Line 8d Total Lines 8a Through 8c',
      amountCents: 17_610_000,
    });
    expect(result.trace?.intermediateValues).toContainEqual({
      key: 'scheduleSe-primary-line9',
      label: 'Primary Schedule SE Line 9 Remaining Social Security Wage Base',
      amountCents: 0,
    });
    expect(result.blockers).toContain(
      'Form 4137 and Form 8919 amounts are consumed only for Schedule SE lines 8b–8c; their separate income, payroll-tax, and Form 8959 worksheet effects are not integrated in the Phase 3 return calculation.',
    );
    expect(result.blockers).toContain(
      'RRTA Tier 1 compensation is consumed only for Schedule SE line 8a; Form 8959 RRTA Additional Medicare Tax and withholding reconciliation are not integrated in the Phase 3 return calculation.',
    );
    expect(result.status).not.toBe('supported');
  });

  it('locks the 2025 nonfarm optional method from Schedule SE lines 2, 4a–4c, and 16–17 through SE tax', () => {
    verifySources(
      PHASE3_2025_SCHEDULE_SE_NONFARM_OPTIONAL_METHOD_GOLDEN.sourceAuthorities,
      FEDERAL_SCHEDULE_C_2025_AUTHORITIES,
    );
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_SCHEDULE_SE_NONFARM_OPTIONAL_METHOD_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_SCHEDULE_SE_NONFARM_OPTIONAL_METHOD_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toEqual(expect.arrayContaining([
      { key: 'scheduleSe-primary-line2', label: 'Primary Schedule SE Line 2 Net Profit or Loss (zero when the nonfarm optional method skips line 2)', amountCents: 0 },
      { key: 'scheduleSe-primary-line4a', label: 'Primary Schedule SE Line 4a Net Earnings', amountCents: 0 },
      { key: 'scheduleSe-primary-line4b', label: 'Primary Schedule SE Line 4b Optional-Method Earnings', amountCents: 666_667 },
      { key: 'scheduleSe-primary-line4c', label: 'Primary Schedule SE Line 4c Combined Earnings (church-employee exception applied)', amountCents: 666_667 },
      { key: 'scheduleSe-primary-line16', label: 'Primary Schedule SE Line 16 Maximum Remaining for the Nonfarm Optional Method', amountCents: 724_000 },
      { key: 'scheduleSe-primary-line17', label: 'Primary Schedule SE Line 17 Nonfarm Optional-Method Earnings', amountCents: 666_667 },
      { key: 'scheduleSe-primary-line12', label: 'Primary Schedule SE Line 12 Total Self-Employment Tax', amountCents: 102_000 },
    ]));
    expect(result.blockers).toContain(
      'The 2025 nonfarm optional method is calculated for Schedule SE lines 2, 4a–4c, and 16–17 only; its EITC, ACTC, child-care, self-employed health-insurance, and other downstream worksheet effects are not integrated.',
    );
    expect(result.warnings).toContain('Schedule SE nonfarm optional method for primary is its fifth permitted use; the reviewed use history must be preserved with the return record.');
    expect(result.status).not.toBe('supported');
  });

  it('locks 2025 church-employee Schedule SE lines 4c–6 and SE tax from reviewed W-2 wages', () => {
    verifySources(PHASE3_2025_SCHEDULE_SE_CHURCH_EMPLOYEE_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_SCHEDULE_SE_CHURCH_EMPLOYEE_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_SCHEDULE_SE_CHURCH_EMPLOYEE_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toEqual(expect.arrayContaining([
      { key: 'scheduleSe-primary-line4c', label: 'Primary Schedule SE Line 4c Combined Earnings (church-employee exception applied)', amountCents: 0 },
      { key: 'scheduleSe-primary-line5a', label: 'Primary Schedule SE Line 5a Church Employee Income from Form W-2', amountCents: 2_000_000 },
      { key: 'scheduleSe-primary-line5b', label: 'Primary Schedule SE Line 5b Church Employee Net Earnings', amountCents: 1_847_000 },
      { key: 'scheduleSe-primary-line6', label: 'Primary Schedule SE Line 6 Total Net Earnings', amountCents: 1_847_000 },
      { key: 'scheduleSe-primary-line12', label: 'Primary Schedule SE Line 12 Total Self-Employment Tax', amountCents: 282_591 },
      { key: 'scheduleSe-primary-line13', label: 'Primary Schedule SE Line 13 Deductible Half', amountCents: 141_296 },
    ]));
    expect(result.blockers).toContain(
      'Church-employee line 5a for primary is a reviewed W-2 amount pass-through; church-exemption classification, source-form linkage, withholding, Form 8959, and downstream worksheet effects remain unreconciled.',
    );
    expect(result.status).not.toBe('supported');
  });

  it('locks 2025 Schedule SE farm optional-method line 15 through lines 4b, 4c, and SE tax', () => {
    verifySources(PHASE3_2025_SCHEDULE_SE_FARM_OPTIONAL_METHOD_GOLDEN.sourceAuthorities, FEDERAL_SCHEDULE_C_2025_AUTHORITIES);
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_SCHEDULE_SE_FARM_OPTIONAL_METHOD_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_SCHEDULE_SE_FARM_OPTIONAL_METHOD_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toEqual(expect.arrayContaining([
      { key: 'scheduleSe-primary-line1a', label: 'Primary Schedule SE Line 1a Skipped for the Farm Optional Method', amountCents: 0 },
      { key: 'scheduleSe-primary-line1b', label: 'Primary Schedule SE Line 1b Skipped for the Farm Optional Method', amountCents: 0 },
      { key: 'scheduleSe-primary-line4b', label: 'Primary Schedule SE Line 4b Optional-Method Earnings', amountCents: 724_000 },
      { key: 'scheduleSe-primary-line15', label: 'Primary Schedule SE Line 15 Farm Optional-Method Earnings', amountCents: 724_000 },
      { key: 'scheduleSe-primary-farm-line9-gross-income', label: 'Primary Schedule F Line 9 Gross Farm Income Used for Schedule SE Line 15', amountCents: 1_086_000 },
      { key: 'scheduleSe-primary-line12', label: 'Primary Schedule SE Line 12 Total Self-Employment Tax', amountCents: 110_772 },
    ]));
    expect(result.blockers).toContain(
      'The 2025 farm optional method for primary is calculated for Schedule SE lines 1a–1b skip, 4b, 4c, and 15–16 only; Schedule F/Form 1040 income, QBI, credit, self-employed health-insurance, and downstream worksheet effects are not integrated.',
    );
    expect(result.status).not.toBe('supported');
  });

  it('uses the alternative farm-profit test and subtracts Schedule SE line 1b CRP payments', () => {
    const input = PHASE3_2025_SCHEDULE_SE_FARM_OPTIONAL_METHOD_GOLDEN.input;
    const election = input.scheduleSeOptionalMethodElections![0]!;
    const result = calculateFederalScheduleCAccuracy({
      ...input,
      scheduleSeOptionalMethodElections: [{
        ...election,
        farmOptionalMethodFacts: {
          ...election.farmOptionalMethodFacts!,
          scheduleFLine9GrossIncomeCents: 1_100_000,
          scheduleFLine34NetProfitCents: 800_000,
          scheduleSeLine1bConservationReservePaymentsCents: 20_001,
        },
      }],
    });

    expect(result.outputs.selfEmploymentByRecipient[0]).toMatchObject({
      scheduleSeOptionalMethodLine15Cents: 724_000,
      scheduleSeLine4cCents: 724_000,
      scheduleSeLine6Cents: 724_000,
    });
    expect(result.outputs.selfEmploymentByRecipient[0]?.farmOptionalMethodFacts).toMatchObject({
      scheduleFLine9GrossIncomeCents: 1_100_000,
      scheduleFLine34NetProfitCents: 800_000,
      scheduleSeLine1bConservationReservePaymentsCents: 20_001,
    });
    expect(result.status).not.toBe('supported');
  });

  it('blocks the farm optional method when both 2025 eligibility tests fail', () => {
    const input = PHASE3_2025_SCHEDULE_SE_FARM_OPTIONAL_METHOD_GOLDEN.input;
    const election = input.scheduleSeOptionalMethodElections![0]!;
    const result = calculateFederalScheduleCAccuracy({
      ...input,
      scheduleSeOptionalMethodElections: [{
        ...election,
        farmOptionalMethodFacts: {
          ...election.farmOptionalMethodFacts!,
          scheduleFLine9GrossIncomeCents: 1_086_001,
          scheduleFLine34NetProfitCents: 784_000,
        },
      }],
    });

    expect(result.status).toBe('unsupported');
    expect(result.outputs.selfEmploymentByRecipient).toHaveLength(0);
    expect(result.blockers).toContain(
      'Schedule SE farm optional method for primary is ineligible: 2025 Schedule F line 9 must be $10,860 or less, or adjusted farm net profits must be less than $7,840.',
    );
  });

  it('locks the combined 2025 farm and nonfarm optional-method shared cap and minimum', () => {
    verifySources(
      PHASE3_2025_SCHEDULE_SE_COMBINED_OPTIONAL_METHOD_GOLDEN.sourceAuthorities,
      FEDERAL_SCHEDULE_C_2025_AUTHORITIES,
    );
    const result = calculateFederalScheduleCAccuracy(PHASE3_2025_SCHEDULE_SE_COMBINED_OPTIONAL_METHOD_GOLDEN.input);
    expect(result.outputs).toMatchObject(PHASE3_2025_SCHEDULE_SE_COMBINED_OPTIONAL_METHOD_GOLDEN.expected);
    expect(result.trace?.intermediateValues).toEqual(expect.arrayContaining([
      { key: 'scheduleSe-primary-line2', label: 'Primary Schedule SE Line 2 Net Profit or Loss (zero when the nonfarm optional method skips line 2)', amountCents: 0 },
      { key: 'scheduleSe-primary-line15', label: 'Primary Schedule SE Line 15 Farm Optional-Method Earnings', amountCents: 200_000 },
      { key: 'scheduleSe-primary-line16', label: 'Primary Schedule SE Line 16 Maximum Remaining for the Nonfarm Optional Method', amountCents: 524_000 },
      { key: 'scheduleSe-primary-line17', label: 'Primary Schedule SE Line 17 Nonfarm Optional-Method Earnings', amountCents: 524_000 },
      { key: 'scheduleSe-primary-line4b', label: 'Primary Schedule SE Line 4b Optional-Method Earnings', amountCents: 724_000 },
      { key: 'scheduleSe-primary-line6', label: 'Primary Schedule SE Line 6 Total Net Earnings', amountCents: 724_000 },
    ]));
    expect(result.blockers).toContain(
      'The 2025 combined farm/nonfarm optional method is calculated for Schedule SE lines 1a–1b skip, 2 skip, 4b–4c, and 15–17 only; Schedule F/Form 1040 income and downstream EITC, ACTC, child-care, self-employed health-insurance, and other worksheet effects are not integrated.',
    );
    expect(result.status).not.toBe('supported');
  });

  it('fails closed for unsupported, unverified, out-of-year, used-up, or ineligible Schedule SE optional-method elections', () => {
    const base = PHASE3_2025_SCHEDULE_SE_NONFARM_OPTIONAL_METHOD_GOLDEN.input;
    const election = base.scheduleSeOptionalMethodElections![0]!;
    const business = base.businesses[0]!;
    const expense = business.expenses![0]!;
    const invalidCases = [
      {
        input: { ...base, scheduleSeOptionalMethodElections: [{ ...election, method: 'farm' as const }] },
        blocker: 'farm optional method for primary requires reviewed Schedule F line 9, line 34, and line 1b facts',
      },
      {
        input: { ...base, scheduleSeOptionalMethodElections: [{
          ...election,
          method: 'both' as const,
          farmOptionalMethodFacts: {
            scheduleFLine9GrossIncomeCents: 724_000,
            scheduleFLine34NetProfitCents: 200_000,
            scheduleSeLine1bConservationReservePaymentsCents: 0,
            scheduleFLineReconciliationVerified: true,
            scheduleFOnlyFarmIncomeScopeVerified: true,
          },
        }] },
        blocker: 'line 17 for primary would be less than actual net earnings from nonfarm self-employment',
      },
      {
        input: { ...base, scheduleSeOptionalMethodElections: [{ ...election, electionReconciliationVerified: false }] },
        blocker: 'Schedule SE optional-method election for primary is not verified',
      },
      {
        input: { ...base, scheduleSeOptionalMethodElections: [{ ...election, scheduleCOnlyIncomeScopeVerified: false }] },
        blocker: 'requires verified complete Schedule C-only self-employment scope',
      },
      {
        input: { ...base, scheduleSeOptionalMethodElections: [{ ...election, priorNonfarmOptionalMethodYearsUsed: 5 }] },
        blocker: 'show zero through four prior uses',
      },
      {
        input: {
          ...base,
          scheduleSeOptionalMethodElections: [{
            ...election,
            priorThreeTaxYearsEarnings: [
              { taxYear: 2022, actualNetEarningsCents: 40_000, reconciliationVerified: true },
              { taxYear: 2023, actualNetEarningsCents: 39_999, reconciliationVerified: true },
              { taxYear: 2024, actualNetEarningsCents: 39_999, reconciliationVerified: true },
            ],
          }],
        },
        blocker: 'earnings were at least $400 in fewer than two of the prior three tax years',
      },
      {
        input: {
          ...base,
          businesses: [{ ...business, expenses: [{ ...expense, grossAmountCents: 216_000 }] }],
        },
        blocker: 'net nonfarm profits must be less than $7,840',
      },
      {
        input: {
          ...base,
          businesses: [{ ...business, expenses: [{ ...expense, grossAmountCents: 278_110 }] }],
        },
        blocker: 'net nonfarm profits must be less than $7,840 and less than 72.189% of positive gross nonfarm income',
      },
      {
        input: { ...base, taxYear: 2026 },
        blocker: '2026 Schedule SE nonfarm optional-method authority is draft-only',
      },
    ];

    for (const invalidCase of invalidCases) {
      const result = calculateFederalScheduleCAccuracy(invalidCase.input);
      expect(result.status).toBe('unsupported');
      expect(result.outputs.selfEmploymentByRecipient).toHaveLength(0);
      expect(result.blockers.some((blocker) => blocker.includes(invalidCase.blocker)), result.blockers.join(' | ')).toBe(true);
    }
  });

  it('fails closed when Schedule SE wage-base facts are missing, unverified, duplicated, unsafe, or inconsistent', () => {
    const input = PHASE3_2025_SCHEDULE_SE_FORM4137_FORM8919_RRTA_GOLDEN.input;
    const coordination = input.scheduleSeWageCoordinationByRecipient![0]!;
    const invalidCases = [
      {
        input: { ...input, scheduleSeWageCoordinationByRecipient: undefined },
        blocker: 'Schedule SE wage-coordination facts for primary are missing',
      },
      {
        input: {
          ...input,
          scheduleSeWageCoordinationByRecipient: [{ ...coordination, reconciliationVerified: false }],
        },
        blocker: 'Schedule SE wage-coordination record for primary is not verified',
      },
      {
        input: {
          ...input,
          scheduleSeWageCoordinationByRecipient: [{
            ...Object.fromEntries(Object.entries(coordination).filter(([key]) => key !== 'churchEmployeeIncomeCents')),
          } as typeof coordination],
        },
        blocker: 'must contain safe non-negative integer-cent amounts, including explicit church-employee income',
      },
      {
        input: {
          ...input,
          scheduleSeWageCoordinationByRecipient: [{ ...coordination, churchEmployeeIncomeReconciliationVerified: false }],
        },
        blocker: 'Schedule SE church-employee income for primary is not verified',
      },
      {
        input: {
          ...input,
          scheduleSeWageCoordinationByRecipient: [{
            ...coordination,
            form4137Line10SocialSecurityTipsCents: Number.MAX_SAFE_INTEGER + 1,
          }],
        },
        blocker: 'must contain safe non-negative integer-cent amounts',
      },
      {
        input: {
          ...input,
          scheduleSeWageCoordinationByRecipient: [coordination, coordination],
        },
        blocker: 'Schedule SE wage-coordination record for primary is duplicated',
      },
      {
        input: {
          ...input,
          scheduleSeWageCoordinationByRecipient: [{
            ...coordination,
            form8919Line10SocialSecurityWagesCents: 1_000_001,
          }],
        },
        blocker: 'Form 8919 line 10 for primary exceeds the remaining Social Security wage base',
      },
    ];

    for (const invalidCase of invalidCases) {
      const result = calculateFederalScheduleCAccuracy(invalidCase.input);
      expect(result.status).toBe('unsupported');
      expect(result.outputs.totalSelfEmploymentTaxCents).toBe(0);
      expect(result.outputs.selfEmploymentByRecipient).toHaveLength(0);
      expect(result.blockers.some((blocker) => blocker.includes(invalidCase.blocker))).toBe(true);
    }
  });

  it('does not treat missing W-2 box 7 tips as zero for the Schedule SE wage base', () => {
    const input = PHASE3_2025_SCHEDULE_SE_BOX7_TIPS_GOLDEN.input;
    const sourceW2 = input.w2Records?.[0];
    expect(sourceW2).toBeDefined();
    const incompleteW2 = Object.fromEntries(
      Object.entries(sourceW2!).filter(([key]) => key !== 'box7SocialSecurityTipsCents'),
    ) as unknown as NonNullable<typeof input.w2Records>[number];
    const result = calculateFederalScheduleCAccuracy({ ...input, w2Records: [incompleteW2] });
    expect(result.outputs.totalGrossBusinessReceiptsCents).toBe(0);
    expect(result.outputs.netScheduleCIncomeCents).toBe(0);
    expect(result.blockers).toContain(
      'W-2 record golden-box7-w2: Schedule SE line 8a requires safe non-negative integer-cent values for both box 3 wages and box 7 Social Security tips; no return arithmetic was performed.',
    );
    expect(result.status).not.toBe('supported');
  });

  it('refuses to combine spouse-owned Schedule C or W-2 facts into a non-joint return', () => {
    const result = calculateFederalScheduleCAccuracy({
      ...PHASE3_2025_SPOUSE_SE_WAGE_BASE_GOLDEN.input,
      filingStatus: 'married_separately',
    });
    expect(result.outputs.totalGrossBusinessReceiptsCents).toBe(0);
    expect(result.outputs.netScheduleCIncomeCents).toBe(0);
    expect(result.blockers).toContain('Spouse-owned Schedule C or W-2 facts cannot be combined into a non-joint return; no return arithmetic was performed.');
    expect(result.status).not.toBe('supported');
  });

  it('locks the 2025 educator adjustment cap and AGI propagation', () => {
    verifySources(PHASE4_2025_INDEPENDENT_GOLDEN.sourceAuthorities, FEDERAL_ADJUSTMENTS_2025_AUTHORITIES);
    const result = calculateFederalAdjustmentsAccuracy(PHASE4_2025_INDEPENDENT_GOLDEN.input);
    expect(result.outputs).toMatchObject({
      totalGrossIncomeCents: PHASE4_2025_INDEPENDENT_GOLDEN.expected.totalGrossIncomeCents,
      adjustedGrossIncomeCents: PHASE4_2025_INDEPENDENT_GOLDEN.expected.adjustedGrossIncomeCents,
      adjustments: {
        deductibleEducatorExpensesCents: PHASE4_2025_INDEPENDENT_GOLDEN.expected.deductibleEducatorExpensesCents,
        totalAdjustmentsCents: PHASE4_2025_INDEPENDENT_GOLDEN.expected.totalAdjustmentsCents,
      },
    });
    expect(result.status).not.toBe('supported');
  });

  it('locks the 2025 self-only HSA limit and Form 8889 to Schedule 1 AGI propagation', () => {
    verifySources(PHASE4_2025_HSA_GOLDEN.sourceAuthorities, FEDERAL_ADJUSTMENTS_2025_AUTHORITIES);
    const result = calculateFederalAdjustmentsAccuracy(PHASE4_2025_HSA_GOLDEN.input);
    expect(result.outputs).toMatchObject({
      totalGrossIncomeCents: PHASE4_2025_HSA_GOLDEN.expected.totalGrossIncomeCents,
      adjustedGrossIncomeCents: PHASE4_2025_HSA_GOLDEN.expected.adjustedGrossIncomeCents,
      adjustments: {
        deductibleHsaContributionCents: PHASE4_2025_HSA_GOLDEN.expected.deductibleHsaContributionCents,
        totalAdjustmentsCents: PHASE4_2025_HSA_GOLDEN.expected.totalAdjustmentsCents,
      },
    });
    expect(result.status).not.toBe('supported');
  });

  it('locks 2025 Schedule A SALT and the standard-deduction selection', () => {
    verifySources(PHASE5_2025_INDEPENDENT_GOLDEN.sourceAuthorities, FEDERAL_ITEMIZED_AUTHORITIES);
    const result = calculateFederalItemizedAccuracy(PHASE5_2025_INDEPENDENT_GOLDEN.input);
    expect(result.outputs).toMatchObject({
      selectedDeductionCents: PHASE5_2025_INDEPENDENT_GOLDEN.expected.selectedDeductionCents,
      deductionSelection: { selectedDeductionType: PHASE5_2025_INDEPENDENT_GOLDEN.expected.selectedDeductionType },
      itemizedBreakdown: {
        deductibleSaltCents: PHASE5_2025_INDEPENDENT_GOLDEN.expected.deductibleSaltCents,
        totalAllowedItemizedCents: PHASE5_2025_INDEPENDENT_GOLDEN.expected.totalAllowedItemizedCents,
      },
    });
    expect(result.status).not.toBe('supported');
  });

  it('independently locks 2025 Form 4952 lines 1–8 and Schedule A line 9 arithmetic', () => {
    verifySources(PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN.sourceAuthorities, FEDERAL_ITEMIZED_AUTHORITIES);
    expect(createDeterministicFingerprint(PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN.input))
      .toBe(PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN.inputFingerprint);
    const form4952 = calculateFederalForm4952_2025(PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN.input);
    expect(form4952.status).toBe('calculated');
    expect(form4952.calculation?.lines).toEqual(PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN.expectedLines);
    expect(form4952.calculation?.scheduleDTaxWorksheetLine3Cents).toBe(200_000);
    expect(form4952.calculation?.scheduleDTaxWorksheetLine4Cents).toBe(100_000);

    const itemized = calculateFederalItemizedAccuracy({
      ...PHASE5_2025_INDEPENDENT_GOLDEN.input,
      form4952: PHASE5_2025_FORM4952_INPUT,
    });
    expect(itemized.status).toBe('unsupported');
    expect(itemized.outputs.form4952Worksheet?.lines).toEqual(PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN.expectedLines);
    expect(itemized.outputs.itemizedBreakdown.deductibleInvestmentInterestCents).toBe(150_000);
    expect(itemized.outputs.itemizedBreakdown.totalAllowedItemizedCents).toBe(750_000);
    expect(itemized.outputs.selectedDeductionCents).toBe(1_575_000);
    expect(itemized.blockers.some((blocker) => blocker.includes('investment-interest eligibility'))).toBe(true);
  });

  it('locks the 2025 qualified medical-expense amount above the Schedule A 7.5% AGI floor', () => {
    verifySources(PHASE5_2025_MEDICAL_FLOOR_GOLDEN.sourceAuthorities, FEDERAL_ITEMIZED_AUTHORITIES);
    const result = calculateFederalItemizedAccuracy(PHASE5_2025_MEDICAL_FLOOR_GOLDEN.input);
    expect(result.outputs.adjustedGrossIncomeCents).toBe(PHASE5_2025_MEDICAL_FLOOR_GOLDEN.expected.agiCents);
    expect(result.outputs.itemizedBreakdown).toMatchObject({
      medicalAgiFloorCents: PHASE5_2025_MEDICAL_FLOOR_GOLDEN.expected.floorCents,
      deductibleMedicalCents: PHASE5_2025_MEDICAL_FLOOR_GOLDEN.expected.deductibleMedicalCents,
    });
    expect(result.status).not.toBe('supported');
  });
});
