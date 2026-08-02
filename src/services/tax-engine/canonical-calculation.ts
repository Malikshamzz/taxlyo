import {
  detectTaxpayerScenarios,
  discoverDeductions,
  runFederalTaxIntelligence,
  runStateIntelligence,
  runValidationAuditConfidence,
  type DeductionDiscoverySummary,
  type FederalTaxIntelligenceResult,
  type ScenarioDetectionProfile,
  type ScenarioDetectionSummary,
  type StateIntelligenceSummary,
  type ValidationAuditConfidenceSummary,
} from "@/engines";
import type {
  IncomeSource,
  IncomeType,
  InvestmentAccount,
  TaxIntelligenceProfile,
} from "@/types/profile.types";

/**
 * A result can be numerically calculated before it is safe to present as a
 * taxpayer estimate.  Keep that distinction explicit at the boundary used by
 * every user-facing surface.
 */
export type TaxCalculationAvailability = "ready" | "review_required" | "blocked";

export type TaxCalculationIssueCode =
  | "tax_year_not_supported"
  | "filing_status_missing"
  | "primary_residency_missing"
  | "income_missing"
  | "business_profile_missing"
  | "business_loss_requires_review"
  | "business_deduction_review_required"
  | "entity_return_required"
  | "income_treatment_missing"
  | "capital_asset_detail_missing"
  | "crypto_detail_missing"
  | "rental_basis_missing"
  | "hsa_contribution_review_required"
  | "retirement_contribution_review_required"
  | "above_line_adjustment_review_required"
  | "schedule_1a_screening_missing"
  | "schedule_1a_review_required"
  | "state_income_allocation_review_required"
  | "multi_state_review_required"
  | "itemized_deduction_review_required"
  | "dependent_credit_review_required"
  | "retirement_distribution_review_required"
  | "pass_through_allocation_review_required"
  | "foreign_income_review_required"
  | "gambling_loss_review_required"
  | "rental_profile_missing"
  | "payment_data_incomplete"
  | "federal_validation_error"
  | "return_validation_blocked";

export interface TaxCalculationIssue {
  code: TaxCalculationIssueCode;
  severity: "blocking" | "review";
  fieldPath?: string;
  message: string;
  nextAction: string;
}

export interface TaxCalculationReadiness {
  availability: TaxCalculationAvailability;
  issues: TaxCalculationIssue[];
  canShowTaxLiability: boolean;
  canShowBalanceDue: boolean;
}

export interface CanonicalTaxCalculation {
  profile: TaxIntelligenceProfile;
  scenarios: ScenarioDetectionSummary;
  deductions: DeductionDiscoverySummary;
  federal: FederalTaxIntelligenceResult;
  states: StateIntelligenceSummary;
  validation: ValidationAuditConfidenceSummary;
  readiness: TaxCalculationReadiness;
}

const CAPITAL_ASSET_TYPES = new Set<IncomeType>(["stock_gains", "stock_losses"]);

const RETIREMENT_CONTRIBUTION_ACCOUNT_TYPES = new Set<InvestmentAccount["accountType"]>([
  "traditional_ira",
  "sep_ira",
  "solo_401k",
  "simple_ira",
]);

function metadataString(source: IncomeSource, key: string): string | null {
  const value = source.metadata[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function metadataBoolean(source: IncomeSource, key: string): boolean | null {
  const value = source.metadata[key];
  return typeof value === "boolean" ? value : null;
}

function isBusinessIncomeSource(source: IncomeSource): boolean {
  if (source.incomeType === "1099_nec" || source.incomeType === "self_employment") {
    return true;
  }

  if (source.incomeType === "1099_k") {
    return metadataBoolean(source, "isBusinessActivity") === true;
  }

  return (source.incomeType === "1099_misc" || source.incomeType === "other")
    && metadataString(source, "taxTreatment") === "business";
}

function hasPrimaryResidency(profile: TaxIntelligenceProfile): boolean {
  return profile.stateResidency.periods.some((period) => period.isPrimary || period.isDomicile);
}

function hasBusinessProfile(profile: TaxIntelligenceProfile): boolean {
  return profile.business.businesses.length > 0;
}

function businessReceiptsCents(profile: TaxIntelligenceProfile): number {
  return profile.income.sources
    .filter(isBusinessIncomeSource)
    .reduce((total, source) => total + source.amountCents, 0);
}

function businessExpensesCents(profile: TaxIntelligenceProfile): number {
  const preferences = profile.deductions?.preferences;
  if (!preferences) return 0;

  return (
    preferences.homeOfficeDeductionCents +
    preferences.vehicleDeductionCents +
    preferences.travelDeductionCents +
    preferences.equipmentDeductionCents +
    preferences.otherBusinessDeductionCents
  );
}

function itemizedDeductionCents(profile: TaxIntelligenceProfile): number {
  const preferences = profile.deductions?.preferences;
  if (!preferences) return 0;

  return (
    preferences.mortgageInterestCents +
    preferences.stateLocalTaxesCents +
    preferences.propertyTaxesCents +
    preferences.charitableCashCents +
    preferences.charitableNoncashCents +
    preferences.medicalExpensesCents
  );
}

function deductionMetadataString(profile: TaxIntelligenceProfile, key: string): string | null {
  const value = profile.deductions?.preferences?.metadata[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function hsaContributionCents(profile: TaxIntelligenceProfile): {
  declared: number;
  accountReported: number;
} {
  const declared = profile.deductions?.preferences?.hsaContributionCents ?? 0;
  const accountReported = profile.investments.accounts
    .filter((account) => account.accountType === "hsa")
    .reduce((total, account) => total + Math.max(0, account.annualContributionCents), 0);

  return { declared, accountReported };
}

function hasStateSourceNetIncomeBoundary(profile: TaxIntelligenceProfile): boolean {
  const hasBusinessExpenses = businessExpensesCents(profile) > 0;
  const hasRentalExpenses = profile.rentals.properties.some((property) =>
    [
      property.mortgageInterestCents,
      property.propertyTaxCents,
      property.insuranceCents,
      property.repairsMaintenanceCents,
      property.hoaFeesCents,
      property.managementFeesCents,
      property.utilitiesCents,
      property.otherExpensesCents,
      property.accumulatedDepreciationCents,
    ].some((amount) => amount > 0),
  );

  return hasBusinessExpenses || hasRentalExpenses;
}

function needsCapitalAssetDetail(source: IncomeSource): boolean {
  const holdingPeriod = metadataString(source, "holdingPeriod");
  const proceeds = source.metadata.proceedsCents;
  const costBasis = source.metadata.costBasisCents;
  const hasProceeds = typeof proceeds === "number" && Number.isFinite(proceeds) && proceeds >= 0;
  const hasCostBasis = typeof costBasis === "number" && Number.isFinite(costBasis) && costBasis >= 0;

  return !(["short_term", "long_term"] as const).includes(holdingPeriod as "short_term" | "long_term") || !hasProceeds || !hasCostBasis;
}

/**
 * Detects missing legal facts before a dashboard converts a calculation into a
 * taxpayer-facing claim.  This is deliberately conservative: a missing fact
 * produces a concrete action instead of a fabricated tax amount.
 */
export function assessTaxCalculationReadiness(
  profile: TaxIntelligenceProfile,
  validation?: ValidationAuditConfidenceSummary,
  federal?: FederalTaxIntelligenceResult,
): TaxCalculationReadiness {
  const issues: TaxCalculationIssue[] = [];
  const add = (issue: TaxCalculationIssue) => issues.push(issue);

  if (profile.taxYear !== 2026) {
    add({
      code: "tax_year_not_supported",
      severity: "blocking",
      fieldPath: "taxYear",
      message: `Tax year ${profile.taxYear} is not in the verified 2026 calculation release.`,
      nextAction: "Select the supported tax year or wait for its IRS-rule release.",
    });
  }

  if (!profile.filing?.filingStatus) {
    add({
      code: "filing_status_missing",
      severity: "blocking",
      fieldPath: "filing.filingStatus",
      message: "A filing status is required before federal tax can be calculated.",
      nextAction: "Complete filing status and household details.",
    });
  }

  if (!hasPrimaryResidency(profile)) {
    add({
      code: "primary_residency_missing",
      severity: "blocking",
      fieldPath: "stateResidency.periods",
      message: "A primary state residency period is required before state tax can be calculated.",
      nextAction: "Add your primary state and residency dates.",
    });
  }

  if (profile.income.sources.length === 0) {
    add({
      code: "income_missing",
      severity: "blocking",
      fieldPath: "income.sources",
      message: "At least one income source is required before tax can be calculated.",
      nextAction: "Add your W-2, freelance, creator, investment, or other income source.",
    });
  }

  const businessSources = profile.income.sources.filter(isBusinessIncomeSource);
  if (businessSources.length > 0 && !hasBusinessProfile(profile)) {
    add({
      code: "business_profile_missing",
      severity: "blocking",
      fieldPath: "business.businesses",
      message: "Freelance or creator income needs a business profile to determine Schedule C, QBI, and state treatment.",
      nextAction: "Add a business profile and choose its tax classification.",
    });
  }

  if (businessReceiptsCents(profile) > 0 && businessExpensesCents(profile) >= businessReceiptsCents(profile)) {
    add({
      code: "business_loss_requires_review",
      severity: "blocking",
      fieldPath: "deductions.preferences",
      message: "Business expenses equal or exceed business receipts. Loss, at-risk, passive-activity, and carryforward treatment needs review.",
      nextAction: "Confirm Schedule C expenses and complete the loss/carryforward questions.",
    });
  }

  if (businessExpensesCents(profile) > 0) {
    add({
      code: "business_deduction_review_required",
      severity: "blocking",
      fieldPath: "deductions.preferences",
      message: "Business deductions are entered as totals, but the current profile does not yet contain the eligibility, method, substantiation, and limitation facts needed to treat every dollar as currently deductible.",
      nextAction: "Complete the business-expense evidence and method questions before using a tax-liability amount.",
    });
  }

  for (const business of profile.business.businesses) {
    if (["s_corp", "c_corp", "partnership"].includes(business.taxClassification)) {
      add({
        code: "entity_return_required",
        severity: "blocking",
        fieldPath: "business.businesses",
        message: `${business.taxClassification.replace(/_/g, " ")} activity requires entity-return and owner-allocation facts that are not yet collected.`,
        nextAction: "Complete entity financial statements, K-1/payroll facts, and owner allocation details.",
      });
      break;
    }
  }

  const hsaContributions = hsaContributionCents(profile);
  if (hsaContributions.declared > 0 || hsaContributions.accountReported > 0) {
    const conflict = hsaContributions.declared > 0
      && hsaContributions.accountReported > 0
      && hsaContributions.declared !== hsaContributions.accountReported;
    add({
      code: "hsa_contribution_review_required",
      severity: "blocking",
      fieldPath: "deductions.preferences.hsaContributionCents",
      message: conflict
        ? "HSA contributions are reported in both deductions and an investment account with different amounts. They must be reconciled before a deduction is applied."
        : "HSA deductions require HDHP coverage, eligible-month, employer/payroll, and contribution-limit facts that are not yet collected.",
      nextAction: "Confirm HDHP coverage months, employer/payroll contributions, and your out-of-pocket HSA contribution before using a tax-liability amount.",
    });
  }

  const retirementContributionAccounts = profile.investments.accounts.filter((account) =>
    RETIREMENT_CONTRIBUTION_ACCOUNT_TYPES.has(account.accountType)
    && account.contributionType !== "rollover"
    && account.annualContributionCents > 0,
  );
  if (retirementContributionAccounts.length > 0) {
    add({
      code: "retirement_contribution_review_required",
      severity: "blocking",
      fieldPath: "investments.accounts",
      message: "Traditional IRA, SEP IRA, SIMPLE IRA, or Solo 401(k) contributions require plan, compensation, coverage, and limit facts before they can reduce AGI or QBI.",
      nextAction: "Complete the retirement-plan contribution details and confirm eligibility before using a tax-liability amount.",
    });
  }

  const preferences = profile.deductions?.preferences;
  if ((preferences?.studentLoanInterestCents ?? 0) > 0 || (preferences?.educatorExpensesCents ?? 0) > 0) {
    add({
      code: "above_line_adjustment_review_required",
      severity: "blocking",
      fieldPath: "deductions.preferences",
      message: "Student-loan interest and educator expenses need statutory caps, income phaseout, and eligibility facts before they are treated as above-the-line deductions.",
      nextAction: "Confirm the qualifying expense, MAGI phaseout facts, and statutory limits before using a tax-liability amount.",
    });
  }

  const schedule1AStatus = deductionMetadataString(profile, "schedule1AStatus");
  if (schedule1AStatus !== "none" && schedule1AStatus !== "possible") {
    add({
      code: "schedule_1a_screening_missing",
      severity: "blocking",
      fieldPath: "deductions.preferences.metadata.schedule1AStatus",
      message: "The required Schedule 1-A screen for qualified tips, overtime, vehicle-loan interest, and the senior deduction has not been completed.",
      nextAction: "Complete the Schedule 1-A screening in Deductions before using a tax-liability amount.",
    });
  } else if (schedule1AStatus === "possible") {
    add({
      code: "schedule_1a_review_required",
      severity: "blocking",
      fieldPath: "deductions.preferences.metadata.schedule1AStatus",
      message: "You indicated a possible Schedule 1-A deduction. Eligibility, reported amounts, MAGI phaseouts, and required identifiers must be verified before it is calculated.",
      nextAction: "Provide the Schedule 1-A facts and supporting tax-document details before using a tax-liability amount.",
    });
  }

  for (const source of profile.income.sources) {
    if (source.incomeType === "retirement_distribution") {
      add({
        code: "retirement_distribution_review_required",
        severity: "blocking",
        fieldPath: `income.sources.${source.id}`,
        message: "A retirement distribution requires its taxable amount, distribution code, basis, age, rollover, and withholding facts before it can be used in an exact federal liability.",
        nextAction: "Enter the Form 1099-R taxable amount, distribution code, rollover/basis information, and withholding details.",
      });
    }

    if (["partnership_k1", "s_corp_k1", "trust_k1"].includes(source.incomeType)) {
      add({
        code: "pass_through_allocation_review_required",
        severity: "blocking",
        fieldPath: `income.sources.${source.id}`,
        message: "K-1 income cannot be treated as a single pass-through amount without separately stated items, basis, passive status, QBI, and state-allocation facts.",
        nextAction: "Import or enter the complete K-1 allocation and associated basis, passive-activity, QBI, and state information.",
      });
    }

    if (source.incomeType === "foreign_income") {
      add({
        code: "foreign_income_review_required",
        severity: "blocking",
        fieldPath: `income.sources.${source.id}`,
        message: "Foreign income can require foreign-earned-income exclusion, foreign-tax-credit, treaty, source, and residency facts that are not yet collected.",
        nextAction: "Complete foreign-income, foreign-tax, residency, and treaty questions before using a tax-liability amount.",
      });
    }

    if (source.incomeType === "gambling") {
      add({
        code: "gambling_loss_review_required",
        severity: "blocking",
        fieldPath: `income.sources.${source.id}`,
        message: "Gambling winnings and potential losses require session records, itemized-deduction treatment, and jurisdiction facts before a liability can be calculated accurately.",
        nextAction: "Add gambling session records, losses, state source information, and itemized-deduction support.",
      });
    }

    if (source.incomeType === "rental" && profile.rentals.properties.length === 0) {
      add({
        code: "rental_profile_missing",
        severity: "blocking",
        fieldPath: "rentals.properties",
        message: "Rental income was entered without a rental-property profile, so expenses, basis, depreciation, personal use, and passive-loss treatment are unknown.",
        nextAction: "Add the rental property and its basis, placed-in-service, expense, and personal-use facts.",
      });
    }

    if (source.incomeType === "1099_misc" || source.incomeType === "other") {
      if (!metadataString(source, "taxTreatment")) {
        add({
          code: "income_treatment_missing",
          severity: "blocking",
          fieldPath: `income.sources.${source.id}.metadata.taxTreatment`,
          message: `${source.incomeType === "1099_misc" ? "1099-MISC" : "Other"} income requires a tax treatment; it must not be assumed to be self-employment income.`,
          nextAction: "Choose whether this income is business, rental, royalty, prize, interest, or another reported category.",
        });
      }
    }

    if (source.incomeType === "1099_k" && metadataBoolean(source, "isBusinessActivity") === null) {
      add({
        code: "income_treatment_missing",
        severity: "blocking",
        fieldPath: `income.sources.${source.id}.metadata.isBusinessActivity`,
        message: "1099-K income requires confirmation of whether it came from a business activity.",
        nextAction: "Confirm whether the 1099-K amount belongs to your business and whether it duplicates another source.",
      });
    }

    if (CAPITAL_ASSET_TYPES.has(source.incomeType) && needsCapitalAssetDetail(source)) {
      add({
        code: "capital_asset_detail_missing",
        severity: "blocking",
        fieldPath: `income.sources.${source.id}.metadata`,
        message: "Capital gain/loss entries require holding period, proceeds, and cost basis; a single net amount is not enough for a filing-accurate result.",
        nextAction: "Add sale proceeds, cost basis, acquisition/sale dates, and any wash-sale adjustment.",
      });
    }

    if (source.incomeType === "crypto") {
      const costBasis = source.metadata.costBasisCents;
      const holdingPeriod = metadataString(source, "holdingPeriod");
      if (!(typeof costBasis === "number" && Number.isFinite(costBasis) && costBasis >= 0) || !holdingPeriod) {
        add({
          code: "crypto_detail_missing",
          severity: "blocking",
          fieldPath: `income.sources.${source.id}.metadata`,
          message: "Digital-asset activity requires transaction-level cost basis and holding-period data.",
          nextAction: "Import or enter transaction lots, fees, dates, proceeds, basis, and transfers.",
        });
      }
    }
  }

  for (const rental of profile.rentals.properties) {
    if (!rental.acquisitionDate || rental.acquisitionCostCents === null || rental.landValueCents === null || !rental.depreciationStartDate) {
      add({
        code: "rental_basis_missing",
        severity: "blocking",
        fieldPath: `rentals.properties.${rental.id}`,
        message: "Rental activity requires acquisition, land-value, placed-in-service, and depreciation facts.",
        nextAction: "Complete rental basis and depreciation information before using a tax estimate.",
      });
      break;
    }
  }

  if (profile.stateResidency.periods.length > 1) {
    add({
      code: "multi_state_review_required",
      severity: "blocking",
      fieldPath: "stateResidency.periods",
      message: "Multiple state periods require allocation and credit-for-taxes-paid review.",
      nextAction: "Confirm each state's dates, source income, reciprocity, and allocation percentages.",
    });
  }

  if (hasStateSourceNetIncomeBoundary(profile)) {
    add({
      code: "state_income_allocation_review_required",
      severity: "blocking",
      fieldPath: "stateResidency.periods",
      message: "Business or rental expenses require source-state net-income allocation. Gross receipts cannot be used as an exact state-tax base.",
      nextAction: "Allocate net business or rental income, deductions, depreciation, and credits by state before using a tax-liability amount.",
    });
  }

  if (itemizedDeductionCents(profile) > 0) {
    add({
      code: "itemized_deduction_review_required",
      severity: "blocking",
      fieldPath: "deductions.preferences",
      message: "Itemized deductions are present, but the current release does not yet collect every fact needed for an exact itemized-deduction calculation.",
      nextAction: "Review itemized deduction categories, limits, substantiation, and phaseout facts before using a tax-liability amount.",
    });
  }

  if (profile.household.members.some((member) => member.isDependent)) {
    add({
      code: "dependent_credit_review_required",
      severity: "blocking",
      fieldPath: "household.members",
      message: "Dependent-related credits require support, residency, relationship, taxpayer-identification, and custody/release facts that are not yet represented in the calculation contract.",
      nextAction: "Complete the dependent eligibility and credit documentation questions before using a tax-liability amount.",
    });
  }

  const federalErrors = federal?.validation.issues.filter((issue) => issue.severity === "error") ?? [];
  if (federalErrors.length > 0) {
    add({
      code: "federal_validation_error",
      severity: "blocking",
      message: federalErrors[0].message,
      nextAction: "Resolve the federal calculation validation issue before relying on the amount.",
    });
  }

  if (validation && !validation.canFile) {
    add({
      code: "return_validation_blocked",
      severity: "review",
      message: "The return-validation layer found unresolved filing or evidence items.",
      nextAction: "Review the validation checklist before treating this as a filing result.",
    });
  }

  // A liability and a balance due are different legal results. The normalized
  // profile currently stores withholding but not all estimated payments,
  // extensions, refundable credits, and prior-year application choices. Do
  // not turn a liability into a fabricated amount due until those facts have a
  // dedicated, reconciled payment ledger.
  add({
    code: "payment_data_incomplete",
    severity: "review",
    fieldPath: "payments",
    message: "A balance due or refund cannot be shown until payments, withholding reconciliation, and refundable-credit facts are complete.",
    nextAction: "Add payment and withholding records, then reconcile them against your tax documents.",
  });

  const blocking = issues.some((issue) => issue.severity === "blocking");
  const review = issues.some((issue) => issue.severity === "review");
  const availability: TaxCalculationAvailability = blocking ? "blocked" : review ? "review_required" : "ready";

  return {
    availability,
    issues,
    canShowTaxLiability: !blocking,
    canShowBalanceDue: false,
  };
}

export function runCanonicalTaxCalculation(profile: TaxIntelligenceProfile): CanonicalTaxCalculation {
  const scenarioProfile = profile as ScenarioDetectionProfile;
  const scenarios = detectTaxpayerScenarios(scenarioProfile);
  const deductions = discoverDeductions({ profile: scenarioProfile, scenarios });
  const federal = runFederalTaxIntelligence({ profile: scenarioProfile, scenarios, deductions });
  const states = runStateIntelligence({ profile: scenarioProfile, federal });
  const validation = runValidationAuditConfidence({
    profile: scenarioProfile,
    scenarios,
    deductions,
    federal,
    states,
  });
  const readiness = assessTaxCalculationReadiness(profile, validation, federal);

  return {
    profile,
    scenarios,
    deductions,
    federal,
    states,
    validation,
    readiness,
  };
}
