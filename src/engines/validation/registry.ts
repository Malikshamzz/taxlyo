import type { TaxRuleReference } from '@/data/tax';
import type { ValidationEngineId, ValidationRuleDefinition } from './types';

export const VALIDATION_REGISTRY_VERSION = '2026.phase6.1';
export const VALIDATION_REGISTRY_TAX_YEAR = 2026;

export const VALIDATION_AUTHORITIES = {
  publication501: {
    authority: 'IRS',
    title: 'Publication 501, Dependents, Standard Deduction, and Filing Information',
    url: 'https://www.irs.gov/publications/p501',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  scheduleC: {
    authority: 'IRS',
    title: 'About Schedule C (Form 1040), Profit or Loss from Business',
    url: 'https://www.irs.gov/forms-pubs/about-schedule-c-form-1040',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  scheduleSE: {
    authority: 'IRS',
    title: 'About Schedule SE (Form 1040), Self-Employment Tax',
    url: 'https://www.irs.gov/forms-pubs/about-schedule-se-form-1040',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  form8949: {
    authority: 'IRS',
    title: 'Instructions for Form 8949, Sales and Other Dispositions of Capital Assets',
    url: 'https://www.irs.gov/instructions/i8949',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  scheduleD: {
    authority: 'IRS',
    title: 'Instructions for Schedule D (Form 1040)',
    url: 'https://www.irs.gov/instructions/i1040sd',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  homeOffice: {
    authority: 'IRS',
    title: 'Topic No. 509, Business Use of Home',
    url: 'https://www.irs.gov/taxtopics/tc509',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  publication587: {
    authority: 'IRS',
    title: 'Publication 587, Business Use of Your Home',
    url: 'https://www.irs.gov/publications/p587',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  digitalAssets: {
    authority: 'IRS',
    title: 'Taxpayers need to report crypto and other digital asset transactions',
    url: 'https://www.irs.gov/newsroom/taxpayers-need-to-report-crypto-other-digital-asset-transactions-on-their-tax-return',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  stateAgencies: {
    authority: 'STATE',
    title: 'Federation of Tax Administrators state tax agency directory',
    url: 'https://taxadmin.org/tax-agencies/',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
  internalPolicy: {
    authority: 'INTERNAL_POLICY',
    title: 'TaxLayer validation, audit, and confidence policy',
    url: 'internal://taxlayer/validation-audit-confidence',
    effectiveTaxYear: 2026,
    retrievedAt: '2026-07-03',
  },
} satisfies Record<string, TaxRuleReference>;

export const VALIDATION_ENGINE_SEQUENCE: ValidationEngineId[] = [
  'input_validation',
  'missing_information',
  'contradiction_detection',
  'eligibility_validation',
  'irs_rule_validation',
  'cross_form_validation',
  'deduction_risk',
  'audit_exposure',
  'confidence',
  'evidence_verification',
  'tax_readiness',
  'return_completeness',
  'anomaly_detection',
  'explainability',
  'analytics_dashboard',
];

export const VALIDATION_RULE_REGISTRY: ValidationRuleDefinition[] = [
  {
    id: 'input.non_negative_amounts',
    engine: 'input_validation',
    category: 'income_sources',
    title: 'Amounts must be non-negative and structurally valid.',
    severity: 'blocking',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: true,
  },
  {
    id: 'missing.identity',
    engine: 'missing_information',
    category: 'filing_status',
    title: 'Taxpayer identity and filing status data are required for filing.',
    severity: 'blocking',
    sourceReferences: [VALIDATION_AUTHORITIES.publication501],
    blocksFiling: true,
  },
  {
    id: 'contradiction.filing_household',
    engine: 'contradiction_detection',
    category: 'filing_status',
    title: 'Filing status must agree with spouse and household facts.',
    severity: 'blocking',
    sourceReferences: [VALIDATION_AUTHORITIES.publication501],
    blocksFiling: true,
  },
  {
    id: 'eligibility.credits_dependents',
    engine: 'eligibility_validation',
    category: 'credits',
    title: 'Dependent-based credits require qualifying household facts.',
    severity: 'error',
    sourceReferences: [VALIDATION_AUTHORITIES.publication501],
    blocksFiling: true,
  },
  {
    id: 'irs.home_office',
    engine: 'irs_rule_validation',
    category: 'deductions',
    title: 'Home office deductions require exclusive and regular business use support.',
    severity: 'error',
    sourceReferences: [VALIDATION_AUTHORITIES.homeOffice, VALIDATION_AUTHORITIES.publication587],
    blocksFiling: true,
  },
  {
    id: 'cross_form.schedule_c_schedule_se',
    engine: 'cross_form_validation',
    category: 'forms',
    title: 'Schedule C self-employment activity must coordinate with Schedule SE.',
    severity: 'error',
    sourceReferences: [VALIDATION_AUTHORITIES.scheduleC, VALIDATION_AUTHORITIES.scheduleSE],
    blocksFiling: true,
  },
  {
    id: 'cross_form.digital_assets',
    engine: 'cross_form_validation',
    category: 'crypto_data',
    title: 'Digital asset dispositions must coordinate Form 8949 and Schedule D.',
    severity: 'error',
    sourceReferences: [VALIDATION_AUTHORITIES.form8949, VALIDATION_AUTHORITIES.scheduleD, VALIDATION_AUTHORITIES.digitalAssets],
    blocksFiling: true,
  },
  {
    id: 'risk.deduction_ratios',
    engine: 'deduction_risk',
    category: 'deductions',
    title: 'Large deductions relative to income require evidence and review.',
    severity: 'warning',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: false,
  },
  {
    id: 'audit.exposure',
    engine: 'audit_exposure',
    category: 'system',
    title: 'Audit exposure combines missing evidence, high-risk patterns, and validation severity.',
    severity: 'warning',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: false,
  },
  {
    id: 'confidence.scoring',
    engine: 'confidence',
    category: 'system',
    title: 'Confidence score must include validation, evidence, profile, scenario, deduction, federal, and state signals.',
    severity: 'info',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: false,
  },
  {
    id: 'evidence.required',
    engine: 'evidence_verification',
    category: 'evidence',
    title: 'Required evidence must be tracked as verified, uploaded, self-reported, missing, or rejected.',
    severity: 'error',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: true,
  },
  {
    id: 'readiness.return_gate',
    engine: 'tax_readiness',
    category: 'system',
    title: 'Return readiness blocks filing when required facts are absent or contradictory.',
    severity: 'blocking',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: true,
  },
  {
    id: 'return.forms_complete',
    engine: 'return_completeness',
    category: 'forms',
    title: 'Required forms and schedules must have supporting data before filing.',
    severity: 'error',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: true,
  },
  {
    id: 'anomaly.year_over_year',
    engine: 'anomaly_detection',
    category: 'anomaly',
    title: 'Material year-over-year changes require user confirmation.',
    severity: 'warning',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: false,
  },
  {
    id: 'explainability.required',
    engine: 'explainability',
    category: 'system',
    title: 'Every output must include an explanation trail.',
    severity: 'info',
    sourceReferences: [VALIDATION_AUTHORITIES.internalPolicy],
    blocksFiling: false,
  },
];

export function getValidationRule(ruleId: string): ValidationRuleDefinition | undefined {
  return VALIDATION_RULE_REGISTRY.find((rule) => rule.id === ruleId);
}

export function getValidationRulesForEngine(engine: ValidationEngineId): ValidationRuleDefinition[] {
  return VALIDATION_RULE_REGISTRY.filter((rule) => rule.engine === engine);
}

export function ruleSources(ruleId: string): TaxRuleReference[] {
  return getValidationRule(ruleId)?.sourceReferences ?? [VALIDATION_AUTHORITIES.internalPolicy];
}

