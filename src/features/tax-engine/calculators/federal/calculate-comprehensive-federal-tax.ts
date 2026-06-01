import { getFederalTaxRules, type TaxRuleReference } from "@/data/tax";
import { FilingStatus } from "../../constants/federal-brackets";
import { normalizeFilingStatus, type FilingStatusInput } from "../../constants/filing-status";
import { calculateSelfEmploymentTax } from "../self-employment";
import { calculateFederalIncomeTax } from "./calculate-federal-tax";

type ChildCountForEitc = 0 | 1 | 2 | 3;

export interface ComprehensiveFederalTaxInput {
  taxYear?: number;
  filingStatus: FilingStatusInput;
  w2Income?: number;
  overtimeIncome?: number;
  bonusIncome?: number;
  rsuOrdinaryIncome?: number;
  form1099Income?: number;
  selfEmploymentIncome?: number;
  businessProfit?: number;
  passthroughBusinessIncome?: number;
  shortTermCapitalGains?: number;
  longTermCapitalGains?: number;
  qualifiedDividends?: number;
  ordinaryDividends?: number;
  interestIncome?: number;
  rentalIncome?: number;
  otherIncome?: number;
  itemizedDeductions?: number;
  traditional401kContribution?: number;
  traditionalIraContribution?: number;
  sepIraContribution?: number;
  solo401kEmployerContribution?: number;
  qualifyingChildrenUnder17?: number;
  otherDependents?: number;
  eitcQualifyingChildren?: ChildCountForEitc;
  investmentIncomeForEitc?: number;
  otherNonRefundableCredits?: number;
  amtPreferenceAdjustments?: number;
  netInvestmentIncome?: number;
  qualifiedBusinessIncome?: number;
  qbiW2Wages?: number;
  qbiUnadjustedBasisImmediatelyAfterAcquisition?: number;
  isSpecifiedServiceTradeOrBusiness?: boolean;
  allowMarriedSeparateEitc?: boolean;
}

type NormalizedComprehensiveFederalTaxInput = Omit<ComprehensiveFederalTaxInput, "filingStatus"> & {
  filingStatus: FilingStatus;
};

export interface FederalPayrollTaxBreakdown {
  w2SocialSecurityTax: number;
  w2MedicareTax: number;
  w2AdditionalMedicareTax: number;
  selfEmploymentTax: number;
  totalPayrollAndSelfEmploymentTax: number;
}

export interface FederalCreditBreakdown {
  childTaxCreditBeforePhaseout: number;
  childTaxCreditAllowed: number;
  otherDependentCreditAllowed: number;
  earnedIncomeCredit: number;
  otherNonRefundableCredits: number;
  totalNonRefundableCredits: number;
  totalRefundableCredits: number;
}

export interface FederalQbiBreakdown {
  qualifiedBusinessIncome: number;
  taxableIncomeBeforeQbi: number;
  tentativeDeduction: number;
  taxableIncomeLimit: number;
  wageAndBasisLimit: number | null;
  phaseInRatio: number;
  deduction: number;
}

export interface FederalAmtBreakdown {
  alternativeMinimumTaxableIncome: number;
  exemption: number;
  exemptionPhaseoutReduction: number;
  tentativeMinimumTax: number;
  additionalAmt: number;
}

export interface FederalPreferredIncomeTaxBreakdown {
  preferredIncome: number;
  zeroRateAmount: number;
  fifteenRateAmount: number;
  twentyRateAmount: number;
  tax: number;
}

export interface ComprehensiveFederalTaxResult {
  taxYear: number;
  filingStatus: FilingStatus;
  grossIncome: number;
  adjustedGrossIncome: number;
  standardDeduction: number;
  itemizedDeductions: number;
  deductionType: "standard" | "itemized";
  taxableIncomeBeforeQbi: number;
  taxableIncome: number;
  ordinaryTaxableIncome: number;
  regularIncomeTaxBeforeCredits: number;
  federalIncomeTaxAfterCredits: number;
  netInvestmentIncomeTax: number;
  totalFederalTax: number;
  effectiveFederalRate: number;
  marginalFederalRate: number;
  ordinaryIncomeTax: ReturnType<typeof calculateFederalIncomeTax>;
  preferredIncomeTax: FederalPreferredIncomeTaxBreakdown;
  qbi: FederalQbiBreakdown;
  payroll: FederalPayrollTaxBreakdown;
  credits: FederalCreditBreakdown;
  amt: FederalAmtBreakdown;
  retirementAdjustments: {
    traditional401k: number;
    traditionalIra: number;
    sepIra: number;
    solo401kEmployer: number;
    total: number;
  };
  explanations: string[];
  warnings: string[];
  sources: TaxRuleReference[];
}

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

function positive(value: number | undefined): number {
  return Math.max(0, value ?? 0);
}

function calculatePreferredIncomeTax(
  preferredIncome: number,
  ordinaryTaxableIncome: number,
  filingStatus: FilingStatus,
  taxYear: number,
): FederalPreferredIncomeTaxBreakdown {
  const thresholds = getFederalTaxRules(taxYear).capitalGains[filingStatus];
  const zeroRateRoom = Math.max(0, thresholds.zeroRateLimit - ordinaryTaxableIncome);
  const zeroRateAmount = Math.min(preferredIncome, zeroRateRoom);
  const remainingAfterZero = preferredIncome - zeroRateAmount;
  const fifteenRateRoom = Math.max(
    0,
    thresholds.fifteenRateLimit - Math.max(ordinaryTaxableIncome, thresholds.zeroRateLimit),
  );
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

function calculateRetirementAdjustments(
  input: NormalizedComprehensiveFederalTaxInput,
  netSelfEmploymentIncome: number,
): ComprehensiveFederalTaxResult["retirementAdjustments"] {
  const limits = getFederalTaxRules(input.taxYear).retirement;
  const traditional401k = Math.min(positive(input.traditional401kContribution), limits.elective401kLimit);
  const traditionalIra = Math.min(positive(input.traditionalIraContribution), limits.iraLimit);
  const selfEmployedPlanBase = Math.max(0, netSelfEmploymentIncome);
  const sepIra = Math.min(
    positive(input.sepIraContribution),
    limits.sepDefinedContributionLimit,
    selfEmployedPlanBase * 0.2,
  );
  const solo401kEmployer = Math.min(
    positive(input.solo401kEmployerContribution),
    Math.max(0, limits.sepDefinedContributionLimit - traditional401k),
    selfEmployedPlanBase * 0.2,
  );

  return {
    traditional401k: money(traditional401k),
    traditionalIra: money(traditionalIra),
    sepIra: money(sepIra),
    solo401kEmployer: money(solo401kEmployer),
    total: money(traditional401k + traditionalIra + sepIra + solo401kEmployer),
  };
}

function calculateQbiDeduction(
  input: NormalizedComprehensiveFederalTaxInput,
  taxableIncomeBeforeQbi: number,
  netSelfEmploymentIncome: number,
  seDeductiblePortion: number,
  preferredIncome: number,
  warnings: string[],
): FederalQbiBreakdown {
  const rules = getFederalTaxRules(input.taxYear).qbi;
  const filingStatus = input.filingStatus;
  const qbi = Math.max(
    0,
    input.qualifiedBusinessIncome ?? netSelfEmploymentIncome - seDeductiblePortion,
  );

  if (qbi <= 0 || taxableIncomeBeforeQbi <= 0) {
    return {
      qualifiedBusinessIncome: 0,
      taxableIncomeBeforeQbi: money(taxableIncomeBeforeQbi),
      tentativeDeduction: 0,
      taxableIncomeLimit: 0,
      wageAndBasisLimit: null,
      phaseInRatio: 0,
      deduction: 0,
    };
  }

  const tentativeDeduction = qbi * rules.deductionRate;
  const taxableIncomeLimit = Math.max(0, taxableIncomeBeforeQbi - preferredIncome) * rules.deductionRate;
  const threshold = rules.threshold[filingStatus];
  const phaseInEnd = rules.phaseInEnd[filingStatus];
  const w2Wages = positive(input.qbiW2Wages);
  const ubia = positive(input.qbiUnadjustedBasisImmediatelyAfterAcquisition);
  const wageAndBasisLimit = Math.max(w2Wages * 0.5, w2Wages * 0.25 + ubia * 0.025);

  let phaseInRatio = 0;
  let qbiDeductionBeforeTaxableIncomeLimit = tentativeDeduction;

  if (taxableIncomeBeforeQbi > threshold) {
    phaseInRatio = Math.min(1, (taxableIncomeBeforeQbi - threshold) / (phaseInEnd - threshold));

    if (w2Wages === 0 && ubia === 0) {
      warnings.push(
        "QBI income is above the statutory threshold without W-2 wage or UBIA inputs; Taxlyo applied the conservative wage/basis limit.",
      );
    }

    if (input.isSpecifiedServiceTradeOrBusiness) {
      const applicablePercentage = Math.max(0, 1 - phaseInRatio);
      qbiDeductionBeforeTaxableIncomeLimit = Math.min(
        tentativeDeduction * applicablePercentage,
        wageAndBasisLimit * applicablePercentage,
      );
    } else {
      const excessOverWageLimit = Math.max(0, tentativeDeduction - wageAndBasisLimit);
      qbiDeductionBeforeTaxableIncomeLimit =
        tentativeDeduction - excessOverWageLimit * phaseInRatio;
    }
  }

  const deduction = Math.min(qbiDeductionBeforeTaxableIncomeLimit, taxableIncomeLimit);

  return {
    qualifiedBusinessIncome: money(qbi),
    taxableIncomeBeforeQbi: money(taxableIncomeBeforeQbi),
    tentativeDeduction: money(tentativeDeduction),
    taxableIncomeLimit: money(taxableIncomeLimit),
    wageAndBasisLimit: taxableIncomeBeforeQbi > threshold ? money(wageAndBasisLimit) : null,
    phaseInRatio: Number(phaseInRatio.toFixed(4)),
    deduction: money(Math.max(0, deduction)),
  };
}

function calculateCredits(
  input: NormalizedComprehensiveFederalTaxInput,
  adjustedGrossIncome: number,
  earnedIncome: number,
): FederalCreditBreakdown {
  const rules = getFederalTaxRules(input.taxYear);
  const ctcRules = rules.childTaxCredit;
  const childCount = Math.max(0, input.qualifyingChildrenUnder17 ?? 0);
  const otherDependents = Math.max(0, input.otherDependents ?? 0);
  const childTaxCreditBeforePhaseout = childCount * ctcRules.amountPerQualifyingChild;
  const otherDependentCreditBeforePhaseout = otherDependents * ctcRules.otherDependentCredit;
  const phaseoutStart = ctcRules.phaseoutStart[input.filingStatus];
  const totalDependentCreditBeforePhaseout =
    childTaxCreditBeforePhaseout + otherDependentCreditBeforePhaseout;
  const phaseoutAmount =
    adjustedGrossIncome > phaseoutStart
      ? Math.ceil((adjustedGrossIncome - phaseoutStart) / 1000) * ctcRules.phaseoutRatePerThousand
      : 0;
  const dependentCreditAfterPhaseout = Math.max(
    0,
    totalDependentCreditBeforePhaseout - phaseoutAmount,
  );
  const childShare =
    totalDependentCreditBeforePhaseout > 0
      ? childTaxCreditBeforePhaseout / totalDependentCreditBeforePhaseout
      : 0;
  const childTaxCreditAllowed = dependentCreditAfterPhaseout * childShare;
  const otherDependentCreditAllowed = dependentCreditAfterPhaseout - childTaxCreditAllowed;

  const eitcRules = rules.earnedIncomeCredit;
  const eitcChildren = Math.min(3, Math.max(0, input.eitcQualifyingChildren ?? 0)) as ChildCountForEitc;
  const eitcBand = eitcRules.bandsByChildren[eitcChildren];
  const investmentIncome = positive(input.investmentIncomeForEitc);
  const eitcFilingGroup = input.filingStatus === "married_jointly" ? "married_jointly" : "other";
  let earnedIncomeCredit = 0;

  if (
    investmentIncome <= eitcRules.investmentIncomeLimit &&
    (input.filingStatus !== "married_separately" || input.allowMarriedSeparateEitc)
  ) {
    const phaseInRate = eitcBand.maximumCredit / eitcBand.earnedIncomeAmount;
    const creditBeforePhaseout = Math.min(eitcBand.maximumCredit, earnedIncome * phaseInRate);
    const phaseoutIncome = Math.max(earnedIncome, adjustedGrossIncome);
    if (phaseoutIncome <= eitcBand.phaseoutStart[eitcFilingGroup]) {
      earnedIncomeCredit = creditBeforePhaseout;
    } else if (phaseoutIncome < eitcBand.phaseoutEnd[eitcFilingGroup]) {
      const phaseoutRatio =
        (phaseoutIncome - eitcBand.phaseoutStart[eitcFilingGroup]) /
        (eitcBand.phaseoutEnd[eitcFilingGroup] - eitcBand.phaseoutStart[eitcFilingGroup]);
      earnedIncomeCredit = creditBeforePhaseout - eitcBand.maximumCredit * phaseoutRatio;
    }
  }

  const otherNonRefundableCredits = positive(input.otherNonRefundableCredits);
  const totalNonRefundableCredits = childTaxCreditAllowed + otherDependentCreditAllowed + otherNonRefundableCredits;

  return {
    childTaxCreditBeforePhaseout: money(childTaxCreditBeforePhaseout),
    childTaxCreditAllowed: money(childTaxCreditAllowed),
    otherDependentCreditAllowed: money(otherDependentCreditAllowed),
    earnedIncomeCredit: money(Math.max(0, earnedIncomeCredit)),
    otherNonRefundableCredits: money(otherNonRefundableCredits),
    totalNonRefundableCredits: money(totalNonRefundableCredits),
    totalRefundableCredits: money(Math.max(0, earnedIncomeCredit)),
  };
}

function calculateAmt(
  input: NormalizedComprehensiveFederalTaxInput,
  taxableIncome: number,
  deductionType: "standard" | "itemized",
  appliedDeduction: number,
  regularIncomeTaxBeforeCredits: number,
): FederalAmtBreakdown {
  const rules = getFederalTaxRules(input.taxYear).amt;
  const standardDeductionAddBack = deductionType === "standard" ? appliedDeduction : 0;
  const alternativeMinimumTaxableIncome = Math.max(
    0,
    taxableIncome + standardDeductionAddBack + positive(input.amtPreferenceAdjustments),
  );
  const phaseoutReduction = Math.min(
    rules.exemption[input.filingStatus],
    Math.max(0, alternativeMinimumTaxableIncome - rules.phaseoutStart[input.filingStatus]) * 0.25,
  );
  const exemption = Math.max(0, rules.exemption[input.filingStatus] - phaseoutReduction);
  const amtBase = Math.max(0, alternativeMinimumTaxableIncome - exemption);
  const twentyEightThreshold = rules.twentyEightPercentThreshold[input.filingStatus];
  const tentativeMinimumTax = money(
    Math.min(amtBase, twentyEightThreshold) * 0.26 +
      Math.max(0, amtBase - twentyEightThreshold) * 0.28,
  );

  return {
    alternativeMinimumTaxableIncome: money(alternativeMinimumTaxableIncome),
    exemption: money(exemption),
    exemptionPhaseoutReduction: money(phaseoutReduction),
    tentativeMinimumTax,
    additionalAmt: money(Math.max(0, tentativeMinimumTax - regularIncomeTaxBeforeCredits)),
  };
}

export function calculateComprehensiveFederalTax(
  rawInput: ComprehensiveFederalTaxInput,
): ComprehensiveFederalTaxResult {
  const input: NormalizedComprehensiveFederalTaxInput = {
    ...rawInput,
    filingStatus: normalizeFilingStatus(rawInput.filingStatus),
  };
  const taxYear = input.taxYear ?? 2026;
  const rules = getFederalTaxRules(taxYear);
  const warnings: string[] = [];
  const w2Income =
    positive(input.w2Income) +
    positive(input.overtimeIncome) +
    positive(input.bonusIncome) +
    positive(input.rsuOrdinaryIncome);
  const selfEmploymentIncome =
    positive(input.form1099Income) +
    positive(input.selfEmploymentIncome) +
    positive(input.businessProfit);
  const passthroughBusinessIncome = positive(input.passthroughBusinessIncome);
  const shortTermCapitalGains = positive(input.shortTermCapitalGains);
  const longTermCapitalGains = positive(input.longTermCapitalGains);
  const qualifiedDividends = positive(input.qualifiedDividends);
  const ordinaryDividends = positive(input.ordinaryDividends);
  const interestIncome = positive(input.interestIncome);
  const rentalIncome = positive(input.rentalIncome);
  const otherIncome = positive(input.otherIncome);
  const preferredIncome = longTermCapitalGains + qualifiedDividends;
  const earnedIncome = w2Income + selfEmploymentIncome;
  const grossIncome =
    w2Income +
    selfEmploymentIncome +
    passthroughBusinessIncome +
    shortTermCapitalGains +
    longTermCapitalGains +
    qualifiedDividends +
    ordinaryDividends +
    interestIncome +
    rentalIncome +
    otherIncome;

  const seTax = calculateSelfEmploymentTax(selfEmploymentIncome, input.filingStatus, {
    taxYear,
    w2SocialSecurityWages: w2Income,
    w2MedicareWages: w2Income,
  });
  const payrollRules = rules.payrollTax;
  const w2SocialSecurityTax = Math.min(w2Income, payrollRules.socialSecurityWageBase) *
    payrollRules.socialSecurityEmployeeRate;
  const w2MedicareTax = w2Income * payrollRules.medicareEmployeeRate;
  const additionalMedicareBase = Math.max(
    0,
    w2Income - payrollRules.additionalMedicareThresholds[input.filingStatus],
  );
  const w2AdditionalMedicareTax = additionalMedicareBase * payrollRules.additionalMedicareRate;

  const retirementAdjustments = calculateRetirementAdjustments(input, selfEmploymentIncome);
  const adjustedGrossIncome = Math.max(
    0,
    grossIncome - seTax.deductiblePortion - retirementAdjustments.total,
  );
  const itemizedDeductions = positive(input.itemizedDeductions);
  const standardDeduction = rules.standardDeductions[input.filingStatus];
  const deductionType = itemizedDeductions > standardDeduction ? "itemized" : "standard";
  const appliedDeduction = deductionType === "itemized" ? itemizedDeductions : standardDeduction;
  const taxableIncomeBeforeQbi = Math.max(0, adjustedGrossIncome - appliedDeduction);
  const qbi = calculateQbiDeduction(
    input,
    taxableIncomeBeforeQbi,
    selfEmploymentIncome + passthroughBusinessIncome,
    seTax.deductiblePortion,
    preferredIncome,
    warnings,
  );
  const taxableIncome = Math.max(0, taxableIncomeBeforeQbi - qbi.deduction);
  const ordinaryTaxableIncome = Math.max(0, taxableIncome - preferredIncome);
  const ordinaryIncomeTax = calculateFederalIncomeTax(ordinaryTaxableIncome, input.filingStatus, taxYear);
  const preferredIncomeTax = calculatePreferredIncomeTax(
    Math.min(preferredIncome, taxableIncome),
    ordinaryTaxableIncome,
    input.filingStatus,
    taxYear,
  );
  const regularIncomeTaxBeforeCredits = money(ordinaryIncomeTax.grossTax + preferredIncomeTax.tax);
  const credits = calculateCredits(input, adjustedGrossIncome, earnedIncome);
  const amt = calculateAmt(
    input,
    taxableIncome,
    deductionType,
    appliedDeduction,
    regularIncomeTaxBeforeCredits,
  );
  const federalIncomeTaxAfterCredits = money(
    Math.max(0, regularIncomeTaxBeforeCredits + amt.additionalAmt - credits.totalNonRefundableCredits) -
      credits.totalRefundableCredits,
  );
  const netInvestmentIncome = input.netInvestmentIncome ?? (
    interestIncome + ordinaryDividends + qualifiedDividends + longTermCapitalGains + shortTermCapitalGains + rentalIncome
  );
  const niitBase = Math.min(
    Math.max(0, netInvestmentIncome),
    Math.max(0, adjustedGrossIncome - payrollRules.additionalMedicareThresholds[input.filingStatus]),
  );
  const netInvestmentIncomeTax = money(niitBase * 0.038);
  const payroll: FederalPayrollTaxBreakdown = {
    w2SocialSecurityTax: money(w2SocialSecurityTax),
    w2MedicareTax: money(w2MedicareTax),
    w2AdditionalMedicareTax: money(w2AdditionalMedicareTax),
    selfEmploymentTax: seTax.totalSelfEmploymentTax,
    totalPayrollAndSelfEmploymentTax: money(
      w2SocialSecurityTax +
        w2MedicareTax +
        w2AdditionalMedicareTax +
        seTax.totalSelfEmploymentTax,
    ),
  };
  const totalFederalTax = money(
    federalIncomeTaxAfterCredits + payroll.totalPayrollAndSelfEmploymentTax + netInvestmentIncomeTax,
  );
  const marginalFederalRate = calculateFederalIncomeTax(
    Math.max(1, ordinaryTaxableIncome),
    input.filingStatus,
    taxYear,
  ).marginalRate;

  if (preferredIncome > 0 && positive(input.amtPreferenceAdjustments) === 0) {
    warnings.push(
      "AMT preferential-rate recomputation for long-term capital gains and qualified dividends is modeled at the ordinary tentative minimum tax level; provide AMT preference adjustments for full form-level precision.",
    );
  }

  return {
    taxYear,
    filingStatus: input.filingStatus,
    grossIncome: money(grossIncome),
    adjustedGrossIncome: money(adjustedGrossIncome),
    standardDeduction: money(standardDeduction),
    itemizedDeductions: money(itemizedDeductions),
    deductionType,
    taxableIncomeBeforeQbi: money(taxableIncomeBeforeQbi),
    taxableIncome: money(taxableIncome),
    ordinaryTaxableIncome: money(ordinaryTaxableIncome),
    regularIncomeTaxBeforeCredits,
    federalIncomeTaxAfterCredits,
    netInvestmentIncomeTax,
    totalFederalTax,
    effectiveFederalRate: grossIncome > 0 ? Number((totalFederalTax / grossIncome).toFixed(4)) : 0,
    marginalFederalRate,
    ordinaryIncomeTax,
    preferredIncomeTax,
    qbi,
    payroll,
    credits,
    amt,
    retirementAdjustments,
    explanations: [
      "Federal ordinary income tax is computed through the IRS progressive bracket table for the selected tax year.",
      "Long-term capital gains and qualified dividends are stacked on top of ordinary taxable income and taxed at 0%, 15%, or 20%.",
      "Self-employment tax uses 92.35% net earnings, the annual Social Security wage base, and Additional Medicare thresholds.",
      "QBI uses the section 199A 20% deduction, taxable-income limit, and W-2 wage/UBIA phase-in mechanics when income exceeds the threshold.",
    ],
    warnings,
    sources: rules.sources,
  };
}
