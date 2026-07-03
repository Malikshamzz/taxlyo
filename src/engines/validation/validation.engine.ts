import type { TaxRuleReference, TaxYear } from '@/data/tax';
import { discoverDeductions } from '@/engines/deductions';
import type { DeductionDiscoverySummary } from '@/engines/deductions';
import type { FederalTaxIntelligenceResult } from '@/engines/federal';
import { detectTaxpayerScenarios } from '@/engines/scenarios';
import type { ScenarioDetectionProfile, ScenarioDetectionSummary } from '@/engines/scenarios';
import type { StateIntelligenceSummary } from '@/engines/states';
import {
  getValidationRule,
  ruleSources,
  VALIDATION_AUTHORITIES,
  VALIDATION_ENGINE_SEQUENCE,
  VALIDATION_REGISTRY_VERSION,
} from './registry';
import type {
  AuditExposureSummary,
  AuditRiskLevel,
  EvidenceVerificationStatus,
  EvidenceVerificationSummary,
  ExplanationStep,
  ResultValidationGuard,
  ValidationAuditConfidenceSummary,
  ValidationAuditInput,
  ValidationAuditRecord,
  ValidationCategory,
  ValidationEngineId,
  ValidationEvidenceRecord,
  ValidationIssue,
  ValidationSeverity,
  ValidationStatus,
} from './types';

const VALIDATION_CATEGORIES: ValidationCategory[] = [
  'filing_status',
  'dependents',
  'income_sources',
  'deductions',
  'credits',
  'state_residency',
  'entity_structures',
  'rental_data',
  'investment_data',
  'crypto_data',
  'forms',
  'evidence',
  'anomaly',
  'system',
];

const VALID_FILING_STATUSES = new Set([
  'single',
  'married_jointly',
  'married_separately',
  'head_of_household',
  'qualifying_surviving_spouse',
]);

function score(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function positiveCents(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

function normalizeTaxYear(value: number | undefined): TaxYear {
  return value === 2024 || value === 2025 || value === 2026 ? value : 2026;
}

function statusFromSeverity(severity: ValidationSeverity): ValidationStatus {
  if (severity === 'blocking') return 'blocked';
  if (severity === 'error') return 'error';
  if (severity === 'warning') return 'warning';
  return 'valid';
}

function severityPenalty(severity: ValidationSeverity): number {
  switch (severity) {
    case 'blocking':
      return 18;
    case 'error':
      return 12;
    case 'warning':
      return 5;
    case 'info':
      return 1;
  }
}

function auditImpact(severity: ValidationSeverity): number {
  switch (severity) {
    case 'blocking':
      return 20;
    case 'error':
      return 14;
    case 'warning':
      return 7;
    case 'info':
      return 1;
  }
}

function issue(input: {
  id: string;
  engine: ValidationEngineId;
  category: ValidationCategory;
  severity: ValidationSeverity;
  message: string;
  recommendation: string;
  fieldPath?: string;
  form?: string;
  ruleId?: string;
  blocksFiling?: boolean;
  confidenceImpact?: number;
  auditRiskImpact?: number;
}): ValidationIssue {
  const registryRule = input.ruleId ? getValidationRule(input.ruleId) : undefined;
  const blocksFiling = input.blocksFiling ?? registryRule?.blocksFiling ?? input.severity === 'blocking';

  return {
    id: input.id,
    engine: input.engine,
    category: input.category,
    severity: input.severity,
    status: statusFromSeverity(input.severity),
    fieldPath: input.fieldPath,
    form: input.form,
    message: input.message,
    recommendation: input.recommendation,
    blocksFiling,
    confidenceImpact: input.confidenceImpact ?? severityPenalty(input.severity),
    auditRiskImpact: input.auditRiskImpact ?? auditImpact(input.severity),
    sourceReferences: input.ruleId ? ruleSources(input.ruleId) : [VALIDATION_AUTHORITIES.internalPolicy],
  };
}

function auditRecord(
  id: string,
  engine: ValidationEngineId,
  inputs: Record<string, unknown>,
  checksPerformed: string[],
  outputs: Record<string, unknown>,
  validationStatus: ValidationStatus,
  confidenceScore: number,
  ruleReferences: TaxRuleReference[] = [VALIDATION_AUTHORITIES.internalPolicy],
): ValidationAuditRecord {
  return {
    id,
    engine,
    inputs,
    ruleReferences,
    checksPerformed,
    outputs,
    validationStatus,
    confidenceScore,
  };
}

function formSet(input: ValidationAuditInput, scenarios: ScenarioDetectionSummary, deductions: DeductionDiscoverySummary | undefined): Set<string> {
  return new Set([
    'Form 1040',
    ...scenarios.requiredForms,
    ...(deductions?.surfaces.taxReturns.formQueue ?? []),
    ...(input.federal?.forms.requiredForms ?? []),
    ...(input.states?.surfaces.taxReturns.formQueue ?? []),
  ]);
}

function grossIncomeCents(profile?: ScenarioDetectionProfile, federal?: FederalTaxIntelligenceResult): number {
  if (federal) return Math.round(federal.income.grossIncome * 100);
  return (profile?.income?.sources ?? []).reduce((sum, source) => sum + positiveCents(source.amountCents), 0);
}

function businessIncomeCents(profile?: ScenarioDetectionProfile, federal?: FederalTaxIntelligenceResult): number {
  if (federal) return Math.round(federal.income.selfEmploymentIncome * 100);
  return (profile?.income?.sources ?? [])
    .filter((source) => ['1099_nec', '1099_k', '1099_misc', 'self_employment'].includes(source.incomeType))
    .reduce((sum, source) => sum + positiveCents(source.amountCents), 0);
}

function totalDeductionCents(profile?: ScenarioDetectionProfile, deductions?: DeductionDiscoverySummary): number {
  if (deductions) {
    return deductions.results.reduce((sum, result) => sum + Math.max(0, result.estimatedSavingsCents), 0);
  }
  const preferences = profile?.deductions?.preferences;
  if (!preferences) return 0;

  return [
    preferences.mortgageInterestCents,
    preferences.stateLocalTaxesCents,
    preferences.propertyTaxesCents,
    preferences.charitableCashCents,
    preferences.charitableNoncashCents,
    preferences.medicalExpensesCents,
    preferences.studentLoanInterestCents,
    preferences.educatorExpensesCents,
    preferences.homeOfficeDeductionCents,
    preferences.vehicleDeductionCents,
    preferences.travelDeductionCents,
    preferences.equipmentDeductionCents,
    preferences.otherBusinessDeductionCents,
    preferences.hsaContributionCents,
  ].reduce((sum, amount) => sum + positiveCents(amount), 0);
}

function profileHasDependent(profile?: ScenarioDetectionProfile): boolean {
  return (profile?.household?.members ?? []).some((member) => member.relationship !== 'spouse' && member.isDependent);
}

function profileHasQualifyingChild(profile?: ScenarioDetectionProfile): boolean {
  return (profile?.household?.members ?? []).some((member) => member.isQualifyingChild || member.relationship === 'son' || member.relationship === 'daughter');
}

function hasSpouse(profile?: ScenarioDetectionProfile): boolean {
  return (profile?.household?.members ?? []).some((member) => member.relationship === 'spouse');
}

function deductionAmount(preferences: NonNullable<ScenarioDetectionProfile['deductions']>['preferences'] | undefined, key: keyof NonNullable<ScenarioDetectionProfile['deductions']>['preferences']): number {
  const value = preferences?.[key];
  return typeof value === 'number' ? positiveCents(value) : 0;
}

function shouldInferDeductions(profile?: ScenarioDetectionProfile): boolean {
  const preferences = profile?.deductions?.preferences;
  if (!preferences) return false;

  return totalDeductionCents(profile) > 0 ||
    preferences.deductionMethodPreference === 'itemized' ||
    preferences.expenseCategories.length > 0 ||
    (profile?.business?.businesses ?? []).some((business) => business.usesHomeOffice) ||
    (profile?.rentals?.properties ?? []).length > 0;
}

function collectInputValidationIssues(profile?: ScenarioDetectionProfile): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const status = profile?.filing?.filingStatus;

  if (status && !VALID_FILING_STATUSES.has(status)) {
    issues.push(issue({
      id: 'filing_status_invalid',
      engine: 'input_validation',
      category: 'filing_status',
      severity: 'blocking',
      fieldPath: 'filing.filingStatus',
      message: `Filing status "${status}" is not supported.`,
      recommendation: 'Choose a valid IRS filing status before calculating or filing.',
      ruleId: 'missing.identity',
    }));
  }

  const dob = profile?.personal?.dateOfBirth;
  if (dob) {
    const birthDate = new Date(dob);
    const now = new Date();
    const age = now.getFullYear() - birthDate.getFullYear();
    if (Number.isNaN(birthDate.getTime()) || birthDate > now || age < 0 || age > 125) {
      issues.push(issue({
        id: 'personal_birthdate_invalid',
        engine: 'input_validation',
        category: 'filing_status',
        severity: 'blocking',
        fieldPath: 'personal.dateOfBirth',
        message: 'Taxpayer date of birth is invalid or outside a reasonable range.',
        recommendation: 'Correct taxpayer date of birth before producing filing outputs.',
        ruleId: 'missing.identity',
      }));
    }
  }

  (profile?.income?.sources ?? []).forEach((source, index) => {
    if (source.amountCents < 0) {
      issues.push(issue({
        id: `income_${index}_negative_amount`,
        engine: 'input_validation',
        category: 'income_sources',
        severity: 'blocking',
        fieldPath: `income.sources[${index}].amountCents`,
        message: `${source.incomeType} income cannot be negative.`,
        recommendation: 'Enter positive gross income and represent losses in the correct deduction, basis, or expense module.',
        ruleId: 'input.non_negative_amounts',
      }));
    }
  });

  const incomeKeys = new Map<string, number>();
  (profile?.income?.sources ?? []).forEach((source, index) => {
    const key = [source.incomeType, source.payerName?.toLowerCase() ?? '', source.amountCents, source.stateCode ?? ''].join('|');
    if (incomeKeys.has(key)) {
      issues.push(issue({
        id: `income_${index}_duplicate`,
        engine: 'input_validation',
        category: 'income_sources',
        severity: 'warning',
        fieldPath: `income.sources[${index}]`,
        message: `Possible duplicate income entry matches source ${incomeKeys.get(key)}.`,
        recommendation: 'Confirm this is a separate tax document before including both entries.',
        ruleId: 'input.non_negative_amounts',
        blocksFiling: false,
      }));
    }
    incomeKeys.set(key, index);
  });

  (profile?.rentals?.properties ?? []).forEach((property, index) => {
    const expenses =
      positiveCents(property.mortgageInterestCents) +
      positiveCents(property.propertyTaxCents) +
      positiveCents(property.insuranceCents) +
      positiveCents(property.repairsMaintenanceCents) +
      positiveCents(property.hoaFeesCents) +
      positiveCents(property.managementFeesCents) +
      positiveCents(property.utilitiesCents) +
      positiveCents(property.otherExpensesCents);
    if (property.grossRentalIncomeCents > 0 && expenses > property.grossRentalIncomeCents * 4) {
      issues.push(issue({
        id: `rental_${index}_expense_outlier`,
        engine: 'input_validation',
        category: 'rental_data',
        severity: 'warning',
        fieldPath: `rentals.properties[${index}]`,
        message: 'Rental expenses are more than four times rental income.',
        recommendation: 'Confirm repairs versus capital improvements, personal-use allocation, and passive loss limitations.',
        ruleId: 'risk.deduction_ratios',
        blocksFiling: false,
        auditRiskImpact: 10,
      }));
    }
  });

  return issues;
}

function collectMissingInformationIssues(
  profile: ScenarioDetectionProfile | undefined,
  scenarios: ScenarioDetectionSummary,
  deductions: DeductionDiscoverySummary | undefined,
  states: StateIntelligenceSummary | undefined,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!profile?.personal?.firstName || !profile.personal.lastName || !profile.personal.dateOfBirth) {
    issues.push(issue({
      id: 'taxpayer_identity_missing',
      engine: 'missing_information',
      category: 'filing_status',
      severity: 'blocking',
      fieldPath: 'personal',
      message: 'Taxpayer legal name and date of birth are required.',
      recommendation: 'Complete taxpayer identity before producing filing-ready returns.',
      ruleId: 'missing.identity',
    }));
  }

  const hasTaxId = profile?.personal
    ? profile.personal.hasItin
      ? Boolean(profile.personal.itinLast4)
      : Boolean(profile.personal.ssnLast4)
    : false;
  if (profile?.personal && !hasTaxId) {
    issues.push(issue({
      id: 'taxpayer_tax_id_missing',
      engine: 'missing_information',
      category: 'filing_status',
      severity: 'blocking',
      fieldPath: 'personal.ssnLast4',
      message: 'Taxpayer SSN or ITIN last four digits are missing.',
      recommendation: 'Collect taxpayer identification data before filing.',
      ruleId: 'missing.identity',
    }));
  }

  if (!profile?.filing?.filingStatus) {
    issues.push(issue({
      id: 'filing_status_missing',
      engine: 'missing_information',
      category: 'filing_status',
      severity: 'blocking',
      fieldPath: 'filing.filingStatus',
      message: 'Filing status is missing.',
      recommendation: 'Select filing status before final calculation or filing.',
      ruleId: 'missing.identity',
    }));
  }

  if ((profile?.income?.sources ?? []).length === 0 && !profile?.income) {
    issues.push(issue({
      id: 'income_module_missing',
      engine: 'missing_information',
      category: 'income_sources',
      severity: 'warning',
      fieldPath: 'income.sources',
      message: 'Income source data has not been supplied.',
      recommendation: 'Import or enter W-2, 1099, K-1, rental, investment, crypto, retirement, and other income documents.',
      blocksFiling: false,
    }));
  }

  const hasSelfEmployment = (profile?.income?.sources ?? []).some((source) =>
    ['1099_nec', '1099_k', '1099_misc', 'self_employment'].includes(source.incomeType),
  );
  if (hasSelfEmployment && (profile?.business?.businesses ?? []).length === 0) {
    issues.push(issue({
      id: 'business_profile_missing',
      engine: 'missing_information',
      category: 'entity_structures',
      severity: 'error',
      fieldPath: 'business.businesses',
      form: 'Schedule C',
      message: 'Self-employment income exists but no business profile is attached.',
      recommendation: 'Add business name, entity type, activity, accounting method, and expense evidence.',
      ruleId: 'cross_form.schedule_c_schedule_se',
    }));
  }

  for (const business of profile?.business?.businesses ?? []) {
    if (business.usesHomeOffice && (!business.homeOfficeSqft || !business.homeTotalSqft)) {
      issues.push(issue({
        id: `business_${business.id}_home_office_sqft_missing`,
        engine: 'missing_information',
        category: 'deductions',
        severity: 'error',
        fieldPath: 'business.businesses.homeOfficeSqft',
        form: 'Form 8829',
        message: 'Home office is indicated but square footage data is incomplete.',
        recommendation: 'Enter dedicated office square footage and total home square footage.',
        ruleId: 'irs.home_office',
      }));
    }
  }

  for (const property of profile?.rentals?.properties ?? []) {
    if (!property.acquisitionDate || property.acquisitionCostCents === null || property.landValueCents === null || !property.depreciationStartDate) {
      issues.push(issue({
        id: `rental_${property.id}_basis_missing`,
        engine: 'missing_information',
        category: 'rental_data',
        severity: 'error',
        fieldPath: 'rentals.properties.depreciation',
        form: 'Schedule E',
        message: 'Rental property depreciation data is incomplete.',
        recommendation: 'Enter acquisition date, cost, land value, and depreciation start date.',
        ruleId: 'return.forms_complete',
      }));
    }
  }

  const cryptoAccounts = (profile?.investments?.accounts ?? []).filter(
    (account) => account.accountType === 'crypto_exchange' || account.accountType === 'crypto_wallet',
  );
  const hasCrypto = (profile?.income?.sources ?? []).some((source) => source.incomeType === 'crypto') || cryptoAccounts.length > 0;
  const cryptoBasisKnown = cryptoAccounts.some((account) => positiveCents(account.costBasisCents) > 0);
  if (hasCrypto && !cryptoBasisKnown) {
    issues.push(issue({
      id: 'crypto_transaction_history_missing',
      engine: 'missing_information',
      category: 'crypto_data',
      severity: 'error',
      fieldPath: 'investments.accounts',
      form: 'Form 8949',
      message: 'Crypto activity is detected but basis or transaction history is missing.',
      recommendation: 'Import exchange and wallet transaction history with proceeds, basis, dates, and fees.',
      ruleId: 'cross_form.digital_assets',
    }));
  }

  scenarios.missingInformation.forEach((missing, index) => {
    issues.push(issue({
      id: `scenario_missing_${index}_${missing.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      engine: 'missing_information',
      category: 'system',
      severity: 'warning',
      message: missing,
      recommendation: 'Answer the dynamic question generated by the scenario engine.',
      blocksFiling: false,
      confidenceImpact: 3,
      auditRiskImpact: 2,
    }));
  });

  deductions?.results.forEach((deduction) => {
    deduction.missingInformation.forEach((missing) => {
      issues.push(issue({
        id: `deduction_${deduction.deductionId}_${missing.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        engine: 'missing_information',
        category: 'evidence',
        severity: deduction.eligibilityStatus === 'eligible' ? 'warning' : 'error',
        fieldPath: `deductions.${deduction.deductionId}`,
        form: deduction.associatedForms[0],
        message: `${deduction.deductionName} is missing ${missing}.`,
        recommendation: 'Attach required evidence or lower the deduction confidence before filing.',
        ruleId: 'evidence.required',
        blocksFiling: deduction.eligibilityStatus === 'needs_info',
        confidenceImpact: 6,
        auditRiskImpact: 8,
      }));
    });
  });

  states?.states.forEach((state) => {
    state.missingInformation.forEach((missing) => {
      issues.push(issue({
        id: `state_${state.stateCode}_${missing.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        engine: 'missing_information',
        category: 'state_residency',
        severity: state.validationStatus === 'error' ? 'error' : 'warning',
        fieldPath: `states.${state.stateCode}`,
        message: `${state.stateName}: ${missing}.`,
        recommendation: 'Complete state residency, locality, and allocation facts before filing a state return.',
        ruleId: 'return.forms_complete',
        blocksFiling: state.validationStatus === 'error',
        confidenceImpact: 5,
        auditRiskImpact: 7,
      }));
    });
  });

  return issues;
}

function collectContradictionIssues(profile?: ScenarioDetectionProfile): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const status = profile?.filing?.filingStatus;

  if (status === 'single' && hasSpouse(profile)) {
    issues.push(issue({
      id: 'single_with_spouse',
      engine: 'contradiction_detection',
      category: 'filing_status',
      severity: 'blocking',
      fieldPath: 'filing.filingStatus',
      message: 'Filing status is Single but a spouse is listed in household.',
      recommendation: 'Change filing status or remove the spouse record after confirming marital status on the last day of the tax year.',
      ruleId: 'contradiction.filing_household',
    }));
  }

  if ((status === 'married_jointly' || status === 'married_separately') && !hasSpouse(profile)) {
    issues.push(issue({
      id: 'married_without_spouse',
      engine: 'contradiction_detection',
      category: 'filing_status',
      severity: 'blocking',
      fieldPath: 'household.members',
      message: 'Married filing status is selected but spouse details are missing.',
      recommendation: 'Add spouse identity details before filing.',
      ruleId: 'contradiction.filing_household',
    }));
  }

  const childcareExpense = Number((profile?.filing?.metadata?.dependentCareExpensesCents as number | undefined) ?? 0);
  if (childcareExpense > 0 && !profileHasDependent(profile)) {
    issues.push(issue({
      id: 'childcare_without_dependent',
      engine: 'contradiction_detection',
      category: 'credits',
      severity: 'error',
      fieldPath: 'filing.metadata.dependentCareExpensesCents',
      message: 'Childcare expenses are present but no dependent is listed.',
      recommendation: 'Add qualifying person details or remove dependent care expenses.',
      ruleId: 'eligibility.credits_dependents',
    }));
  }

  const fullYearResidentStates = (profile?.stateResidency?.periods ?? []).filter(
    (period) => period.residencyType === 'resident' && period.isDomicile && period.allocationPercent >= 0.99,
  );
  if (fullYearResidentStates.length > 1) {
    issues.push(issue({
      id: 'multiple_full_year_domiciles',
      engine: 'contradiction_detection',
      category: 'state_residency',
      severity: 'blocking',
      fieldPath: 'stateResidency.periods',
      message: `Multiple full-year domicile states are listed: ${fullYearResidentStates.map((period) => period.stateCode).join(', ')}.`,
      recommendation: 'Confirm domicile, move dates, and part-year allocation before state filing.',
      ruleId: 'return.forms_complete',
    }));
  }

  const hasBusinessIncome = (profile?.income?.sources ?? []).some((source) =>
    ['1099_nec', '1099_k', '1099_misc', 'self_employment'].includes(source.incomeType),
  );
  if ((profile?.business?.businesses ?? []).length > 0 && !hasBusinessIncome) {
    issues.push(issue({
      id: 'business_without_business_income',
      engine: 'contradiction_detection',
      category: 'entity_structures',
      severity: 'warning',
      fieldPath: 'business.businesses',
      message: 'Business profile exists but no business income source is present.',
      recommendation: 'Confirm whether this was a pre-revenue business, a loss year, or missing 1099/business receipts.',
      blocksFiling: false,
      confidenceImpact: 4,
      auditRiskImpact: 4,
    }));
  }

  return issues;
}

function collectEligibilityIssues(
  profile: ScenarioDetectionProfile | undefined,
  deductions: DeductionDiscoverySummary | undefined,
  federal: FederalTaxIntelligenceResult | undefined,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const status = profile?.filing?.filingStatus;

  if ((federal?.creditsApplied.childTaxCredit ?? 0) > 0 && !profileHasQualifyingChild(profile)) {
    issues.push(issue({
      id: 'child_tax_credit_no_qualifying_child',
      engine: 'eligibility_validation',
      category: 'credits',
      severity: 'error',
      form: 'Form 1040',
      message: 'Child Tax Credit is applied but no qualifying child is present in household facts.',
      recommendation: 'Add qualifying child details or remove the credit.',
      ruleId: 'eligibility.credits_dependents',
    }));
  }

  if ((federal?.creditsApplied.dependentCareCredit ?? 0) > 0 && !profileHasDependent(profile)) {
    issues.push(issue({
      id: 'dependent_care_credit_no_dependent',
      engine: 'eligibility_validation',
      category: 'credits',
      severity: 'error',
      form: 'Form 2441 review',
      message: 'Dependent care credit is applied but no dependent is present.',
      recommendation: 'Collect qualifying person and care provider data.',
      ruleId: 'eligibility.credits_dependents',
    }));
  }

  if ((federal?.creditsApplied.educationCredits ?? 0) > 0) {
    const hasStudent = (profile?.household?.members ?? []).some((member) => member.isStudent) ||
      Boolean(profile?.specialSituations?.situation.hadEducationExpenses);
    if (!hasStudent) {
      issues.push(issue({
        id: 'education_credit_no_student',
        engine: 'eligibility_validation',
        category: 'credits',
        severity: 'error',
        form: 'Form 8863 review',
        message: 'Education credit is applied but no student or education expense fact is present.',
        recommendation: 'Add Form 1098-T, student identity, and qualified education expense details.',
        ruleId: 'return.forms_complete',
      }));
    }
  }

  const preferences = profile?.deductions?.preferences;
  if (status === 'married_separately' && deductionAmount(preferences, 'studentLoanInterestCents') > 0) {
    issues.push(issue({
      id: 'student_loan_interest_mfs',
      engine: 'eligibility_validation',
      category: 'deductions',
      severity: 'error',
      fieldPath: 'deductions.preferences.studentLoanInterestCents',
      form: 'Schedule 1',
      message: 'Student loan interest is claimed with married filing separately status.',
      recommendation: 'Review filing status and remove the deduction if not allowed.',
      ruleId: 'return.forms_complete',
    }));
  }

  deductions?.results
    .filter((deduction) => deduction.eligibilityStatus === 'needs_info' && deduction.requiredEvidence.some((evidence) => evidence.required && evidence.status === 'missing'))
    .forEach((deduction) => {
      issues.push(issue({
        id: `deduction_${deduction.deductionId}_eligibility_unvalidated`,
        engine: 'eligibility_validation',
        category: 'deductions',
        severity: 'error',
        fieldPath: `deductions.${deduction.deductionId}`,
        form: deduction.associatedForms[0],
        message: `${deduction.deductionName} eligibility is not validated because required evidence is missing.`,
        recommendation: 'Collect evidence or exclude this deduction from filing outputs.',
        ruleId: 'evidence.required',
        blocksFiling: true,
      }));
    });

  return issues;
}

function collectIrsRuleIssues(profile: ScenarioDetectionProfile | undefined, deductions: DeductionDiscoverySummary | undefined): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const preferences = profile?.deductions?.preferences;
  const hasHomeOfficeClaim = deductionAmount(preferences, 'homeOfficeDeductionCents') > 0 ||
    (deductions?.results ?? []).some((deduction) => deduction.deductionId.includes('home_office'));
  const homeOfficeBusiness = (profile?.business?.businesses ?? []).find((business) => business.usesHomeOffice);

  if (hasHomeOfficeClaim && (!homeOfficeBusiness || !homeOfficeBusiness.homeOfficeSqft || !homeOfficeBusiness.homeTotalSqft)) {
    issues.push(issue({
      id: 'home_office_rule_unverified',
      engine: 'irs_rule_validation',
      category: 'deductions',
      severity: 'error',
      fieldPath: 'business.businesses.usesHomeOffice',
      form: 'Form 8829',
      message: 'Home office deduction is present but exclusive and regular business-use facts are not fully supported.',
      recommendation: 'Confirm exclusive/regular use and enter square footage before filing.',
      ruleId: 'irs.home_office',
    }));
  }

  const vehicleDeduction = deductionAmount(preferences, 'vehicleDeductionCents');
  if (vehicleDeduction > 0 && (profile?.assets?.assets ?? []).every((asset) => !asset.businessMilesDriven || !asset.totalMilesDriven)) {
    issues.push(issue({
      id: 'vehicle_mileage_log_missing',
      engine: 'irs_rule_validation',
      category: 'deductions',
      severity: 'error',
      fieldPath: 'assets.assets.businessMilesDriven',
      form: 'Schedule C',
      message: 'Vehicle deduction is claimed but business mileage records are missing.',
      recommendation: 'Enter business miles, total miles, and vehicle use evidence.',
      ruleId: 'evidence.required',
    }));
  }

  return issues;
}

function collectCrossFormIssues(
  forms: Set<string>,
  profile: ScenarioDetectionProfile | undefined,
  federal: FederalTaxIntelligenceResult | undefined,
  states: StateIntelligenceSummary | undefined,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const hasScheduleC = Array.from(forms).some((form) => form.includes('Schedule C'));
  const hasScheduleSE = Array.from(forms).some((form) => form.includes('Schedule SE'));
  const selfEmploymentIncome = federal?.income.selfEmploymentIncome ?? businessIncomeCents(profile) / 100;

  if (hasScheduleC && selfEmploymentIncome >= 400 && !hasScheduleSE) {
    issues.push(issue({
      id: 'schedule_c_without_schedule_se',
      engine: 'cross_form_validation',
      category: 'forms',
      severity: 'error',
      form: 'Schedule SE',
      message: 'Schedule C activity with self-employment income requires Schedule SE review.',
      recommendation: 'Add Schedule SE to the return package and reconcile self-employment tax.',
      ruleId: 'cross_form.schedule_c_schedule_se',
    }));
  }

  const hasForm8949 = Array.from(forms).some((form) => form.includes('Form 8949'));
  const hasScheduleD = Array.from(forms).some((form) => form.includes('Schedule D'));
  if (hasForm8949 && !hasScheduleD) {
    issues.push(issue({
      id: 'form_8949_without_schedule_d',
      engine: 'cross_form_validation',
      category: 'forms',
      severity: 'error',
      form: 'Schedule D',
      message: 'Form 8949 exists without Schedule D.',
      recommendation: 'Add Schedule D and reconcile capital gains and losses.',
      ruleId: 'cross_form.digital_assets',
    }));
  }

  const profileCryptoProceeds = (profile?.income?.sources ?? [])
    .filter((source) => source.incomeType === 'crypto')
    .reduce((sum, source) => sum + positiveCents(source.amountCents), 0) / 100;
  const profileCryptoBasis = (profile?.investments?.accounts ?? [])
    .filter((account) => account.accountType === 'crypto_exchange' || account.accountType === 'crypto_wallet')
    .reduce((sum, account) => sum + positiveCents(account.costBasisCents), 0) / 100;
  if (((federal?.crypto.proceeds ?? 0) > 0 && (federal?.crypto.costBasis ?? 0) <= 0) || (profileCryptoProceeds > 0 && profileCryptoBasis <= 0)) {
    issues.push(issue({
      id: 'crypto_basis_cross_form_missing',
      engine: 'cross_form_validation',
      category: 'crypto_data',
      severity: 'error',
      form: 'Form 8949',
      message: 'Crypto proceeds are present without cost basis.',
      recommendation: 'Import basis and transaction history before finalizing Form 8949 and Schedule D.',
      ruleId: 'cross_form.digital_assets',
    }));
  }

  const federalAgi = federal?.taxableIncomeBreakdown.adjustedGrossIncome;
  if (states && federalAgi && states.allocations.length > 0) {
    const allocatedIncome = states.allocations.reduce((sum, allocation) => sum + allocation.allocatedIncome, 0);
    if (allocatedIncome > federalAgi * 1.15) {
      issues.push(issue({
        id: 'state_allocation_exceeds_federal_agi',
        engine: 'cross_form_validation',
        category: 'state_residency',
        severity: 'error',
        form: 'State returns',
        message: 'Total state allocated income materially exceeds federal AGI.',
        recommendation: 'Reconcile state allocations to federal AGI and source-income rules.',
        ruleId: 'return.forms_complete',
      }));
    }
  }

  return issues;
}

function collectDeductionRiskIssues(
  profile: ScenarioDetectionProfile | undefined,
  deductions: DeductionDiscoverySummary | undefined,
  grossCents: number,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const preferences = profile?.deductions?.preferences;
  const charity = deductionAmount(preferences, 'charitableCashCents') + deductionAmount(preferences, 'charitableNoncashCents');
  const vehicle = deductionAmount(preferences, 'vehicleDeductionCents');
  const businessIncome = businessIncomeCents(profile);

  if (grossCents > 0 && charity / grossCents > 0.5) {
    issues.push(issue({
      id: 'charitable_deduction_high_ratio',
      engine: 'deduction_risk',
      category: 'deductions',
      severity: 'warning',
      fieldPath: 'deductions.preferences.charitableCashCents',
      form: 'Schedule A',
      message: 'Charitable contributions exceed 50% of gross income.',
      recommendation: 'Verify qualified charity, contemporaneous acknowledgments, valuation, and carryover treatment.',
      ruleId: 'risk.deduction_ratios',
      blocksFiling: false,
      auditRiskImpact: 14,
    }));
  }

  if (businessIncome > 0 && vehicle / businessIncome > 0.4) {
    issues.push(issue({
      id: 'vehicle_deduction_high_ratio',
      engine: 'deduction_risk',
      category: 'deductions',
      severity: 'warning',
      fieldPath: 'deductions.preferences.vehicleDeductionCents',
      form: 'Schedule C',
      message: 'Vehicle deduction is unusually high relative to business income.',
      recommendation: 'Verify mileage logs, business purpose, commuting exclusion, and vehicle allocation.',
      ruleId: 'risk.deduction_ratios',
      blocksFiling: false,
      auditRiskImpact: 14,
    }));
  }

  deductions?.results
    .filter((deduction) => deduction.riskLevel === 'high')
    .forEach((deduction) => {
      issues.push(issue({
        id: `deduction_${deduction.deductionId}_high_risk`,
        engine: 'deduction_risk',
        category: 'deductions',
        severity: 'warning',
        fieldPath: `deductions.${deduction.deductionId}`,
        form: deduction.associatedForms[0],
        message: `${deduction.deductionName} is marked high risk by the deduction engine.`,
        recommendation: 'Require evidence review or preparer review before filing.',
        ruleId: 'risk.deduction_ratios',
        blocksFiling: false,
        confidenceImpact: 5,
        auditRiskImpact: 10,
      }));
    });

  return issues;
}

function collectAnomalyIssues(input: ValidationAuditInput, grossCents: number, deductionCents: number): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const prior = input.priorYear;
  if (!prior) return issues;

  if (prior.grossIncomeCents && prior.grossIncomeCents > 0) {
    const changeRatio = Math.abs(grossCents - prior.grossIncomeCents) / prior.grossIncomeCents;
    if (changeRatio >= 0.7) {
      issues.push(issue({
        id: 'gross_income_year_over_year_anomaly',
        engine: 'anomaly_detection',
        category: 'anomaly',
        severity: 'warning',
        message: `Gross income changed by ${Math.round(changeRatio * 100)}% versus prior year.`,
        recommendation: 'Confirm job loss, new business, asset sale, missing forms, or data import gaps.',
        ruleId: 'anomaly.year_over_year',
        blocksFiling: false,
        auditRiskImpact: 8,
      }));
    }
  }

  if (prior.totalDeductionCents && prior.totalDeductionCents > 0) {
    const changeRatio = Math.abs(deductionCents - prior.totalDeductionCents) / prior.totalDeductionCents;
    if (changeRatio >= 1.5) {
      issues.push(issue({
        id: 'deduction_year_over_year_anomaly',
        engine: 'anomaly_detection',
        category: 'anomaly',
        severity: 'warning',
        message: `Deductions changed by ${Math.round(changeRatio * 100)}% versus prior year.`,
        recommendation: 'Confirm one-time deductions, missing evidence, or data entry duplication.',
        ruleId: 'anomaly.year_over_year',
        blocksFiling: false,
        auditRiskImpact: 8,
      }));
    }
  }

  return issues;
}

function buildEvidenceSummary(input: ValidationAuditInput, deductions: DeductionDiscoverySummary | undefined): EvidenceVerificationSummary {
  const records: ValidationEvidenceRecord[] = [...(input.evidence ?? [])];

  deductions?.results.forEach((deduction) => {
    deduction.requiredEvidence.forEach((evidence) => {
      records.push({
        entityType: 'deduction',
        entityId: deduction.deductionId,
        label: `${deduction.deductionName}: ${evidence.label}`,
        status: evidence.status,
        source: evidence.status === 'missing' ? 'system' : 'user',
      });
    });
  });

  const byKey = new Map<string, ValidationEvidenceRecord>();
  const rank: Record<EvidenceVerificationStatus, number> = {
    rejected: 0,
    missing: 1,
    self_reported: 2,
    uploaded: 3,
    verified: 4,
  };
  records.forEach((record) => {
    const key = `${record.entityType}:${record.entityId}:${record.label}`;
    const previous = byKey.get(key);
    if (!previous || rank[record.status] > rank[previous.status]) {
      byKey.set(key, record);
    }
  });

  const deduped = Array.from(byKey.values());
  const verifiedCount = deduped.filter((record) => record.status === 'verified').length;
  const uploadedCount = deduped.filter((record) => record.status === 'uploaded').length;
  const selfReportedCount = deduped.filter((record) => record.status === 'self_reported').length;
  const missingCount = deduped.filter((record) => record.status === 'missing').length;
  const rejectedCount = deduped.filter((record) => record.status === 'rejected').length;
  const overallStatus: EvidenceVerificationStatus =
    rejectedCount > 0 ? 'rejected' : missingCount > 0 ? 'missing' : selfReportedCount > 0 ? 'self_reported' : uploadedCount > 0 ? 'uploaded' : 'verified';

  return {
    overallStatus,
    verifiedCount,
    uploadedCount,
    selfReportedCount,
    missingCount,
    rejectedCount,
    records: deduped,
  };
}

function validationStatus(issues: ValidationIssue[]): ValidationStatus {
  if (issues.some((item) => item.severity === 'blocking')) return 'blocked';
  if (issues.some((item) => item.severity === 'error')) return 'error';
  if (issues.some((item) => item.severity === 'warning')) return 'warning';
  return 'valid';
}

function confidenceScore(input: {
  profile?: ScenarioDetectionProfile;
  scenarios: ScenarioDetectionSummary;
  deductions?: DeductionDiscoverySummary;
  federal?: FederalTaxIntelligenceResult;
  states?: StateIntelligenceSummary;
  evidence: EvidenceVerificationSummary;
  issues: ValidationIssue[];
}): number {
  const profileCompleteness = input.profile?.completeness?.overallScore ?? 70;
  const profileConfidence = input.profile?.confidence?.overallScore ?? 74;
  const scenarioConfidence = input.scenarios.overallConfidenceScore;
  const deductionConfidence = input.deductions?.results.length
    ? input.deductions.results.reduce((sum, result) => sum + result.confidenceScore, 0) / input.deductions.results.length
    : 80;
  const federalConfidence = input.federal?.accuracy.confidence ?? 80;
  const stateConfidence = input.states?.confidenceScore ?? 82;
  const evidenceScore = score(100 - input.evidence.missingCount * 7 - input.evidence.rejectedCount * 20 - input.evidence.selfReportedCount * 3);
  const issuePenalty = input.issues.reduce((sum, item) => sum + item.confidenceImpact, 0);

  return score(
    profileCompleteness * 0.13 +
      profileConfidence * 0.13 +
      scenarioConfidence * 0.12 +
      deductionConfidence * 0.14 +
      federalConfidence * 0.16 +
      stateConfidence * 0.12 +
      evidenceScore * 0.2 -
      issuePenalty,
  );
}

function readinessScore(issues: ValidationIssue[], evidence: EvidenceVerificationSummary): number {
  const blockingCount = issues.filter((item) => item.severity === 'blocking').length;
  const errorCount = issues.filter((item) => item.severity === 'error').length;
  const warningCount = issues.filter((item) => item.severity === 'warning').length;

  return score(100 - blockingCount * 22 - errorCount * 12 - warningCount * 4 - evidence.missingCount * 3 - evidence.rejectedCount * 18);
}

function auditRisk(issues: ValidationIssue[], evidence: EvidenceVerificationSummary, deductions: DeductionDiscoverySummary | undefined, scenarios: ScenarioDetectionSummary): AuditExposureSummary {
  const riskFactors: string[] = [];
  const recommendedControls: string[] = [];
  let riskScore = 12;

  riskScore += issues.reduce((sum, item) => sum + item.auditRiskImpact, 0);
  riskScore += evidence.missingCount * 4 + evidence.rejectedCount * 18;
  riskScore += (deductions?.totals.highRiskCount ?? 0) * 8;

  if (scenarios.scenarios.some((scenario) => scenario.scenarioId.includes('crypto'))) {
    riskScore += 8;
    riskFactors.push('Crypto or digital asset activity');
    recommendedControls.push('Import transaction-level basis, proceeds, dates, fees, and wallet transfer records.');
  }

  if (scenarios.scenarios.some((scenario) => scenario.scenarioId.includes('rental'))) {
    riskScore += 6;
    riskFactors.push('Rental activity and depreciation exposure');
    recommendedControls.push('Verify basis, land value, placed-in-service date, passive activity facts, and depreciation history.');
  }

  issues
    .filter((item) => item.severity === 'blocking' || item.severity === 'error')
    .slice(0, 8)
    .forEach((item) => {
      riskFactors.push(item.message);
      recommendedControls.push(item.recommendation);
    });

  const finalScore = score(riskScore);
  const riskLevel: AuditRiskLevel = finalScore >= 85 ? 'critical' : finalScore >= 65 ? 'high' : finalScore >= 35 ? 'medium' : 'low';

  return {
    riskScore: finalScore,
    riskLevel,
    riskFactors: unique(riskFactors).slice(0, 12),
    recommendedControls: unique(recommendedControls).slice(0, 12),
  };
}

function buildExplanationTrail(input: {
  scenarios: ScenarioDetectionSummary;
  deductions?: DeductionDiscoverySummary;
  federal?: FederalTaxIntelligenceResult;
  states?: StateIntelligenceSummary;
  issues: ValidationIssue[];
  confidence: number;
  readiness: number;
  audit: AuditExposureSummary;
  evidence: EvidenceVerificationSummary;
}): ExplanationStep[] {
  return [
    {
      id: 'explain-scenarios',
      engine: 'explainability',
      title: 'Scenario review',
      detail: `${input.scenarios.scenarios.length} taxpayer scenarios were detected and reviewed for missing information.`,
      inputs: ['Profile modules', 'Scenario registry'],
      outputs: [`Scenario confidence ${input.scenarios.overallConfidenceScore}%`, `${input.scenarios.missingInformation.length} scenario gaps`],
      confidenceScore: input.scenarios.overallConfidenceScore,
    },
    {
      id: 'explain-deductions',
      engine: 'explainability',
      title: 'Deduction and evidence review',
      detail: `${input.deductions?.results.length ?? 0} deductions were reviewed for eligibility, evidence, and risk.`,
      inputs: ['Deduction registry', 'Evidence records', 'Detected scenarios'],
      outputs: [`Missing evidence ${input.evidence.missingCount}`, `High-risk deductions ${input.deductions?.totals.highRiskCount ?? 0}`],
      confidenceScore: score(100 - input.evidence.missingCount * 8),
    },
    {
      id: 'explain-federal',
      engine: 'explainability',
      title: 'Federal cross-check',
      detail: input.federal
        ? `Federal taxable income is $${input.federal.taxableIncome.toLocaleString()} with federal tax of $${input.federal.federalTax.toLocaleString()}.`
        : 'Federal result was not supplied to the validation system.',
      inputs: ['Federal tax intelligence output'],
      outputs: input.federal ? [`Federal validation ${input.federal.validation.status}`, `Federal confidence ${input.federal.accuracy.confidence}%`] : ['Federal validation unavailable'],
      confidenceScore: input.federal?.accuracy.confidence ?? 60,
    },
    {
      id: 'explain-state',
      engine: 'explainability',
      title: 'State and residency cross-check',
      detail: input.states
        ? `${input.states.states.length} filing or comparison states were reviewed with state confidence ${input.states.confidenceScore}%.`
        : 'State result was not supplied to the validation system.',
      inputs: ['State intelligence output', 'Residency periods', 'State allocations'],
      outputs: input.states ? [`State validation ${input.states.validation.status}`, `${input.states.validation.issues.length} state issues`] : ['State validation unavailable'],
      confidenceScore: input.states?.confidenceScore ?? 60,
    },
    {
      id: 'explain-return-gate',
      engine: 'explainability',
      title: 'Return gate',
      detail: `${input.issues.filter((item) => item.blocksFiling).length} filing blockers were detected.`,
      inputs: ['All validation issues', 'Evidence summary', 'Cross-form checks'],
      outputs: [`Confidence ${input.confidence}%`, `Readiness ${input.readiness}%`, `Audit risk ${input.audit.riskScore}%`],
      confidenceScore: input.confidence,
    },
  ];
}

function buildResultGuard(
  scope: 'federal' | 'states' | 'deductions' | 'taxReturn',
  issues: ValidationIssue[],
  evidence: EvidenceVerificationSummary,
  explanationTrail: ExplanationStep[],
  confidence: number,
  readiness: number,
  audit: AuditExposureSummary,
): ResultValidationGuard {
  const scopedIssues = scope === 'taxReturn'
    ? issues
    : issues.filter((item) => {
        if (scope === 'federal') return item.category === 'credits' || item.category === 'forms' || item.category === 'crypto_data' || item.category === 'income_sources';
        if (scope === 'states') return item.category === 'state_residency';
        return item.category === 'deductions' || item.category === 'evidence';
      });

  return {
    validationStatus: validationStatus(scopedIssues),
    confidenceScore: score(confidence - scopedIssues.reduce((sum, item) => sum + Math.min(10, item.confidenceImpact), 0)),
    readinessScore: readinessScore(scopedIssues, evidence),
    auditRiskScore: scope === 'taxReturn' ? audit.riskScore : score(scopedIssues.reduce((sum, item) => sum + item.auditRiskImpact, 0)),
    missingInformation: unique(scopedIssues.map((item) => item.message)),
    evidenceStatus: evidence.overallStatus,
    explanationTrail: explanationTrail.filter((step) =>
      scope === 'taxReturn' ||
      (scope === 'federal' && step.id.includes('federal')) ||
      (scope === 'states' && step.id.includes('state')) ||
      (scope === 'deductions' && step.id.includes('deductions')),
    ),
  };
}

function buildSurfaces(input: {
  issues: ValidationIssue[];
  evidence: EvidenceVerificationSummary;
  explanationTrail: ExplanationStep[];
  auditTrail: ValidationAuditRecord[];
  audit: AuditExposureSummary;
  confidence: number;
  readiness: number;
  status: ValidationStatus;
  canFile: boolean;
  formQueue: string[];
  deductions?: DeductionDiscoverySummary;
  states?: StateIntelligenceSummary;
}): ValidationAuditConfidenceSummary['surfaces'] {
  const highRiskDeductions = input.deductions?.results.filter((deduction) => deduction.riskLevel === 'high') ?? [];
  const missingEvidenceDeductionIds = unique(
    (input.deductions?.results ?? [])
      .filter((deduction) => deduction.requiredEvidence.some((record) => record.required && record.status === 'missing'))
      .map((deduction) => deduction.deductionId),
  );
  const blockers = input.issues.filter((item) => item.blocksFiling);
  const issuesByEngine = Object.fromEntries(VALIDATION_ENGINE_SEQUENCE.map((engine) => [engine, 0])) as Record<ValidationEngineId, number>;
  const issuesByCategory = Object.fromEntries(VALIDATION_CATEGORIES.map((category) => [category, 0])) as Record<ValidationCategory, number>;
  input.issues.forEach((item) => {
    issuesByEngine[item.engine] += 1;
    issuesByCategory[item.category] += 1;
  });

  return {
    dashboard: {
      confidenceScore: input.confidence,
      taxReadiness: input.readiness,
      auditRiskScore: input.audit.riskScore,
      auditRiskLevel: input.audit.riskLevel,
      validationStatus: input.status,
      missingInformationCount: input.issues.filter((item) => item.engine === 'missing_information').length,
      evidenceStatus: input.evidence.overallStatus,
      filingBlocked: !input.canFile,
    },
    simulations: {
      canRunFinalSimulations: input.status !== 'blocked',
      warnings: input.issues.filter((item) => item.severity === 'warning').map((item) => item.message).slice(0, 12),
      sensitivityInputs: unique(input.issues.filter((item) => item.fieldPath).map((item) => item.fieldPath as string)).slice(0, 12),
    },
    deductions: {
      highRiskDeductionIds: highRiskDeductions.map((deduction) => deduction.deductionId),
      missingEvidenceDeductionIds,
      blockedDeductionIds: unique(
        input.issues
          .filter((item) => item.blocksFiling && item.fieldPath?.startsWith('deductions.'))
          .map((item) => item.fieldPath?.replace('deductions.', '') ?? ''),
      ),
    },
    reports: {
      summaryLines: [
        `Validation status: ${input.status}.`,
        `Confidence ${input.confidence}%, readiness ${input.readiness}%, audit risk ${input.audit.riskScore}%.`,
        `${blockers.length} filing blockers and ${input.evidence.missingCount} missing evidence items detected.`,
      ],
      explanationTrailIds: input.explanationTrail.map((step) => step.id),
      auditRecordIds: input.auditTrail.map((record) => record.id),
    },
    taxReturns: {
      canFile: input.canFile,
      filingBlockers: blockers.map((item) => item.message),
      formQueue: input.formQueue,
      requiredEvidence: input.evidence.records
        .filter((record) => record.status === 'missing' || record.status === 'rejected')
        .map((record) => record.label),
      validationIssues: input.issues,
    },
    stateCompare: {
      canCompareStates: input.status !== 'blocked',
      residencyWarnings: input.issues.filter((item) => item.category === 'state_residency').map((item) => item.message),
      allocationWarnings: input.states?.validation.issues.map((item) => item.message) ?? [],
    },
    analyticsDashboard: {
      totalIssues: input.issues.length,
      issuesByEngine,
      issuesByCategory,
      commonMissingInformation: unique(input.issues.filter((item) => item.engine === 'missing_information').map((item) => item.message)).slice(0, 10),
      highRiskPatterns: input.audit.riskFactors.slice(0, 10),
    },
  };
}

export function runValidationAuditConfidence(input: ValidationAuditInput): ValidationAuditConfidenceSummary {
  const profile = input.profile;
  const scenarios = input.scenarios ?? detectTaxpayerScenarios(profile ?? {});
  const deductions = input.deductions ?? (profile && shouldInferDeductions(profile) ? discoverDeductions({ profile, scenarios }) : undefined);
  const forms = formSet(input, scenarios, deductions);
  const grossCents = grossIncomeCents(profile, input.federal);
  const deductionCents = totalDeductionCents(profile, deductions);
  const evidence = buildEvidenceSummary(input, deductions);
  const inputIssues = collectInputValidationIssues(profile);
  const missingIssues = collectMissingInformationIssues(profile, scenarios, deductions, input.states);
  const contradictionIssues = collectContradictionIssues(profile);
  const eligibilityIssues = collectEligibilityIssues(profile, deductions, input.federal);
  const irsRuleIssues = collectIrsRuleIssues(profile, deductions);
  const crossFormIssues = collectCrossFormIssues(forms, profile, input.federal, input.states);
  const deductionRiskIssues = collectDeductionRiskIssues(profile, deductions, grossCents);
  const anomalyIssues = collectAnomalyIssues(input, grossCents, deductionCents);
  const federalIssues = (input.federal?.validation.issues ?? []).map((federalIssue) =>
    issue({
      id: `federal_${federalIssue.id}`,
      engine: 'cross_form_validation',
      category: federalIssue.form?.includes('8949') ? 'crypto_data' : 'forms',
      severity: federalIssue.severity === 'error' ? 'error' : 'warning',
      form: federalIssue.form,
      message: federalIssue.message,
      recommendation: 'Resolve the federal tax intelligence validation issue before filing.',
      ruleId: 'return.forms_complete',
      blocksFiling: federalIssue.severity === 'error',
    }),
  );
  const stateIssues = (input.states?.validation.issues ?? []).map((stateIssue) =>
    issue({
      id: `state_${stateIssue.id}`,
      engine: 'cross_form_validation',
      category: 'state_residency',
      severity: stateIssue.severity === 'error' ? 'error' : 'warning',
      message: stateIssue.message,
      recommendation: 'Resolve state intelligence validation issue before state filing.',
      ruleId: 'return.forms_complete',
      blocksFiling: stateIssue.severity === 'error',
    }),
  );
  const evidenceIssues = evidence.records
    .filter((record) => record.status === 'rejected')
    .map((record) =>
      issue({
        id: `evidence_rejected_${record.entityType}_${record.entityId}`,
        engine: 'evidence_verification',
        category: 'evidence',
        severity: 'error',
        message: `${record.label} evidence was rejected.`,
        recommendation: 'Upload corrected evidence before filing.',
        ruleId: 'evidence.required',
        blocksFiling: true,
      }),
    );

  const issues = [
    ...inputIssues,
    ...missingIssues,
    ...contradictionIssues,
    ...eligibilityIssues,
    ...irsRuleIssues,
    ...crossFormIssues,
    ...deductionRiskIssues,
    ...anomalyIssues,
    ...federalIssues,
    ...stateIssues,
    ...evidenceIssues,
  ];
  const status = validationStatus(issues);
  const confidence = confidenceScore({
    profile,
    scenarios,
    deductions,
    federal: input.federal,
    states: input.states,
    evidence,
    issues,
  });
  const readiness = readinessScore(issues, evidence);
  const audit = auditRisk(issues, evidence, deductions, scenarios);
  const explanationTrail = buildExplanationTrail({
    scenarios,
    deductions,
    federal: input.federal,
    states: input.states,
    issues,
    confidence,
    readiness,
    audit,
    evidence,
  });
  const canFile = status !== 'blocked' && !issues.some((item) => item.blocksFiling) && evidence.overallStatus !== 'rejected';
  const formQueue = Array.from(forms).sort();
  const filingBlockers = issues.filter((item) => item.blocksFiling).map((item) => item.message);
  const auditTrail = [
    auditRecord(
      'validation-input-checks',
      'input_validation',
      { incomeSources: profile?.income?.sources.length ?? 0, rentalProperties: profile?.rentals?.properties.length ?? 0 },
      ['Validate field shapes, non-negative amounts, duplicates, and obvious outliers.'],
      { issues: inputIssues.length },
      validationStatus(inputIssues),
      confidence,
      ruleSources('input.non_negative_amounts'),
    ),
    auditRecord(
      'validation-missing-contradictions',
      'missing_information',
      { scenarios: scenarios.scenarios.length, deductions: deductions?.results.length ?? 0 },
      ['Detect missing information across profile, scenarios, deductions, rentals, crypto, and states.'],
      { missingIssues: missingIssues.length, contradictionIssues: contradictionIssues.length },
      validationStatus([...missingIssues, ...contradictionIssues]),
      confidence,
      ruleSources('missing.identity'),
    ),
    auditRecord(
      'validation-eligibility-cross-form',
      'cross_form_validation',
      { formQueue },
      ['Validate deduction and credit eligibility, IRS rule requirements, and cross-form consistency.'],
      { eligibilityIssues: eligibilityIssues.length, crossFormIssues: crossFormIssues.length },
      validationStatus([...eligibilityIssues, ...irsRuleIssues, ...crossFormIssues]),
      confidence,
      ruleSources('return.forms_complete'),
    ),
    auditRecord(
      'validation-evidence-confidence-risk',
      'confidence',
      { evidenceStatus: evidence.overallStatus, totalIssues: issues.length },
      ['Calculate evidence status, confidence, readiness, and audit exposure.'],
      { confidence, readiness, auditRiskScore: audit.riskScore, canFile },
      status,
      confidence,
      ruleSources('confidence.scoring'),
    ),
  ];
  const surfaces = buildSurfaces({
    issues,
    evidence,
    explanationTrail,
    auditTrail,
    audit,
    confidence,
    readiness,
    status,
    canFile,
    formQueue,
    deductions,
    states: input.states,
  });
  const resultGuards = {
    federal: buildResultGuard('federal', issues, evidence, explanationTrail, confidence, readiness, audit),
    states: buildResultGuard('states', issues, evidence, explanationTrail, confidence, readiness, audit),
    deductions: buildResultGuard('deductions', issues, evidence, explanationTrail, confidence, readiness, audit),
    taxReturn: buildResultGuard('taxReturn', issues, evidence, explanationTrail, confidence, readiness, audit),
  };

  return {
    taxYear: normalizeTaxYear(profile?.taxYear ?? input.federal?.taxYear ?? input.states?.taxYear),
    registryVersion: VALIDATION_REGISTRY_VERSION,
    validationStatus: status,
    confidenceScore: confidence,
    readinessScore: readiness,
    auditRiskScore: audit.riskScore,
    auditRiskLevel: audit.riskLevel,
    canFile,
    filingBlockers,
    missingInformation: unique(issues.filter((item) => item.engine === 'missing_information').map((item) => item.message)),
    validationIssues: issues,
    contradictionIssues,
    eligibilityIssues,
    evidence,
    auditExposure: audit,
    explanationTrail,
    auditTrail,
    resultGuards,
    surfaces,
  };
}
