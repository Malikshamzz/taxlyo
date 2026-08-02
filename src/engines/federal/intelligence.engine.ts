import { getFederalTaxRules, normalizeTaxYear, type FilingStatus, type TaxRuleReference, type TaxYear } from '@/data/tax';
import { calculateFederalIncomeTax } from '@/features/tax-engine/calculators/federal';
import { calculateSelfEmploymentTax } from '@/features/tax-engine/calculators/self-employment';
import type {
  FederalAccuracyDashboard,
  FederalAdditionalTaxes,
  FederalBracketResult,
  FederalCalculationEngineId,
  FederalCalculationRecord,
  FederalCreditResult,
  FederalFilingStatusInput,
  FederalFormMapping,
  FederalIncomeClassification,
  FederalLossCarryoverResult,
  FederalPreferredIncomeResult,
  FederalQbiResult,
  FederalSurfaceOutputs,
  FederalTaxFacts,
  FederalTaxIntelligenceInput,
  FederalTaxIntelligenceResult,
  FederalTaxableIncomeResult,
  FederalValidationIssue,
  FederalValidationStatus,
} from './types';

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

function positive(value: number | null | undefined): number {
  return Math.max(0, value ?? 0);
}

function fromCents(value: number | null | undefined): number {
  return money(positive(value) / 100);
}

function metadataCents(metadata: Record<string, unknown>, key: string): number | null {
  const value = metadata[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

/**
 * Taxable capital gain/loss is proceeds less basis. The amount shown in a
 * generic income-row input is retained for reconciliation, but it must not
 * override the transaction facts once both are available.
 */
function realizedAssetGainOrLoss(metadata: Record<string, unknown>): number | null {
  const proceedsCents = metadataCents(metadata, 'proceedsCents');
  const costBasisCents = metadataCents(metadata, 'costBasisCents');
  if (proceedsCents === null || costBasisCents === null) return null;
  return money((proceedsCents - costBasisCents) / 100);
}

function applyCapitalGainOrLoss(
  facts: FederalTaxFacts,
  gainOrLoss: number,
  holdingPeriod: unknown,
  kind: 'stock' | 'crypto',
) {
  if (gainOrLoss < 0) {
    facts.capitalLossCarryover = positive(facts.capitalLossCarryover) + Math.abs(gainOrLoss);
    return;
  }

  const isLongTerm = holdingPeriod === 'long_term';
  if (kind === 'crypto') {
    if (isLongTerm) facts.cryptoLongTermGains = positive(facts.cryptoLongTermGains) + gainOrLoss;
    else facts.cryptoShortTermGains = positive(facts.cryptoShortTermGains) + gainOrLoss;
    return;
  }

  if (isLongTerm) facts.longTermCapitalGains = positive(facts.longTermCapitalGains) + gainOrLoss;
  else facts.shortTermCapitalGains = positive(facts.shortTermCapitalGains) + gainOrLoss;
}

function normalizeFederalFilingStatus(status: FederalFilingStatusInput | string | null | undefined): FilingStatus {
  const normalized = status?.trim().replace(/-/g, '_');
  if (normalized === 'qualifying_surviving_spouse' || normalized === 'qualifying_widow') return 'married_jointly';
  if (
    normalized === 'single' ||
    normalized === 'married_jointly' ||
    normalized === 'married_separately' ||
    normalized === 'head_of_household'
  ) {
    return normalized;
  }
  return 'single';
}

function reference(
  taxYear: TaxYear,
  title: string,
  url: string,
): TaxRuleReference {
  return {
    authority: 'IRS',
    title,
    url,
    effectiveTaxYear: taxYear,
    retrievedAt: '2026-07-02',
  };
}

function engineRecord(
  id: string,
  engine: FederalCalculationEngineId,
  inputs: Record<string, unknown>,
  ruleReferences: TaxRuleReference[],
  formulaLogic: string[],
  outputs: Record<string, unknown>,
  validationStatus: FederalValidationStatus,
  confidenceScore: number,
): FederalCalculationRecord {
  return {
    id,
    engine,
    inputs,
    ruleReferences,
    formulaLogic,
    outputs,
    validationStatus,
    confidenceScore,
  };
}

function mergeFacts(base: FederalTaxFacts, override: FederalTaxFacts | undefined): FederalTaxFacts {
  return {
    ...base,
    ...override,
    adjustments: {
      ...base.adjustments,
      ...override?.adjustments,
    },
    credits: {
      ...base.credits,
      ...override?.credits,
    },
  };
}

export function createFederalFactsFromProfile(input: FederalTaxIntelligenceInput): FederalTaxFacts {
  const profile = input.profile;
  const hasDetailedRentalProperties = (profile?.rentals?.properties.length ?? 0) > 0;
  const facts: FederalTaxFacts = {
    taxYear: normalizeTaxYear(profile?.taxYear ?? input.facts?.taxYear),
    filingStatus: profile?.filing?.filingStatus ?? input.facts?.filingStatus ?? 'single',
    adjustments: {},
    credits: {},
  };

  let businessGrossReceipts = 0;

  for (const source of profile?.income?.sources ?? []) {
    const amount = fromCents(source.amountCents);
    switch (source.incomeType) {
      case 'w2':
        facts.w2Wages = positive(facts.w2Wages) + amount;
        break;
      case '1099_nec':
      case 'self_employment':
        businessGrossReceipts += amount;
        break;
      case '1099_k':
        if (source.metadata.isBusinessActivity !== false) {
          businessGrossReceipts += amount;
        } else {
          facts.otherIncome = positive(facts.otherIncome) + amount;
        }
        break;
      case '1099_misc': {
        const treatment = source.metadata.taxTreatment;
        if (treatment === 'business') businessGrossReceipts += amount;
        else if (treatment === 'rental') facts.rentalIncome = positive(facts.rentalIncome) + amount;
        else if (treatment === 'royalty') facts.royalties = positive(facts.royalties) + amount;
        else facts.otherIncome = positive(facts.otherIncome) + amount;
        break;
      }
      case 'rental':
        // Detailed rental records are authoritative because they contain the
        // associated expenses and depreciation inputs. Do not count a summary
        // income source again when both representations are present.
        if (!hasDetailedRentalProperties) {
          facts.rentalIncome = positive(facts.rentalIncome) + amount;
        }
        break;
      case 'royalties':
        facts.royalties = positive(facts.royalties) + amount;
        break;
      case 'dividends_ordinary':
        facts.ordinaryDividends = positive(facts.ordinaryDividends) + amount;
        break;
      case 'dividends_qualified':
        facts.qualifiedDividends = positive(facts.qualifiedDividends) + amount;
        break;
      case 'interest':
        facts.interestIncome = positive(facts.interestIncome) + amount;
        break;
      case 'crypto':
        {
          const proceedsCents = metadataCents(source.metadata, 'proceedsCents');
          const costBasisCents = metadataCents(source.metadata, 'costBasisCents');
          if (proceedsCents !== null) facts.cryptoProceeds = positive(facts.cryptoProceeds) + fromCents(proceedsCents);
          if (costBasisCents !== null) facts.cryptoCostBasis = positive(facts.cryptoCostBasis) + fromCents(costBasisCents);
          applyCapitalGainOrLoss(
            facts,
            realizedAssetGainOrLoss(source.metadata) ?? amount,
            source.metadata.holdingPeriod,
            'crypto',
          );
        }
        break;
      case 'stock_gains':
        applyCapitalGainOrLoss(
          facts,
          realizedAssetGainOrLoss(source.metadata) ?? amount,
          source.metadata.holdingPeriod,
          'stock',
        );
        break;
      case 'stock_losses':
        applyCapitalGainOrLoss(
          facts,
          realizedAssetGainOrLoss(source.metadata) ?? -amount,
          source.metadata.holdingPeriod,
          'stock',
        );
        break;
      case 'foreign_income':
        facts.otherIncome = positive(facts.otherIncome) + amount;
        break;
      case 'other': {
        const treatment = source.metadata.taxTreatment;
        if (treatment === 'business') businessGrossReceipts += amount;
        else if (treatment === 'rental') facts.rentalIncome = positive(facts.rentalIncome) + amount;
        else if (treatment === 'royalty') facts.royalties = positive(facts.royalties) + amount;
        else if (treatment === 'interest') facts.interestIncome = positive(facts.interestIncome) + amount;
        else facts.otherIncome = positive(facts.otherIncome) + amount;
        break;
      }
      case 'unemployment':
        facts.unemploymentIncome = positive(facts.unemploymentIncome) + amount;
        break;
      case 'retirement_distribution':
        facts.retirementIncome = positive(facts.retirementIncome) + amount;
        break;
      case 'social_security':
        facts.socialSecurityBenefits = positive(facts.socialSecurityBenefits) + amount;
        break;
      case 'alimony':
        facts.alimonyIncome = positive(facts.alimonyIncome) + amount;
        break;
      case 'gambling':
        facts.gamblingIncome = positive(facts.gamblingIncome) + amount;
        break;
      case 'partnership_k1':
      case 's_corp_k1':
      case 'trust_k1':
        facts.passthroughBusinessIncome = positive(facts.passthroughBusinessIncome) + amount;
        break;
    }
  }

  const preferences = profile?.deductions?.preferences;
  const hasDeclaredHsaContribution = (preferences?.hsaContributionCents ?? 0) > 0;
  if (preferences) {
    const businessExpenses = [
      preferences.homeOfficeDeductionCents,
      preferences.vehicleDeductionCents,
      preferences.travelDeductionCents,
      preferences.equipmentDeductionCents,
      preferences.otherBusinessDeductionCents,
    ].reduce((sum, value) => sum + fromCents(value), 0);

    facts.businessExpenses = money(businessExpenses);
    facts.itemizedDeductions = [
      preferences.mortgageInterestCents,
      preferences.stateLocalTaxesCents,
      preferences.propertyTaxesCents,
      preferences.charitableCashCents,
      preferences.charitableNoncashCents,
      preferences.medicalExpensesCents,
    ].reduce((sum, value) => sum + fromCents(value), 0);
    facts.adjustments = {
      ...facts.adjustments,
      hsa: fromCents(preferences.hsaContributionCents),
      studentLoanInterest: fromCents(preferences.studentLoanInterestCents),
      educatorExpenses: fromCents(preferences.educatorExpensesCents),
    };
  }

  facts.businessGrossReceipts = money(businessGrossReceipts);
  // The normalized profile stores receipts and deductible expenses separately.
  // The federal engine must use Schedule C net profit for SE tax and QBI, not
  // gross 1099 receipts. A loss is deliberately kept at zero here and is gated
  // by the calculation-readiness layer until at-risk/passive/NOL facts exist.
  facts.selfEmploymentIncome = money(Math.max(0, businessGrossReceipts - positive(facts.businessExpenses)));

  for (const property of profile?.rentals?.properties ?? []) {
    facts.rentalIncome = positive(facts.rentalIncome) + fromCents(property.grossRentalIncomeCents);
    facts.rentalExpenses = positive(facts.rentalExpenses) + [
      property.mortgageInterestCents,
      property.propertyTaxCents,
      property.insuranceCents,
      property.repairsMaintenanceCents,
      property.hoaFeesCents,
      property.managementFeesCents,
      property.utilitiesCents,
      property.otherExpensesCents,
    ].reduce((sum, value) => sum + fromCents(value), 0);
    facts.rentalDepreciation = positive(facts.rentalDepreciation) + fromCents(property.accumulatedDepreciationCents);
  }

  for (const account of profile?.investments?.accounts ?? []) {
    facts.longTermCapitalGains = positive(facts.longTermCapitalGains) + fromCents(account.realizedGainsCents);
    facts.capitalLossCarryover = positive(facts.capitalLossCarryover) + fromCents(account.realizedLossesCents);
    // A deduction-preferences HSA amount is the explicit taxpayer entry and
    // takes precedence over the account summary. Adding both silently doubles
    // the same contribution when onboarding persists the account and the
    // deduction screen together.
    if (account.accountType === 'hsa' && !hasDeclaredHsaContribution) {
      facts.adjustments = {
        ...facts.adjustments,
        hsa: positive(facts.adjustments?.hsa) + fromCents(account.annualContributionCents),
      };
    }
  }

  const dependents = profile?.household?.members.filter((member) => member.isDependent) ?? [];
  facts.credits = {
    ...facts.credits,
    qualifyingChildrenUnder17: dependents.filter((member) => {
      if (!member.dateOfBirth) return member.isQualifyingChild;
      const age = (facts.taxYear ?? 2026) - Number(member.dateOfBirth.slice(0, 4));
      return member.isQualifyingChild && age < 17;
    }).length,
    otherDependents: dependents.filter((member) => !member.isQualifyingChild).length,
  };

  return mergeFacts(facts, input.facts);
}

function taxableSocialSecurity(
  benefits: number,
  otherIncome: number,
  filingStatus: FilingStatus,
): number {
  if (benefits <= 0) return 0;
  const provisionalIncome = otherIncome + benefits * 0.5;
  const lower = filingStatus === 'married_jointly' ? 32000 : filingStatus === 'married_separately' ? 0 : 25000;
  const upper = filingStatus === 'married_jointly' ? 44000 : filingStatus === 'married_separately' ? 0 : 34000;

  if (provisionalIncome <= lower) return 0;
  if (provisionalIncome <= upper) {
    return money(Math.min(benefits * 0.5, (provisionalIncome - lower) * 0.5));
  }

  const firstTier = Math.min(benefits * 0.5, (upper - lower) * 0.5);
  return money(Math.min(benefits * 0.85, firstTier + (provisionalIncome - upper) * 0.85));
}

export function classifyFederalIncome(facts: FederalTaxFacts, filingStatus: FilingStatus): FederalIncomeClassification {
  const rentalNet = positive(facts.rentalIncome) - positive(facts.rentalExpenses) - positive(facts.rentalDepreciation);
  const portfolioIncome = positive(facts.interestIncome) + positive(facts.ordinaryDividends) + positive(facts.qualifiedDividends);
  const shortTermCapitalGains = positive(facts.shortTermCapitalGains) + positive(facts.cryptoShortTermGains);
  const longTermCapitalGains = positive(facts.longTermCapitalGains) + positive(facts.cryptoLongTermGains);
  const ordinaryIncome =
    positive(facts.w2Wages) +
    positive(facts.bonusIncome) +
    positive(facts.tipIncome) +
    positive(facts.unemploymentIncome) +
    positive(facts.retirementIncome) +
    positive(facts.gamblingIncome) +
    positive(facts.alimonyIncome) +
    positive(facts.otherIncome);
  const socialSecurityBaseIncome =
    ordinaryIncome +
    positive(facts.selfEmploymentIncome) +
    positive(facts.passthroughBusinessIncome) +
    Math.max(0, rentalNet) +
    positive(facts.royalties) +
    portfolioIncome +
    shortTermCapitalGains +
    longTermCapitalGains;
  const taxableSocialSecurityBenefits = taxableSocialSecurity(
    positive(facts.socialSecurityBenefits),
    socialSecurityBaseIncome,
    filingStatus,
  );
  const passiveIncome = rentalNet + positive(facts.royalties);
  const grossIncome =
    ordinaryIncome +
    positive(facts.selfEmploymentIncome) +
    positive(facts.passthroughBusinessIncome) +
    passiveIncome +
    portfolioIncome +
    shortTermCapitalGains +
    longTermCapitalGains +
    taxableSocialSecurityBenefits;

  return {
    ordinaryIncome: money(ordinaryIncome),
    selfEmploymentIncome: money(positive(facts.selfEmploymentIncome)),
    passiveIncome: money(passiveIncome),
    portfolioIncome: money(portfolioIncome),
    shortTermCapitalGains: money(shortTermCapitalGains),
    longTermCapitalGains: money(longTermCapitalGains),
    qualifiedDividends: money(positive(facts.qualifiedDividends)),
    cryptoShortTermGains: money(positive(facts.cryptoShortTermGains)),
    cryptoLongTermGains: money(positive(facts.cryptoLongTermGains)),
    retirementIncome: money(positive(facts.retirementIncome)),
    governmentBenefits: money(positive(facts.unemploymentIncome) + taxableSocialSecurityBenefits),
    socialSecurityBenefits: money(positive(facts.socialSecurityBenefits)),
    taxableSocialSecurityBenefits,
    unemploymentIncome: money(positive(facts.unemploymentIncome)),
    otherIncome: money(positive(facts.otherIncome)),
    grossIncome: money(Math.max(0, grossIncome)),
    earnedIncome: money(positive(facts.w2Wages) + positive(facts.bonusIncome) + positive(facts.tipIncome) + positive(facts.selfEmploymentIncome)),
    netInvestmentIncome: money(portfolioIncome + shortTermCapitalGains + longTermCapitalGains + Math.max(0, passiveIncome)),
  };
}

export function calculateFederalLossCarryovers(
  facts: FederalTaxFacts,
  filingStatus: FilingStatus,
  capitalGainsBeforeLoss: number,
  passiveIncome: number,
): FederalLossCarryoverResult {
  const capitalLossAvailable = positive(facts.capitalLossCarryover);
  const capitalLossAppliedAgainstGains = Math.min(capitalLossAvailable, Math.max(0, capitalGainsBeforeLoss));
  const remainingCapitalLoss = Math.max(0, capitalLossAvailable - capitalLossAppliedAgainstGains);
  const ordinaryLimit = filingStatus === 'married_separately' ? 1500 : 3000;
  const capitalLossAppliedAgainstOrdinaryIncome = Math.min(remainingCapitalLoss, ordinaryLimit);
  const capitalLossCarryforward = Math.max(0, remainingCapitalLoss - capitalLossAppliedAgainstOrdinaryIncome);
  const passiveLossAvailable = positive(facts.passiveLossCarryover);
  const passiveLossApplied = Math.min(passiveLossAvailable, Math.max(0, passiveIncome));
  const passiveLossCarryforward = Math.max(0, passiveLossAvailable - passiveLossApplied);
  const nolApplied = positive(facts.nolCarryover);

  return {
    capitalLossAppliedAgainstGains: money(capitalLossAppliedAgainstGains),
    capitalLossAppliedAgainstOrdinaryIncome: money(capitalLossAppliedAgainstOrdinaryIncome),
    capitalLossCarryforward: money(capitalLossCarryforward),
    passiveLossApplied: money(passiveLossApplied),
    passiveLossCarryforward: money(passiveLossCarryforward),
    nolApplied: money(nolApplied),
    nolCarryforward: 0,
  };
}

export function calculateFederalQbi(
  facts: FederalTaxFacts,
  taxYear: TaxYear,
  filingStatus: FilingStatus,
  taxableIncomeBeforeQbi: number,
  preferredIncome: number,
  selfEmploymentTaxDeductiblePortion: number,
): FederalQbiResult {
  const rules = getFederalTaxRules(taxYear).qbi;
  const qbi = Math.max(
    0,
    positive(facts.selfEmploymentIncome) +
      positive(facts.passthroughBusinessIncome) +
      Math.max(0, positive(facts.rentalIncome) - positive(facts.rentalExpenses) - positive(facts.rentalDepreciation)) -
      selfEmploymentTaxDeductiblePortion -
      positive(facts.adjustments?.selfEmployedHealthInsurance) -
      positive(facts.adjustments?.sepIra) -
      positive(facts.adjustments?.solo401kEmployer),
  );
  const warnings: string[] = [];
  if (qbi <= 0 || taxableIncomeBeforeQbi <= 0) {
    return {
      qualifiedBusinessIncome: 0,
      tentativeDeduction: 0,
      taxableIncomeLimit: 0,
      wageAndBasisLimit: null,
      phaseInRatio: 0,
      deduction: 0,
      warnings,
    };
  }

  const tentativeDeduction = qbi * rules.deductionRate;
  const taxableIncomeLimit = Math.max(0, taxableIncomeBeforeQbi - preferredIncome) * rules.deductionRate;
  const threshold = rules.threshold[filingStatus];
  const phaseInEnd = rules.phaseInEnd[filingStatus];
  const w2Wages = positive(facts.qbiW2Wages);
  const ubia = positive(facts.qbiUbia);
  const wageAndBasisLimit = Math.max(w2Wages * 0.5, w2Wages * 0.25 + ubia * 0.025);

  let phaseInRatio = 0;
  let beforeTaxableIncomeLimit = tentativeDeduction;
  if (taxableIncomeBeforeQbi > threshold) {
    phaseInRatio = Math.min(1, (taxableIncomeBeforeQbi - threshold) / (phaseInEnd - threshold));
    if (w2Wages === 0 && ubia === 0) {
      warnings.push('QBI income exceeded the threshold without W-2 wage or UBIA support; conservative wage/basis limits were applied.');
    }
    if (facts.isSpecifiedServiceTradeOrBusiness) {
      const applicablePercentage = Math.max(0, 1 - phaseInRatio);
      beforeTaxableIncomeLimit = Math.min(tentativeDeduction * applicablePercentage, wageAndBasisLimit * applicablePercentage);
    } else {
      beforeTaxableIncomeLimit = tentativeDeduction - Math.max(0, tentativeDeduction - wageAndBasisLimit) * phaseInRatio;
    }
  }

  return {
    qualifiedBusinessIncome: money(qbi),
    tentativeDeduction: money(tentativeDeduction),
    taxableIncomeLimit: money(taxableIncomeLimit),
    wageAndBasisLimit: taxableIncomeBeforeQbi > threshold ? money(wageAndBasisLimit) : null,
    phaseInRatio: Number(phaseInRatio.toFixed(4)),
    deduction: money(Math.max(0, Math.min(beforeTaxableIncomeLimit, taxableIncomeLimit))),
    warnings,
  };
}

export function calculateFederalTaxableIncome(
  facts: FederalTaxFacts,
  taxYear: TaxYear,
  filingStatus: FilingStatus,
  income: FederalIncomeClassification,
  selfEmploymentTaxDeductiblePortion: number,
  lossCarryovers: FederalLossCarryoverResult,
): { taxable: FederalTaxableIncomeResult; qbi: FederalQbiResult } {
  const rules = getFederalTaxRules(taxYear);
  const standardDeduction = rules.standardDeductions[filingStatus];
  const itemizedDeductions = positive(facts.itemizedDeductions);
  const deductionType = itemizedDeductions > standardDeduction ? 'itemized' : 'standard';
  const appliedDeduction = deductionType === 'itemized' ? itemizedDeductions : standardDeduction;
  const adjustments = {
    traditionalIra: positive(facts.adjustments?.traditionalIra),
    hsa: positive(facts.adjustments?.hsa),
    studentLoanInterest: positive(facts.adjustments?.studentLoanInterest),
    educatorExpenses: positive(facts.adjustments?.educatorExpenses),
    selfEmployedHealthInsurance: positive(facts.adjustments?.selfEmployedHealthInsurance),
    sepIra: positive(facts.adjustments?.sepIra),
    solo401kEmployer: positive(facts.adjustments?.solo401kEmployer),
    deductibleSelfEmploymentTax: selfEmploymentTaxDeductiblePortion,
    capitalLossOrdinaryDeduction: lossCarryovers.capitalLossAppliedAgainstOrdinaryIncome,
    passiveLossApplied: lossCarryovers.passiveLossApplied,
    nolCarryoverApplied: lossCarryovers.nolApplied,
  };
  const totalAdjustments = Object.values(adjustments).reduce((sum, value) => sum + value, 0);
  const adjustedGrossIncome = Math.max(0, income.grossIncome - totalAdjustments);
  const taxableIncomeBeforeQbi = Math.max(0, adjustedGrossIncome - appliedDeduction);
  const preferredIncome = income.longTermCapitalGains + income.qualifiedDividends;
  const qbi = calculateFederalQbi(
    facts,
    taxYear,
    filingStatus,
    taxableIncomeBeforeQbi,
    preferredIncome,
    selfEmploymentTaxDeductiblePortion,
  );

  return {
    taxable: {
      grossIncome: income.grossIncome,
      adjustments,
      totalAdjustments: money(totalAdjustments),
      adjustedGrossIncome: money(adjustedGrossIncome),
      standardDeduction: money(standardDeduction),
      itemizedDeductions: money(itemizedDeductions),
      deductionType,
      taxableIncomeBeforeQbi: money(taxableIncomeBeforeQbi),
      qbiDeduction: qbi.deduction,
      taxableIncome: money(Math.max(0, taxableIncomeBeforeQbi - qbi.deduction)),
    },
    qbi,
  };
}

export function calculatePreferredIncomeTax(
  preferredIncome: number,
  ordinaryTaxableIncome: number,
  filingStatus: FilingStatus,
  taxYear: TaxYear,
): FederalPreferredIncomeResult {
  const thresholds = getFederalTaxRules(taxYear).capitalGains[filingStatus];
  const zeroRateRoom = Math.max(0, thresholds.zeroRateLimit - ordinaryTaxableIncome);
  const zeroRateAmount = Math.min(preferredIncome, zeroRateRoom);
  const remainingAfterZero = preferredIncome - zeroRateAmount;
  const fifteenRateRoom = Math.max(0, thresholds.fifteenRateLimit - Math.max(ordinaryTaxableIncome, thresholds.zeroRateLimit));
  const fifteenRateAmount = Math.min(remainingAfterZero, fifteenRateRoom);
  const twentyRateAmount = Math.max(0, remainingAfterZero - fifteenRateAmount);

  return {
    preferredIncome: money(preferredIncome),
    zeroRateAmount: money(zeroRateAmount),
    fifteenRateAmount: money(fifteenRateAmount),
    twentyRateAmount: money(twentyRateAmount),
    tax: money(fifteenRateAmount * 0.15 + twentyRateAmount * 0.2),
  };
}

export function calculateFederalBracketTax(
  taxableIncome: number,
  preferredIncome: number,
  filingStatus: FilingStatus,
  taxYear: TaxYear,
): FederalBracketResult {
  const ordinaryTaxableIncome = Math.max(0, taxableIncome - preferredIncome);
  const ordinary = calculateFederalIncomeTax(ordinaryTaxableIncome, filingStatus, taxYear);
  const preferred = calculatePreferredIncomeTax(Math.min(preferredIncome, taxableIncome), ordinaryTaxableIncome, filingStatus, taxYear);

  return {
    ordinaryTaxableIncome: money(ordinaryTaxableIncome),
    ordinaryIncomeTax: ordinary.grossTax,
    preferredIncomeTax: preferred.tax,
    regularTaxBeforeCredits: money(ordinary.grossTax + preferred.tax),
    marginalRate: ordinary.marginalRate,
    bracketsApplied: ordinary.bracketsApplied,
  };
}

export function calculateFederalCredits(
  facts: FederalTaxFacts,
  taxYear: TaxYear,
  filingStatus: FilingStatus,
  adjustedGrossIncome: number,
  earnedIncome: number,
  investmentIncome: number,
): FederalCreditResult {
  const rules = getFederalTaxRules(taxYear);
  const ctcRules = rules.childTaxCredit;
  const childCount = Math.max(0, facts.credits?.qualifyingChildrenUnder17 ?? 0);
  const otherDependents = Math.max(0, facts.credits?.otherDependents ?? 0);
  const dependentCreditBeforePhaseout = childCount * ctcRules.amountPerQualifyingChild + otherDependents * ctcRules.otherDependentCredit;
  const phaseout = adjustedGrossIncome > ctcRules.phaseoutStart[filingStatus]
    ? Math.ceil((adjustedGrossIncome - ctcRules.phaseoutStart[filingStatus]) / 1000) * ctcRules.phaseoutRatePerThousand
    : 0;
  const dependentCreditAllowed = Math.max(0, dependentCreditBeforePhaseout - phaseout);
  const childShare = dependentCreditBeforePhaseout > 0 ? (childCount * ctcRules.amountPerQualifyingChild) / dependentCreditBeforePhaseout : 0;
  const childTaxCredit = dependentCreditAllowed * childShare;
  const otherDependentCredit = dependentCreditAllowed - childTaxCredit;

  const eitcChildren = Math.min(3, childCount) as 0 | 1 | 2 | 3;
  const eitcRules = rules.earnedIncomeCredit;
  const eitcBand = eitcRules.bandsByChildren[eitcChildren];
  const filingGroup = filingStatus === 'married_jointly' ? 'married_jointly' : 'other';
  let earnedIncomeCredit = 0;
  if (investmentIncome <= eitcRules.investmentIncomeLimit && filingStatus !== 'married_separately') {
    const phaseInRate = eitcBand.maximumCredit / eitcBand.earnedIncomeAmount;
    const creditBeforePhaseout = Math.min(eitcBand.maximumCredit, earnedIncome * phaseInRate);
    const phaseoutIncome = Math.max(earnedIncome, adjustedGrossIncome);
    if (phaseoutIncome <= eitcBand.phaseoutStart[filingGroup]) {
      earnedIncomeCredit = creditBeforePhaseout;
    } else if (phaseoutIncome < eitcBand.phaseoutEnd[filingGroup]) {
      earnedIncomeCredit = creditBeforePhaseout -
        eitcBand.maximumCredit *
          ((phaseoutIncome - eitcBand.phaseoutStart[filingGroup]) /
            (eitcBand.phaseoutEnd[filingGroup] - eitcBand.phaseoutStart[filingGroup]));
    }
  }

  const dependentCareCap = childCount + otherDependents > 1 ? 6000 : childCount + otherDependents === 1 ? 3000 : 0;
  const dependentCareCredit = Math.min(positive(facts.credits?.dependentCareExpenses), dependentCareCap) * (adjustedGrossIncome > 43000 ? 0.2 : 0.35);
  const educationCredits = Math.min(positive(facts.credits?.educationAotcStudents) * 2500, 10000) +
    Math.min(positive(facts.credits?.lifetimeLearningExpenses) * 0.2, 2000);
  const saverCredit = Math.min(positive(facts.credits?.retirementSaverContribution) * (adjustedGrossIncome <= 46000 ? 0.5 : adjustedGrossIncome <= 50000 ? 0.2 : 0.1), 1000);
  const energyCredits = positive(facts.credits?.evCredit) + positive(facts.credits?.solarCredit) + positive(facts.credits?.otherCleanEnergyCredit);
  const premiumTaxCredit = positive(facts.credits?.premiumTaxCredit);
  const otherNonRefundableCredits = positive(facts.credits?.otherNonRefundableCredits);
  const otherRefundableCredits = positive(facts.credits?.otherRefundableCredits);

  return {
    childTaxCredit: money(childTaxCredit),
    otherDependentCredit: money(otherDependentCredit),
    dependentCareCredit: money(dependentCareCredit),
    earnedIncomeCredit: money(Math.max(0, earnedIncomeCredit)),
    educationCredits: money(educationCredits),
    saverCredit: money(saverCredit),
    energyCredits: money(energyCredits),
    premiumTaxCredit: money(premiumTaxCredit),
    otherNonRefundableCredits: money(otherNonRefundableCredits),
    otherRefundableCredits: money(otherRefundableCredits),
    totalNonRefundableCredits: money(childTaxCredit + otherDependentCredit + dependentCareCredit + educationCredits + saverCredit + energyCredits + otherNonRefundableCredits),
    totalRefundableCredits: money(Math.max(0, earnedIncomeCredit) + premiumTaxCredit + otherRefundableCredits),
  };
}

export function calculateFederalAmt(
  facts: FederalTaxFacts,
  taxYear: TaxYear,
  filingStatus: FilingStatus,
  taxableIncome: number,
  appliedDeduction: number,
  deductionType: 'standard' | 'itemized',
  regularTaxBeforeCredits: number,
): number {
  const rules = getFederalTaxRules(taxYear).amt;
  const standardDeductionAddBack = deductionType === 'standard' ? appliedDeduction : 0;
  const amti = Math.max(0, taxableIncome + standardDeductionAddBack + positive(facts.amtPreferenceAdjustments));
  const exemptionReduction = Math.min(rules.exemption[filingStatus], Math.max(0, amti - rules.phaseoutStart[filingStatus]) * 0.25);
  const exemption = Math.max(0, rules.exemption[filingStatus] - exemptionReduction);
  const amtBase = Math.max(0, amti - exemption);
  const threshold = rules.twentyEightPercentThreshold[filingStatus];
  const tentativeMinimumTax = Math.min(amtBase, threshold) * 0.26 + Math.max(0, amtBase - threshold) * 0.28;
  return money(Math.max(0, tentativeMinimumTax - regularTaxBeforeCredits));
}

export function calculateFederalAdditionalTaxes(
  facts: FederalTaxFacts,
  taxYear: TaxYear,
  filingStatus: FilingStatus,
  income: FederalIncomeClassification,
  regularTaxBeforeCredits: number,
  taxable: FederalTaxableIncomeResult,
): FederalAdditionalTaxes {
  const se = calculateSelfEmploymentTax(income.selfEmploymentIncome, filingStatus, {
    taxYear,
    w2SocialSecurityWages: positive(facts.w2Wages),
    w2MedicareWages: positive(facts.w2Wages),
  });
  const payrollRules = getFederalTaxRules(taxYear).payrollTax;
  const additionalMedicareBase = Math.max(0, positive(facts.w2Wages) + se.netEarnings - payrollRules.additionalMedicareThresholds[filingStatus]);
  const additionalMedicareTax = money(additionalMedicareBase * payrollRules.additionalMedicareRate);
  const niitBase = Math.min(Math.max(0, income.netInvestmentIncome), Math.max(0, taxable.adjustedGrossIncome - payrollRules.additionalMedicareThresholds[filingStatus]));
  const netInvestmentIncomeTax = money(niitBase * 0.038);
  const alternativeMinimumTax = calculateFederalAmt(
    facts,
    taxYear,
    filingStatus,
    taxable.taxableIncome,
    taxable.deductionType === 'standard' ? taxable.standardDeduction : taxable.itemizedDeductions,
    taxable.deductionType,
    regularTaxBeforeCredits,
  );
  const selfEmploymentTaxBase = money(se.socialSecurityTax + se.medicareTax);

  return {
    selfEmploymentTax: selfEmploymentTaxBase,
    selfEmploymentTaxDeductiblePortion: se.deductiblePortion,
    netInvestmentIncomeTax,
    additionalMedicareTax,
    alternativeMinimumTax,
    totalAdditionalTaxes: money(selfEmploymentTaxBase + netInvestmentIncomeTax + additionalMedicareTax + alternativeMinimumTax),
  };
}

export function mapFederalForms(
  income: FederalIncomeClassification,
  taxable: FederalTaxableIncomeResult,
  qbi: FederalQbiResult,
  facts: FederalTaxFacts,
): FederalFormMapping {
  const formToEngines: Record<string, FederalCalculationEngineId[]> = {
    'Form 1040': ['taxable_income', 'federal_brackets', 'credits'],
  };
  const add = (form: string, engine: FederalCalculationEngineId) => {
    formToEngines[form] = [...(formToEngines[form] ?? []), engine];
  };

  if (positive(facts.w2Wages) > 0) add('Form W-2', 'income_classification');
  if (income.selfEmploymentIncome > 0) {
    add('Schedule C', 'income_classification');
    add('Schedule SE', 'self_employment_tax');
  }
  if (qbi.deduction > 0) add(taxable.taxableIncomeBeforeQbi <= 0 ? 'Form 8995 review' : 'Form 8995', 'qbi');
  if (income.longTermCapitalGains > 0 || income.shortTermCapitalGains > 0 || positive(facts.capitalLossCarryover) > 0) {
    add('Schedule D', 'capital_gains');
    add('Form 8949', 'capital_gains');
  }
  if (income.cryptoShortTermGains > 0 || income.cryptoLongTermGains > 0 || positive(facts.cryptoProceeds) > 0) {
    add('Form 8949', 'crypto_tax');
    add('Schedule D', 'crypto_tax');
    add('Digital asset question review', 'crypto_tax');
  }
  if (positive(facts.rentalIncome) > 0) {
    add('Schedule E', 'rental_tax');
    if (positive(facts.rentalDepreciation) > 0) add('Form 4562', 'rental_tax');
  }
  if (positive(facts.amtPreferenceAdjustments) > 0) add('Form 6251', 'amt');
  if (income.netInvestmentIncome > 0) add('Form 8960 review', 'niit');
  if (positive(facts.adjustments?.hsa) > 0) add('Form 8889', 'taxable_income');
  if (positive(facts.credits?.dependentCareExpenses) > 0) add('Form 2441', 'credits');
  if (positive(facts.credits?.educationAotcStudents) > 0 || positive(facts.credits?.lifetimeLearningExpenses) > 0) add('Form 8863', 'credits');
  if (positive(facts.credits?.evCredit) > 0) add('Form 8936', 'credits');
  if (positive(facts.credits?.solarCredit) > 0 || positive(facts.credits?.otherCleanEnergyCredit) > 0) add('Form 5695', 'credits');

  return {
    requiredForms: Object.keys(formToEngines).sort(),
    formToEngines,
    futureFilingDataKeys: [
      'incomeSources',
      'deductionMethod',
      'qbiInputs',
      'capitalAssetLots',
      'cryptoTransactions',
      'rentalProperties',
      'creditEligibility',
      'validationIssues',
    ],
  };
}

export function validateFederalCrossForms(
  income: FederalIncomeClassification,
  facts: FederalTaxFacts,
  forms: FederalFormMapping,
  qbi: FederalQbiResult,
): FederalValidationIssue[] {
  const issues: FederalValidationIssue[] = [];
  if (income.selfEmploymentIncome > 0 && !forms.requiredForms.includes('Schedule SE')) {
    issues.push({ id: 'schedule_se_missing', severity: 'error', form: 'Schedule SE', message: 'Self-employment income requires Schedule SE review.' });
  }
  if (income.selfEmploymentIncome > 0 && qbi.qualifiedBusinessIncome <= 0) {
    issues.push({ id: 'qbi_zero_with_schedule_c', severity: 'warning', form: 'Form 8995', message: 'Schedule C income was detected but QBI is zero after adjustments.' });
  }
  if (positive(facts.rentalDepreciation) > 0 && !forms.requiredForms.includes('Form 4562')) {
    issues.push({ id: 'form_4562_missing', severity: 'error', form: 'Form 4562', message: 'Rental depreciation requires Form 4562 mapping.' });
  }
  if ((income.cryptoShortTermGains > 0 || income.cryptoLongTermGains > 0) && !forms.requiredForms.includes('Form 8949')) {
    issues.push({ id: 'crypto_8949_missing', severity: 'error', form: 'Form 8949', message: 'Crypto dispositions require Form 8949 mapping.' });
  }
  if (positive(facts.cryptoProceeds) > 0 && positive(facts.cryptoCostBasis) === 0) {
    issues.push({ id: 'crypto_basis_missing', severity: 'warning', form: 'Form 8949', message: 'Crypto proceeds were provided without cost basis.' });
  }
  if (Object.values(facts).some((value) => typeof value === 'number' && value < 0)) {
    issues.push({ id: 'negative_input', severity: 'error', message: 'Federal tax inputs cannot be negative; use loss carryover fields for losses.' });
  }
  return issues;
}

function buildAccuracyDashboard(
  auditTrail: FederalCalculationRecord[],
  issues: FederalValidationIssue[],
  input: FederalTaxIntelligenceInput,
): FederalAccuracyDashboard {
  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = issues.filter((issue) => issue.severity === 'warning').length;
  const profileCompleteness = input.profile?.completeness?.overallScore ?? (input.profile ? 75 : 65);
  const deductionEvidence = input.deductions
    ? Math.max(0, 100 - input.deductions.totals.missingEvidenceCount * 2)
    : 70;
  const ruleAccuracy = Math.round(auditTrail.reduce((sum, item) => sum + item.confidenceScore, 0) / Math.max(1, auditTrail.length));
  const mathAccuracy = Math.max(0, 100 - errorCount * 20);
  const confidence = Math.max(0, Math.round(mathAccuracy * 0.35 + ruleAccuracy * 0.3 + profileCompleteness * 0.2 + deductionEvidence * 0.15 - warningCount * 2));

  return {
    mathAccuracy,
    ruleAccuracy,
    profileCompleteness,
    evidenceCompleteness: deductionEvidence,
    confidence,
    missing: issues.map((issue) => issue.message),
  };
}

function buildSurfaces(result: Omit<FederalTaxIntelligenceResult, 'surfaces'>): FederalSurfaceOutputs {
  return {
    dashboard: {
      taxableIncome: result.taxableIncome,
      federalTax: result.federalTax,
      effectiveTaxRate: result.effectiveTaxRate,
      marginalTaxRate: result.marginalTaxRate,
      confidence: result.accuracy.confidence,
    },
    simulations: {
      baselineFederalTax: result.federalTax,
      adjustableInputs: ['w2Wages', 'selfEmploymentIncome', 'itemizedDeductions', 'retirementContributions', 'capitalGains', 'credits'],
    },
    reports: {
      summaryLines: [
        `Taxable income: $${result.taxableIncome.toLocaleString()}`,
        `Federal tax: $${result.federalTax.toLocaleString()}`,
        `Effective rate: ${(result.effectiveTaxRate * 100).toFixed(2)}%`,
      ],
      auditTrailIds: result.auditTrail.map((record) => record.id),
    },
    taxReturns: {
      formQueue: result.forms.requiredForms,
      validationIssues: result.validation.issues,
    },
    stateComparison: {
      federalAgi: result.taxableIncomeBreakdown.adjustedGrossIncome,
      federalTaxableIncome: result.taxableIncome,
      federalTaxBeforeState: result.federalTax,
    },
  };
}

export function runFederalTaxIntelligence(input: FederalTaxIntelligenceInput): FederalTaxIntelligenceResult {
  const facts = createFederalFactsFromProfile(input);
  const taxYear = normalizeTaxYear(facts.taxYear);
  const originalFilingStatus = facts.filingStatus ?? 'single';
  const filingStatus = normalizeFederalFilingStatus(originalFilingStatus);
  const rules = getFederalTaxRules(taxYear);
  const officialRefs = [
    ...rules.sources,
    reference(taxYear, 'Publication 525, Taxable and Nontaxable Income', 'https://www.irs.gov/forms-pubs/about-publication-525'),
    reference(taxYear, 'Form 8995, Qualified Business Income Deduction', 'https://www.irs.gov/forms-pubs/about-form-8995'),
    reference(taxYear, 'Form 8960, Net Investment Income Tax', 'https://www.irs.gov/forms-pubs/about-form-8960'),
  ];
  const auditTrail: FederalCalculationRecord[] = [];

  const income = classifyFederalIncome(facts, filingStatus);
  auditTrail.push(engineRecord(
    'federal.income_classification',
    'income_classification',
    { facts },
    officialRefs,
    ['Classify profile and fact income into ordinary, self-employment, passive, portfolio, preferred capital gain, retirement, and government-benefit categories.'],
    income as unknown as Record<string, unknown>,
    'valid',
    94,
  ));

  const cryptoNet = positive(facts.cryptoProceeds) > 0 ? positive(facts.cryptoProceeds) - positive(facts.cryptoCostBasis) : income.cryptoShortTermGains + income.cryptoLongTermGains;
  auditTrail.push(engineRecord(
    'federal.crypto_tax',
    'crypto_tax',
    { cryptoProceeds: facts.cryptoProceeds, cryptoCostBasis: facts.cryptoCostBasis, cryptoShortTermGains: facts.cryptoShortTermGains, cryptoLongTermGains: facts.cryptoLongTermGains },
    [reference(taxYear, 'Digital assets IRS filing information', 'https://www.irs.gov/businesses/small-businesses-self-employed/digital-assets')],
    ['Taxable crypto sales, swaps, trades, and spending flow to Form 8949/Schedule D; wallet transfers are tracked as non-taxable events when explicitly supplied.'],
    {
      proceeds: positive(facts.cryptoProceeds),
      costBasis: positive(facts.cryptoCostBasis),
      netGainOrLoss: money(cryptoNet),
      taxableEventsDetected: cryptoNet !== 0 || income.cryptoShortTermGains > 0 || income.cryptoLongTermGains > 0 ? ['sell_or_trade'] : [],
      nonTaxableEventsDetected: [],
    },
    positive(facts.cryptoProceeds) > 0 && positive(facts.cryptoCostBasis) === 0 ? 'warning' : 'valid',
    positive(facts.cryptoProceeds) > 0 && positive(facts.cryptoCostBasis) === 0 ? 70 : 88,
  ));

  const rental = {
    grossRentalIncome: positive(facts.rentalIncome),
    expenses: positive(facts.rentalExpenses),
    depreciation: positive(facts.rentalDepreciation),
    netRentalIncome: money(positive(facts.rentalIncome) - positive(facts.rentalExpenses) - positive(facts.rentalDepreciation)),
    passiveLossLimited: Math.max(0, positive(facts.rentalExpenses) + positive(facts.rentalDepreciation) - positive(facts.rentalIncome)),
  };
  auditTrail.push(engineRecord(
    'federal.rental_tax',
    'rental_tax',
    { rentalIncome: facts.rentalIncome, rentalExpenses: facts.rentalExpenses, rentalDepreciation: facts.rentalDepreciation },
    [reference(taxYear, 'Publication 527, Residential Rental Property', 'https://www.irs.gov/forms-pubs/about-publication-527')],
    ['Rental taxation nets rental income against operating expenses and depreciation, then flags passive loss carryover review for losses.'],
    rental,
    rental.depreciation > 0 && rental.grossRentalIncome === 0 ? 'warning' : 'valid',
    86,
  ));

  const lossCarryovers = calculateFederalLossCarryovers(
    facts,
    filingStatus,
    income.shortTermCapitalGains + income.longTermCapitalGains,
    Math.max(0, rental.netRentalIncome),
  );
  auditTrail.push(engineRecord(
    'federal.loss_carryovers',
    'loss_carryovers',
    { capitalLossCarryover: facts.capitalLossCarryover, passiveLossCarryover: facts.passiveLossCarryover, nolCarryover: facts.nolCarryover },
    officialRefs,
    ['Capital losses offset capital gains first, then up to the annual ordinary-income limit; passive and NOL carryovers are tracked for future form support.'],
    lossCarryovers as unknown as Record<string, unknown>,
    'valid',
    84,
  ));

  const se = calculateSelfEmploymentTax(income.selfEmploymentIncome, filingStatus, {
    taxYear,
    w2SocialSecurityWages: positive(facts.w2Wages),
    w2MedicareWages: positive(facts.w2Wages),
  });
  auditTrail.push(engineRecord(
    'federal.self_employment_tax',
    'self_employment_tax',
    { selfEmploymentIncome: income.selfEmploymentIncome, w2Wages: facts.w2Wages },
    officialRefs,
    ['Schedule SE uses 92.35% net earnings, Social Security wage base coordination, Medicare tax, and Additional Medicare thresholds.'],
    se as unknown as Record<string, unknown>,
    'valid',
    96,
  ));

  const { taxable, qbi } = calculateFederalTaxableIncome(facts, taxYear, filingStatus, income, se.deductiblePortion, lossCarryovers);
  auditTrail.push(engineRecord(
    'federal.taxable_income',
    'taxable_income',
    { grossIncome: income.grossIncome, adjustments: taxable.adjustments, itemizedDeductions: facts.itemizedDeductions },
    officialRefs,
    ['Gross income minus adjustments equals AGI; AGI minus the larger of standard or itemized deductions equals taxable income before QBI; QBI then reduces taxable income.'],
    taxable as unknown as Record<string, unknown>,
    'valid',
    94,
  ));
  auditTrail.push(engineRecord(
    'federal.qbi',
    'qbi',
    { taxableIncomeBeforeQbi: taxable.taxableIncomeBeforeQbi, selfEmploymentIncome: income.selfEmploymentIncome, passthroughBusinessIncome: facts.passthroughBusinessIncome },
    [reference(taxYear, 'Form 8995, Qualified Business Income Deduction', 'https://www.irs.gov/forms-pubs/about-form-8995')],
    ['QBI deduction equals 20% of qualified business income, subject to taxable-income, SSTB, W-2 wage, UBIA, threshold, and phase-in limits.'],
    qbi as unknown as Record<string, unknown>,
    qbi.warnings.length > 0 ? 'warning' : 'valid',
    qbi.warnings.length > 0 ? 78 : 91,
  ));

  const preferredIncome = Math.max(0, income.longTermCapitalGains + income.qualifiedDividends - lossCarryovers.capitalLossAppliedAgainstGains);
  const capitalGains = calculatePreferredIncomeTax(Math.min(preferredIncome, taxable.taxableIncome), Math.max(0, taxable.taxableIncome - preferredIncome), filingStatus, taxYear);
  const bracketTax = calculateFederalBracketTax(taxable.taxableIncome, preferredIncome, filingStatus, taxYear);
  auditTrail.push(engineRecord(
    'federal.capital_gains',
    'capital_gains',
    { preferredIncome, longTermCapitalGains: income.longTermCapitalGains, qualifiedDividends: income.qualifiedDividends },
    officialRefs,
    ['Long-term capital gains and qualified dividends are stacked above ordinary taxable income and taxed at 0%, 15%, or 20%.'],
    capitalGains as unknown as Record<string, unknown>,
    'valid',
    90,
  ));
  auditTrail.push(engineRecord(
    'federal.brackets',
    'federal_brackets',
    { taxableIncome: taxable.taxableIncome, ordinaryTaxableIncome: bracketTax.ordinaryTaxableIncome },
    rules.sources,
    ['Ordinary taxable income is taxed progressively through annual IRS bracket tables loaded from the federal rule registry.'],
    bracketTax as unknown as Record<string, unknown>,
    'valid',
    98,
  ));

  const credits = calculateFederalCredits(facts, taxYear, filingStatus, taxable.adjustedGrossIncome, income.earnedIncome, income.netInvestmentIncome);
  auditTrail.push(engineRecord(
    'federal.credits',
    'credits',
    { credits: facts.credits, adjustedGrossIncome: taxable.adjustedGrossIncome, earnedIncome: income.earnedIncome },
    officialRefs,
    ['Credits are computed by family, income, education, retirement, energy, health, and explicit override inputs, then split into nonrefundable and refundable groups.'],
    credits as unknown as Record<string, unknown>,
    'valid',
    84,
  ));

  const additionalTaxes = calculateFederalAdditionalTaxes(facts, taxYear, filingStatus, income, bracketTax.regularTaxBeforeCredits, taxable);
  auditTrail.push(engineRecord(
    'federal.additional_medicare',
    'additional_medicare',
    { earnedIncome: income.earnedIncome, threshold: getFederalTaxRules(taxYear).payrollTax.additionalMedicareThresholds[filingStatus] },
    officialRefs,
    ['Additional Medicare Tax equals 0.9% of earned income above the filing-status threshold.'],
    { additionalMedicareTax: additionalTaxes.additionalMedicareTax },
    'valid',
    94,
  ));
  auditTrail.push(engineRecord(
    'federal.niit',
    'niit',
    { netInvestmentIncome: income.netInvestmentIncome, adjustedGrossIncome: taxable.adjustedGrossIncome },
    [reference(taxYear, 'Form 8960, Net Investment Income Tax', 'https://www.irs.gov/forms-pubs/about-form-8960')],
    ['NIIT equals 3.8% of the lesser of net investment income or MAGI above the applicable threshold.'],
    { netInvestmentIncomeTax: additionalTaxes.netInvestmentIncomeTax },
    'valid',
    92,
  ));
  auditTrail.push(engineRecord(
    'federal.amt',
    'amt',
    { taxableIncome: taxable.taxableIncome, amtPreferenceAdjustments: facts.amtPreferenceAdjustments },
    officialRefs,
    ['AMT adds back standard deduction and preference items, subtracts exemption after phaseout, applies 26% and 28% tentative minimum tax rates, then compares to regular tax.'],
    { alternativeMinimumTax: additionalTaxes.alternativeMinimumTax },
    positive(facts.amtPreferenceAdjustments) > 0 ? 'valid' : 'warning',
    positive(facts.amtPreferenceAdjustments) > 0 ? 88 : 76,
  ));

  const incomeTaxAfterCredits = money(
    Math.max(0, bracketTax.regularTaxBeforeCredits + additionalTaxes.alternativeMinimumTax - credits.totalNonRefundableCredits) -
      credits.totalRefundableCredits,
  );
  const federalTax = money(Math.max(0, incomeTaxAfterCredits + additionalTaxes.selfEmploymentTax + additionalTaxes.additionalMedicareTax + additionalTaxes.netInvestmentIncomeTax));
  const forms = mapFederalForms(income, taxable, qbi, facts);
  auditTrail.push(engineRecord(
    'federal.form_mapping',
    'form_mapping',
    { income, taxable, qbi },
    officialRefs,
    ['Calculation modules emit required federal forms and future filing data keys for downstream tax return generation.'],
    forms as unknown as Record<string, unknown>,
    'valid',
    90,
  ));

  const issues = validateFederalCrossForms(income, facts, forms, qbi);
  auditTrail.push(engineRecord(
    'federal.cross_form_validation',
    'cross_form_validation',
    { forms: forms.requiredForms, income, facts },
    officialRefs,
    ['Cross-form checks compare module outputs to required forms and flag missing basis, depreciation, Schedule SE, and impossible values.'],
    { issues },
    issues.some((issue) => issue.severity === 'error') ? 'error' : issues.length > 0 ? 'warning' : 'valid',
    issues.some((issue) => issue.severity === 'error') ? 55 : issues.length > 0 ? 82 : 95,
  ));
  auditTrail.push(engineRecord(
    'federal.audit_trail',
    'audit_trail',
    { recordCount: auditTrail.length },
    officialRefs,
    ['Every calculation step stores inputs, rules, formulas, outputs, validation status, and confidence score.'],
    { recordCount: auditTrail.length + 1 },
    'valid',
    96,
  ));

  const validationStatus: FederalValidationStatus = issues.some((issue) => issue.severity === 'error')
    ? 'error'
    : issues.length > 0 || qbi.warnings.length > 0
      ? 'warning'
      : 'valid';
  const accuracy = buildAccuracyDashboard(auditTrail, issues, input);
  const resultWithoutSurfaces: Omit<FederalTaxIntelligenceResult, 'surfaces'> = {
    taxYear,
    filingStatus,
    originalFilingStatus,
    taxableIncome: taxable.taxableIncome,
    federalTax,
    creditsApplied: credits,
    additionalTaxes: {
      ...additionalTaxes,
      totalAdditionalTaxes: money(additionalTaxes.selfEmploymentTax + additionalTaxes.additionalMedicareTax + additionalTaxes.netInvestmentIncomeTax + additionalTaxes.alternativeMinimumTax),
    },
    effectiveTaxRate: income.grossIncome > 0 ? Number((federalTax / income.grossIncome).toFixed(4)) : 0,
    marginalTaxRate: bracketTax.marginalRate,
    auditTrail,
    income,
    taxableIncomeBreakdown: taxable,
    bracketTax,
    qbi,
    capitalGains,
    crypto: {
      proceeds: positive(facts.cryptoProceeds),
      costBasis: positive(facts.cryptoCostBasis),
      netGainOrLoss: money(cryptoNet),
      taxableEventsDetected: cryptoNet !== 0 || income.cryptoShortTermGains > 0 || income.cryptoLongTermGains > 0 ? ['sell_or_trade'] : [],
      nonTaxableEventsDetected: [],
    },
    rental,
    lossCarryovers,
    forms,
    validation: {
      status: validationStatus,
      issues: [
        ...issues,
        ...qbi.warnings.map((message, index) => ({
          id: `qbi_warning_${index + 1}`,
          severity: 'warning' as const,
          form: 'Form 8995',
          message,
        })),
      ],
    },
    accuracy,
  };

  return {
    ...resultWithoutSurfaces,
    surfaces: buildSurfaces(resultWithoutSurfaces),
  };
}
