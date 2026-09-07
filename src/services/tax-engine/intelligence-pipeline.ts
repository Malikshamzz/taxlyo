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
  type ValidationEvidenceRecord,
} from '@/engines';
import type {
  BusinessProfileEntry,
  DeductionPreferences,
  FilingProfile,
  IncomeSource,
  IncomeType,
  PersonalProfile,
  StateResidencyPeriod,
} from '@/types/profile.types';
import type { AIReadyTaxOutput, TaxRecommendation, TaxRiskLevel } from './structured-output';
import type { CalculationConfidence } from './traceability';
import type { TaxProfile, TaxProfileDeduction, TaxProfileIncomeSource } from './profile';

export interface EnterpriseTaxIntelligenceBundle {
  profile: ScenarioDetectionProfile;
  scenarios: ScenarioDetectionSummary;
  deductions?: DeductionDiscoverySummary;
  federal: FederalTaxIntelligenceResult;
  states: StateIntelligenceSummary;
  validation: ValidationAuditConfidenceSummary;
}

const NOW = '2026-01-01T00:00:00.000Z';

function cents(value: number): number {
  return Math.round(Math.max(0, value) * 100);
}

function confidenceBand(score: number): CalculationConfidence {
  if (score >= 80) return 'high';
  if (score >= 55) return 'medium';
  return 'low';
}

function riskLevel(score: number): TaxRiskLevel {
  if (score >= 65) return 'high';
  if (score >= 35) return 'medium';
  return 'low';
}

function mapIncomeType(type: TaxProfileIncomeSource['type']): IncomeType {
  switch (type) {
    case 'w2':
      return 'w2';
    case '1099_nec':
      return '1099_nec';
    case '1099_misc':
      return '1099_misc';
    case 'dividend':
      return 'dividends_ordinary';
    case 'interest':
      return 'interest';
    case 'capital_gains':
      return 'stock_gains';
    case 'rental':
      return 'rental';
    case 'other':
      return 'other';
  }
}

function incomeSource(source: TaxProfileIncomeSource, index: number, profile: TaxProfile): IncomeSource {
  return {
    id: source.id ?? `legacy_income_${index}`,
    taxProfileId: profile.id ?? 'legacy_profile',
    businessProfileId: null,
    incomeType: mapIncomeType(source.type),
    payerName: source.description ?? null,
    amountCents: cents(source.amount),
    federalTaxWithheldCents: 0,
    stateTaxWithheldCents: 0,
    currency: 'USD',
    stateCode: profile.state,
    locality: null,
    isRecurring: false,
    recurringFrequency: null,
    taxYearEarned: profile.taxYear,
    description: source.description ?? null,
    dataSource: 'user_entered',
    confidenceScore: 0.8,
    sortOrder: index,
    metadata: source.metadata ?? {},
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function personalProfile(profile: TaxProfile): PersonalProfile | null {
  if (!profile.name) return null;
  const [firstName = '', ...rest] = profile.name.split(' ');

  return {
    id: 'legacy_personal',
    taxProfileId: profile.id ?? 'legacy_profile',
    firstName,
    middleName: null,
    lastName: rest.join(' ') || 'Taxpayer',
    suffix: null,
    dateOfBirth: null,
    ssnLast4: null,
    phone: null,
    email: null,
    isBlind: false,
    isDisabled: false,
    isUsCitizen: true,
    isResidentAlien: false,
    hasItin: false,
    itinLast4: null,
    canBeClaimedAsDependent: null,
    hasValidTaxpayerIdentification: null,
    hasValidSocialSecurityNumber: null,
    metadata: { legacyProfile: true },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function filingProfile(profile: TaxProfile): FilingProfile {
  return {
    id: 'legacy_filing',
    taxProfileId: profile.id ?? 'legacy_profile',
    filingStatus: profile.filingStatus,
    efileConsent: false,
    priorYearAgiCents: null,
    priorYearPin: null,
    identityProtectionPin: null,
    directDepositRouting: null,
    directDepositAccount: null,
    directDepositType: null,
    maritalStatusAtYearEnd: null,
    spouseDeathDate: null,
    remarriageDate: null,
    filesJointReturn: null,
    livedApartFromSpouseLastSixMonths: null,
    spouseWasNonresidentAlien: null,
    electedToTreatNonresidentSpouseAsResident: null,
    spouseItemizesDeductions: null,
    eligibleToFileJointInYearOfSpouseDeath: null,
    taxpayerPaidHomeCostsCents: null,
    totalHomeCostsCents: null,
    metadata: { legacyProfile: true },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function businessProfile(profile: TaxProfile): BusinessProfileEntry[] {
  const hasBusinessIncome = profile.incomeSources.some((source) => source.type === '1099_nec' || source.type === '1099_misc');
  if (!hasBusinessIncome && profile.entityType === 'other') return [];

  return [
    {
      id: 'legacy_business',
      taxProfileId: profile.id ?? 'legacy_profile',
      businessEntityId: null,
      businessName: profile.name ?? 'Business activity',
      entityType: profile.entityType === 'other' ? 'sole_proprietorship' : profile.entityType,
      taxClassification:
        profile.entityType === 'llc'
          ? 'disregarded_entity'
          : profile.entityType === 'other'
            ? 'sole_proprietorship'
            : profile.entityType,
      industry: null,
      occupation: null,
      naicsCode: null,
      businessActivity: null,
      isCreator: false,
      isAgency: false,
      isRealtor: false,
      isTrucker: false,
      isFarmer: false,
      isFisherman: false,
      isAirbnbHost: false,
      einLast4: null,
      stateOfFormation: profile.state,
      startDate: null,
      endDate: null,
      usesHomeOffice: profile.deductions.some((deduction) => deduction.category === 'home_office'),
      homeOfficeSqft: null,
      homeTotalSqft: null,
      accountingMethod: 'cash',
      hasEmployees: false,
      has1099Contractors: false,
      sortOrder: 0,
      metadata: { legacyProfile: true },
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];
}

function stateResidency(profile: TaxProfile): StateResidencyPeriod {
  return {
    id: 'legacy_residency',
    taxProfileId: profile.id ?? 'legacy_profile',
    stateCode: profile.state,
    locality: null,
    residencyType: 'resident',
    startDate: `${profile.taxYear}-01-01`,
    endDate: null,
    isDomicile: true,
    isPrimary: true,
    workedInState: true,
    incomeEarnedInStateCents: null,
    hasLocalIncomeTax: false,
    localTaxJurisdiction: null,
    hasReciprocityAgreement: false,
    reciprocityWithState: null,
    allocationPercent: 1,
    sortOrder: 0,
    metadata: { legacyProfile: true },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function applyDeduction(preferences: DeductionPreferences, deduction: TaxProfileDeduction) {
  const amount = cents(deduction.amount);
  switch (deduction.category) {
    case 'home_office':
      preferences.homeOfficeDeductionCents += amount;
      preferences.expenseCategories.push('home_office');
      break;
    case 'travel':
      preferences.travelDeductionCents += amount;
      preferences.expenseCategories.push('travel');
      break;
    case 'equipment':
      preferences.equipmentDeductionCents += amount;
      preferences.expenseCategories.push('equipment');
      break;
    case 'charity':
      preferences.charitableCashCents += amount;
      preferences.expenseCategories.push('charity');
      break;
    case 'medical':
      preferences.medicalExpensesCents += amount;
      preferences.expenseCategories.push('medical');
      break;
    case 'education':
      preferences.educatorExpensesCents += amount;
      preferences.expenseCategories.push('education');
      break;
    case 'business':
    case 'other':
      preferences.otherBusinessDeductionCents += amount;
      preferences.expenseCategories.push(deduction.category);
      break;
  }
}

function deductionPreferences(profile: TaxProfile): DeductionPreferences {
  const preferences: DeductionPreferences = {
    id: 'legacy_deductions',
    taxProfileId: profile.id ?? 'legacy_profile',
    deductionMethodPreference: profile.deductions.length > 0 ? 'itemized' : 'undecided',
    mortgageInterestCents: 0,
    stateLocalTaxesCents: 0,
    propertyTaxesCents: 0,
    charitableCashCents: 0,
    charitableNoncashCents: 0,
    medicalExpensesCents: 0,
    studentLoanInterestCents: 0,
    educatorExpensesCents: 0,
    homeOfficeDeductionCents: 0,
    vehicleDeductionCents: 0,
    travelDeductionCents: 0,
    equipmentDeductionCents: 0,
    otherBusinessDeductionCents: 0,
    expenseCategories: [],
    hasHsa: false,
    hsaContributionCents: 0,
    hasFsa: false,
    fsaContributionCents: 0,
    metadata: { legacyProfile: true },
    createdAt: NOW,
    updatedAt: NOW,
  };

  profile.deductions.forEach((deduction) => applyDeduction(preferences, deduction));
  preferences.expenseCategories = Array.from(new Set(preferences.expenseCategories));
  return preferences;
}

function evidenceRecords(profile: TaxProfile): ValidationEvidenceRecord[] {
  return profile.deductions
    .filter((deduction) => deduction.evidenceUrl)
    .map((deduction, index) => ({
      entityType: 'deduction',
      entityId: deduction.id ?? `legacy_deduction_${index}`,
      label: deduction.description ?? `${deduction.category} evidence`,
      status: 'uploaded',
      source: 'document',
    }));
}

export function adaptTaxProfileToScenarioProfile(profile: TaxProfile): ScenarioDetectionProfile {
  return {
    taxProfileId: profile.id,
    taxYear: profile.taxYear,
    personal: personalProfile(profile),
    filing: filingProfile(profile),
    household: { members: [] },
    income: {
      sources: profile.incomeSources.map((source, index) => incomeSource(source, index, profile)),
    },
    business: {
      businesses: businessProfile(profile),
    },
    assets: { assets: [] },
    investments: { accounts: [] },
    rentals: { properties: [] },
    stateResidency: {
      periods: [stateResidency(profile)],
    },
    deductions: {
      preferences: deductionPreferences(profile),
    },
    specialSituations: null,
  };
}

export function runEnterpriseTaxIntelligence(profile: TaxProfile): EnterpriseTaxIntelligenceBundle {
  const scenarioProfile = adaptTaxProfileToScenarioProfile(profile);
  const scenarios = detectTaxpayerScenarios(scenarioProfile);
  const hasClaimedDeductions = profile.deductions.length > 0;
  const deductions = hasClaimedDeductions
    ? discoverDeductions({
        profile: scenarioProfile,
        scenarios,
      })
    : undefined;
  const federal = runFederalTaxIntelligence({
    profile: scenarioProfile,
    scenarios,
    deductions,
  });
  const states = runStateIntelligence({
    profile: scenarioProfile,
    federal,
  });
  const validation = runValidationAuditConfidence({
    profile: scenarioProfile,
    scenarios,
    deductions,
    federal,
    states,
    evidence: evidenceRecords(profile),
    priorYear: {
      grossIncomeCents: profile.lastYearTaxLiability ? Math.round(profile.lastYearTaxLiability * 100 / 0.15) : undefined,
      totalDeductionCents: undefined,
      stateCodes: [profile.state],
      filingStatus: profile.filingStatus,
    },
  });

  return {
    profile: scenarioProfile,
    scenarios,
    deductions,
    federal,
    states,
    validation,
  };
}

export function validationRecommendations(validation: ValidationAuditConfidenceSummary): TaxRecommendation[] {
  return validation.validationIssues
    .filter((issue) => issue.severity === 'blocking' || issue.severity === 'error' || issue.severity === 'warning')
    .slice(0, 6)
    .map((issue): TaxRecommendation => ({
      id: `validation-${issue.id}`,
      category: 'risk',
      priority: issue.blocksFiling || issue.severity === 'blocking' || issue.severity === 'error' ? 'high' : 'medium',
      title: issue.blocksFiling ? 'Filing blocker' : 'Validation review',
      rationale: issue.message,
      estimatedImpact: 0,
      confidence: confidenceBand(100 - issue.confidenceImpact),
      riskLevel: riskLevel(issue.auditRiskImpact * 4),
      nextAction: issue.recommendation,
      source: `validation.${issue.engine}`,
    }));
}

function planningScopeRecommendation(output: AIReadyTaxOutput): TaxRecommendation | undefined {
  if (output.calculationScope.filingReady) return undefined;

  return {
    id: 'legacy-planning-result-not-filing-ready',
    category: 'risk',
    priority: 'high',
    title: 'Planning estimate — filing review required',
    rationale: output.calculationScope.reasons[0] ?? 'This tax result is planning-only and cannot be used to file or direct a payment.',
    estimatedImpact: 0,
    confidence: 'low',
    riskLevel: 'high',
    nextAction: 'Use owner-scoped, source-reconciled tax facts and a release-approved calculation package before filing or making an estimated payment.',
    source: 'tax-engine.calculation-scope',
  };
}

export function applyEnterpriseValidation(
  output: AIReadyTaxOutput,
  intelligence: EnterpriseTaxIntelligenceBundle,
): AIReadyTaxOutput {
  const validation = intelligence.validation;
  const planningRecommendation = planningScopeRecommendation(output);
  const isFilingReady = output.calculationScope.filingReady;

  return {
    ...output,
    // A validation score cannot upgrade a legacy planning model into a filing
    // result. Keep the user-facing confidence and risk honest until an
    // approved accuracy adapter supplies the actual calculation.
    confidence: isFilingReady ? confidenceBand(validation.confidenceScore) : 'low',
    riskLevel: isFilingReady ? riskLevel(validation.auditRiskScore) : 'high',
    recommendations: [
      ...(planningRecommendation ? [planningRecommendation] : []),
      ...validationRecommendations(validation),
      ...output.recommendations,
    ],
    validation,
    intelligence,
  };
}
