import {
  ALL_STATE_CODES,
  getStateTaxRuleSet2026,
  type StateCode,
} from '@/data/tax/2026/states/income-tax';
import type { FilingStatus, TaxRuleReference, TaxYear } from '@/data/tax';
import type { ScenarioDetectionProfile } from '@/engines/scenarios';
import { calculateStateIncomeTax } from '@/features/tax-engine/calculators/state/calculate-state-tax';
import { resolveReciprocity } from '@/features/tax-engine/calculators/state/state-resolver';
import {
  getStateIntelligenceRule,
  getStateIntelligenceRules,
  STATE_INTELLIGENCE_REGISTRY_VERSION,
} from './registry';
import type {
  StateAllocationResult,
  StateAuditRecord,
  StateIncomeAllocationInput,
  StateIntelligenceFacts,
  StateIntelligenceInput,
  StateIntelligenceSummary,
  StateOutput,
  StateRelocationProjection,
  StateResidencyResult,
  StateSimulationResult,
  StateSurfaceOutputs,
  StateValidationIssue,
  StateValidationStatus,
} from './types';

const DEFAULT_RELOCATION_TARGETS: StateCode[] = ['TX', 'FL', 'NV', 'TN', 'WA'];
const DEFAULT_PROJECTION_YEARS = [5, 10];
const VALID_FILING_STATUSES: FilingStatus[] = ['single', 'married_jointly', 'married_separately', 'head_of_household'];

function positive(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

function score(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function rate(value: number): number {
  return Number(value.toFixed(4));
}

function fromCents(value: number | null | undefined): number {
  return money(positive(value) / 100);
}

function normalizeTaxYear(value: number | TaxYear | undefined): TaxYear {
  return value === 2024 || value === 2025 || value === 2026 ? value : 2026;
}

function normalizeFilingStatus(value: string | undefined): FilingStatus {
  return VALID_FILING_STATUSES.includes(value as FilingStatus) ? (value as FilingStatus) : 'single';
}

function normalizeStateCode(value: string | null | undefined): StateCode | null {
  const normalized = value?.toUpperCase();
  return normalized && ALL_STATE_CODES.includes(normalized as StateCode) ? (normalized as StateCode) : null;
}

function allocationPercent(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return value > 1 ? Math.min(1, value / 100) : Math.max(0, Math.min(1, value));
}

function sourceReferences(stateCode?: StateCode): TaxRuleReference[] {
  if (!stateCode) return getStateIntelligenceRules()[0]?.sourceReferences ?? [];
  return getStateIntelligenceRule(stateCode)?.sourceReferences ?? [];
}

function auditRecord(
  id: string,
  engine: StateAuditRecord['engine'],
  stateCode: StateCode | undefined,
  inputs: Record<string, unknown>,
  formulaLogic: string[],
  outputs: Record<string, unknown>,
  validationStatus: StateValidationStatus,
  confidenceScore: number,
): StateAuditRecord {
  return {
    id,
    engine,
    stateCode,
    inputs,
    ruleReferences: sourceReferences(stateCode),
    formulaLogic,
    outputs,
    validationStatus,
    confidenceScore,
  };
}

function collectProfileGrossIncome(profile?: ScenarioDetectionProfile): number {
  const incomeSources = profile?.income?.sources ?? [];
  const explicitIncome = incomeSources.reduce((sum, source) => sum + fromCents(source.amountCents), 0);
  const rentalIncome = (profile?.rentals?.properties ?? []).reduce(
    (sum, property) => sum + fromCents(property.grossRentalIncomeCents),
    0,
  );
  const investmentGains = (profile?.investments?.accounts ?? []).reduce(
    (sum, account) => sum + fromCents(account.realizedGainsCents),
    0,
  );

  return money(explicitIncome + rentalIncome + investmentGains);
}

function collectProfileLongTermCapitalGains(profile?: ScenarioDetectionProfile): number {
  return money(
    (profile?.investments?.accounts ?? []).reduce((sum, account) => sum + fromCents(account.realizedGainsCents), 0),
  );
}

function collectProfilePayrollWages(profile?: ScenarioDetectionProfile): number {
  return money(
    (profile?.income?.sources ?? [])
      .filter((source) => source.incomeType === 'w2')
      .reduce((sum, source) => sum + fromCents(source.amountCents), 0),
  );
}

function buildFacts(input: StateIntelligenceInput): Required<Omit<StateIntelligenceFacts, 'allocations' | 'relocationTargets' | 'projectionYears'>> & {
  allocations: StateIncomeAllocationInput[];
  relocationTargets: StateCode[];
  projectionYears: number[];
} {
  const profile = input.profile;
  const federal = input.federal;
  const facts = input.facts ?? {};
  const profileGrossIncome = collectProfileGrossIncome(profile);
  const grossIncome = positive(facts.grossIncome ?? federal?.income.grossIncome ?? profileGrossIncome);
  const federalAgi = positive(facts.federalAgi ?? federal?.taxableIncomeBreakdown.adjustedGrossIncome ?? grossIncome);
  const federalTaxableIncome = positive(facts.federalTaxableIncome ?? federal?.taxableIncome ?? federalAgi);
  const longTermCapitalGains = positive(
    facts.longTermCapitalGains ?? federal?.income.longTermCapitalGains ?? collectProfileLongTermCapitalGains(profile),
  );
  const payrollWages = positive(facts.payrollWages ?? collectProfilePayrollWages(profile));
  const primaryState =
    normalizeStateCode(facts.primaryState) ??
    normalizeStateCode(profile?.stateResidency?.periods.find((period) => period.isPrimary)?.stateCode) ??
    normalizeStateCode(profile?.stateResidency?.periods[0]?.stateCode) ??
    'TX';
  const relocationTargets = (facts.relocationTargets ?? DEFAULT_RELOCATION_TARGETS)
    .map(normalizeStateCode)
    .filter((stateCode): stateCode is StateCode => Boolean(stateCode));
  const projectionYears = (facts.projectionYears ?? DEFAULT_PROJECTION_YEARS).filter(
    (year) => Number.isInteger(year) && year > 0,
  );

  return {
    taxYear: normalizeTaxYear(facts.taxYear ?? federal?.taxYear ?? profile?.taxYear),
    filingStatus: normalizeFilingStatus(facts.filingStatus ?? federal?.filingStatus ?? profile?.filing?.filingStatus ?? undefined),
    grossIncome,
    federalAgi,
    federalTaxableIncome,
    payrollWages,
    longTermCapitalGains,
    primaryState,
    allocations: facts.allocations ?? [],
    relocationTargets,
    projectionYears: projectionYears.length > 0 ? projectionYears : DEFAULT_PROJECTION_YEARS,
  };
}

export function detectStateResidency(input: StateIntelligenceInput): StateResidencyResult[] {
  const facts = buildFacts(input);
  const profilePeriods = input.profile?.stateResidency?.periods ?? [];

  if (profilePeriods.length === 0) {
    return [
      {
        stateCode: facts.primaryState,
        residencyType: 'resident',
        allocationPercent: 1,
        isDomicile: true,
        workedInState: true,
        locality: null,
      },
    ];
  }

  return profilePeriods
    .map((period): StateResidencyResult | null => {
      const stateCode = normalizeStateCode(period.stateCode);
      if (!stateCode) return null;

      return {
        stateCode,
        residencyType: period.residencyType,
        allocationPercent: allocationPercent(period.allocationPercent),
        startDate: period.startDate,
        endDate: period.endDate,
        isDomicile: period.isDomicile || period.isPrimary,
        workedInState: period.workedInState,
        locality: period.localTaxJurisdiction ?? period.locality,
      };
    })
    .filter((period): period is StateResidencyResult => Boolean(period));
}

function mapIncomeType(incomeType: string | undefined): StateIncomeAllocationInput['incomeType'] {
  switch (incomeType) {
    case 'w2':
      return 'w2';
    case '1099_nec':
    case '1099_k':
    case '1099_misc':
    case 'self_employment':
      return 'business';
    case 'rental':
      return 'rental';
    case 'partnership_k1':
    case 's_corp_k1':
    case 'trust_k1':
      return 'partnership';
    case 'crypto':
    case 'stock_gains':
    case 'stock_losses':
    case 'dividends_ordinary':
    case 'dividends_qualified':
    case 'interest':
      return 'investment';
    case 'retirement_distribution':
      return 'retirement';
    default:
      return 'other';
  }
}

function profileAllocations(profile: ScenarioDetectionProfile | undefined, primaryState: StateCode): StateIncomeAllocationInput[] {
  const incomeAllocations = (profile?.income?.sources ?? [])
    .map((source): StateIncomeAllocationInput | null => {
      const stateCode = normalizeStateCode(source.stateCode) ?? primaryState;
      const income = fromCents(source.amountCents);
      if (income <= 0) return null;

      return {
        stateCode,
        income,
        incomeType: mapIncomeType(source.incomeType),
        locality: source.locality,
        residentStateCode: primaryState,
        workStateCode: source.incomeType === 'w2' ? stateCode : undefined,
      };
    })
    .filter((allocation): allocation is StateIncomeAllocationInput => Boolean(allocation));

  const rentalAllocations = (profile?.rentals?.properties ?? [])
    .map((property): StateIncomeAllocationInput | null => {
      const stateCode = normalizeStateCode(property.stateCode);
      const income = fromCents(property.grossRentalIncomeCents);
      if (!stateCode || income <= 0) return null;

      return {
        stateCode,
        income,
        incomeType: 'rental',
        locality: property.city,
        residencyType: stateCode === primaryState ? 'resident' : 'nonresident',
      };
    })
    .filter((allocation): allocation is StateIncomeAllocationInput => Boolean(allocation));

  return [...incomeAllocations, ...rentalAllocations];
}

export function allocateStateIncome(
  input: StateIntelligenceInput,
  residency: StateResidencyResult[] = detectStateResidency(input),
): StateAllocationResult[] {
  const facts = buildFacts(input);
  const explicitAllocations = facts.allocations.length > 0 ? facts.allocations : profileAllocations(input.profile, facts.primaryState);
  const sourceAllocations =
    explicitAllocations.length > 0
      ? explicitAllocations
      : residency.map((period): StateIncomeAllocationInput => ({
          stateCode: period.stateCode,
          income: facts.federalAgi,
          allocationPercent: period.allocationPercent,
          incomeType: 'other',
          locality: period.locality,
          residencyType: period.residencyType,
        }));

  return sourceAllocations
    .map((allocation): StateAllocationResult | null => {
      const sourceState = normalizeStateCode(allocation.stateCode);
      if (!sourceState) return null;

      const percent = allocationPercent(allocation.allocationPercent);
      const allocatedIncome = money(positive(allocation.income) * percent);
      const residentState = normalizeStateCode(allocation.residentStateCode);
      const workState = normalizeStateCode(allocation.workStateCode) ?? sourceState;
      const incomeType = allocation.incomeType ?? 'other';
      const canApplyReciprocity =
        residentState !== null && (incomeType === 'w2' || incomeType === 'remote_work') && workState !== residentState;
      const reciprocity = canApplyReciprocity ? resolveReciprocity(residentState, workState) : null;
      const taxableStateCode = reciprocity?.taxableState ?? sourceState;
      const matchedResidency = residency.find((period) => period.stateCode === taxableStateCode);

      return {
        stateCode: sourceState,
        allocatedIncome,
        incomeType,
        allocationPercent: percent,
        locality: allocation.locality ?? matchedResidency?.locality,
        residencyType: allocation.residencyType ?? matchedResidency?.residencyType ?? 'nonresident',
        reciprocityApplied: Boolean(reciprocity?.hasReciprocity),
        taxableStateCode,
        explanation:
          reciprocity?.explanation ??
          `${money(percent * 100)}% of ${sourceState} ${incomeType} income is modeled as taxable to ${taxableStateCode}.`,
      };
    })
    .filter((allocation): allocation is StateAllocationResult => Boolean(allocation));
}

function outputResidency(stateCode: StateCode, residency: StateResidencyResult[], allocations: StateAllocationResult[]): StateResidencyResult {
  const matched = residency.find((period) => period.stateCode === stateCode);
  if (matched) return matched;

  const workedInState = allocations.some(
    (allocation) => allocation.stateCode === stateCode || allocation.taxableStateCode === stateCode,
  );

  return {
    stateCode,
    residencyType: 'nonresident',
    allocationPercent: 0,
    isDomicile: false,
    workedInState,
    locality: allocations.find((allocation) => allocation.taxableStateCode === stateCode)?.locality,
  };
}

function stateFilingRequirements(
  stateCode: StateCode,
  allocatedIncome: number,
  stateTaxLiability: number,
  capitalGainsTax: number,
): string[] {
  const rule = getStateIntelligenceRule(stateCode);
  const ruleSet = rule?.ruleSet;
  if (!rule || !ruleSet) return [`${stateCode} filing requirement data is missing.`];

  if (!ruleSet.hasStateTax) {
    if (stateCode === 'WA' && capitalGainsTax > 0) {
      return ['Washington capital gains tax filing review is required.'];
    }

    return ['No broad individual income tax return is modeled for ordinary income.'];
  }

  if (allocatedIncome <= 0 && stateTaxLiability <= 0) {
    return ['No state-source income is modeled; monitor filing thresholds and withholding refund needs.'];
  }

  return rule.filingRequirementRules;
}

function requiredStateForms(stateCode: StateCode, output: { localTax: number; capitalGainsTax: number; allocatedIncome: number }): string[] {
  const rule = getStateIntelligenceRule(stateCode);
  if (!rule) return [`${stateCode} form mapping review`];

  const forms = [...rule.formRules];
  if (output.localTax > 0 && !forms.some((form) => form.toLowerCase().includes('local'))) {
    forms.push(`${stateCode} local income tax form review`);
  }
  if (stateCode === 'WA' && output.capitalGainsTax > 0 && !forms.some((form) => form.toLowerCase().includes('capital'))) {
    forms.push('Washington capital gains tax return review');
  }
  if (output.allocatedIncome <= 0 && !rule.ruleSet.hasStateTax) {
    return forms.filter((form) => form.includes('No broad') || form.includes('capital'));
  }

  return forms;
}

function stateDeductions(stateCode: StateCode, filingStatus: FilingStatus): { labels: string[]; estimatedAmount: number } {
  const rule = getStateIntelligenceRule(stateCode);
  const ruleSet = rule?.ruleSet;
  if (!rule || !ruleSet) return { labels: [`${stateCode} deduction review`], estimatedAmount: 0 };

  const standardDeduction = ruleSet.standardDeduction[filingStatus] ?? 0;
  const personalExemption = ruleSet.personalExemption[filingStatus] ?? 0;
  const labels: string[] = [];

  if (standardDeduction > 0) labels.push('State standard deduction');
  if (personalExemption > 0) labels.push('State personal exemption');
  if (ruleSet.capitalGainsTreatment === 'deduction') labels.push('Capital gains deduction review');
  if (ruleSet.retirementIncomeTreatment && ruleSet.retirementIncomeTreatment !== 'No broad individual wage income tax.') {
    labels.push('Retirement income treatment review');
  }
  if (labels.length === 0) labels.push(...rule.deductionRules);

  return {
    labels: Array.from(new Set(labels)),
    estimatedAmount: money(standardDeduction + personalExemption),
  };
}

function stateCredits(stateCode: StateCode, allocations: StateAllocationResult[]): string[] {
  const rule = getStateIntelligenceRule(stateCode);
  const credits = rule?.creditRules ?? [`${stateCode} credit review`];

  if (allocations.some((allocation) => allocation.stateCode !== allocation.taxableStateCode)) {
    return Array.from(new Set([...credits, 'Resident credit or reciprocal wage-state refund review']));
  }

  if (allocations.some((allocation) => allocation.residencyType === 'nonresident')) {
    return Array.from(new Set([...credits, 'Credit for taxes paid to another state review']));
  }

  return credits;
}

function missingStateInformation(
  stateCode: StateCode,
  stateResidency: StateResidencyResult,
  stateAllocations: StateAllocationResult[],
  globalIssues: StateValidationIssue[],
): string[] {
  const ruleSet = getStateTaxRuleSet2026(stateCode);
  const missing: string[] = [];

  if (!stateResidency.startDate && stateResidency.residencyType !== 'nonresident') {
    missing.push('Residency start date');
  }

  if (stateResidency.residencyType === 'part_year_resident' && !stateResidency.endDate) {
    missing.push('Part-year move date or residency end date');
  }

  if ((ruleSet?.localIncomeTaxes.length ?? 0) > 0 && stateAllocations.some((allocation) => allocation.allocatedIncome > 0)) {
    const hasLocality = Boolean(stateResidency.locality) || stateAllocations.some((allocation) => Boolean(allocation.locality));
    if (!hasLocality) {
      missing.push('Local tax jurisdiction');
    }
  }

  if (stateAllocations.length === 0 && stateResidency.allocationPercent > 0) {
    missing.push('State income allocation');
  }

  globalIssues
    .filter((issue) => issue.stateCode === stateCode)
    .forEach((issue) => {
      const normalizedIssue = issue.message.toLowerCase();
      const isDuplicate = missing.some((item) => normalizedIssue.includes(item.toLowerCase()));
      if (!isDuplicate) {
        missing.push(issue.message);
      }
    });

  return Array.from(new Set(missing));
}

function stateValidationStatus(missingInformation: string[], warnings: string[], issues: StateValidationIssue[]): StateValidationStatus {
  if (issues.some((issue) => issue.severity === 'error')) return 'error';
  if (missingInformation.length > 0 || warnings.length > 0 || issues.some((issue) => issue.severity === 'warning')) return 'warning';
  return 'valid';
}

function confidenceForState(
  missingInformation: string[],
  warnings: string[],
  stateAllocations: StateAllocationResult[],
  validationStatus: StateValidationStatus,
): number {
  const reciprocityBoost = stateAllocations.some((allocation) => allocation.reciprocityApplied) ? 4 : 0;
  const validationPenalty = validationStatus === 'error' ? 35 : validationStatus === 'warning' ? 8 : 0;

  return score(95 + reciprocityBoost - missingInformation.length * 7 - warnings.length * 4 - validationPenalty);
}

function validateStateFacts(residency: StateResidencyResult[], allocations: StateAllocationResult[]): StateValidationIssue[] {
  const issues: StateValidationIssue[] = [];

  if (residency.length === 0) {
    issues.push({
      id: 'state_residency_missing',
      severity: 'error',
      message: 'At least one state residency period or primary state is required.',
    });
  }

  const residentLikePeriods = residency.filter((period) => period.residencyType !== 'nonresident');
  const allocationTotal = residentLikePeriods.reduce((sum, period) => sum + period.allocationPercent, 0);
  if (residentLikePeriods.length > 1 && Math.abs(allocationTotal - 1) > 0.02) {
    issues.push({
      id: 'state_residency_allocation_mismatch',
      severity: 'warning',
      message: `Residency allocation totals ${money(allocationTotal * 100)}%, not 100%.`,
    });
  }

  residency.forEach((period) => {
    if (!period.startDate && period.residencyType !== 'nonresident') {
      issues.push({
        id: `${period.stateCode.toLowerCase()}_residency_start_missing`,
        severity: 'warning',
        stateCode: period.stateCode,
        message: 'Residency start date is missing.',
      });
    }
  });

  allocations.forEach((allocation) => {
    if (allocation.allocatedIncome <= 0) {
      issues.push({
        id: `${allocation.stateCode.toLowerCase()}_allocation_income_missing`,
        severity: 'warning',
        stateCode: allocation.taxableStateCode,
        message: `${allocation.stateCode} income allocation is zero or missing.`,
      });
    }
  });

  return issues;
}

function buildStateOutput(
  stateCode: StateCode,
  input: StateIntelligenceInput,
  facts: ReturnType<typeof buildFacts>,
  residency: StateResidencyResult[],
  allocations: StateAllocationResult[],
  validationIssues: StateValidationIssue[],
): StateOutput {
  const rule = getStateIntelligenceRule(stateCode);
  const ruleSet = rule?.ruleSet ?? getStateTaxRuleSet2026(stateCode);
  if (!rule || !ruleSet) {
    throw new Error(`Unsupported state code: ${stateCode}`);
  }

  const stateAllocations = allocations.filter((allocation) => allocation.taxableStateCode === stateCode);
  const stateResidency = outputResidency(stateCode, residency, allocations);
  const allocatedIncome = money(
    stateAllocations.length > 0
      ? stateAllocations.reduce((sum, allocation) => sum + allocation.allocatedIncome, 0)
      : facts.federalAgi * stateResidency.allocationPercent,
  );
  const longTermCapitalGains = money(
    stateAllocations.length > 0
      ? stateAllocations.reduce((sum, allocation) => {
          const matchingInput = input.facts?.allocations?.find(
            (candidate) => normalizeStateCode(candidate.stateCode) === allocation.stateCode,
          );
          return sum + positive(matchingInput?.longTermCapitalGains);
        }, 0) || facts.longTermCapitalGains * Math.max(stateResidency.allocationPercent, stateAllocations[0]?.allocationPercent ?? 1)
      : facts.longTermCapitalGains * stateResidency.allocationPercent,
  );
  const locality = stateResidency.locality ?? stateAllocations.find((allocation) => allocation.locality)?.locality ?? undefined;
  const calculation = calculateStateIncomeTax(allocatedIncome, stateCode, facts.filingStatus, {
    inputIsPreDeductionIncome: true,
    locality: locality ?? undefined,
    residencyType: stateResidency.residencyType,
    longTermCapitalGains,
    credits: stateAllocations.reduce((sum, allocation) => {
      const matchingInput = input.facts?.allocations?.find(
        (candidate) => normalizeStateCode(candidate.stateCode) === allocation.stateCode,
      );
      return sum + positive(matchingInput?.credits);
    }, 0),
    payrollWages: facts.payrollWages * Math.max(stateResidency.allocationPercent, stateAllocations[0]?.allocationPercent ?? 1),
  });
  const stateIncomeTax = positive(calculation.stateIncomeTax);
  const localTax = positive(calculation.localIncomeTax);
  const payrollTax = positive(calculation.payrollTax);
  const capitalGainsTax = positive(calculation.capitalGainsTax);
  const creditsApplied = positive(calculation.creditsApplied);
  const deductionInfo = stateDeductions(stateCode, facts.filingStatus);
  const stateIssues = validationIssues.filter((issue) => issue.stateCode === stateCode);
  const missingInformation = missingStateInformation(stateCode, stateResidency, stateAllocations, validationIssues);
  const validationStatus = stateValidationStatus(missingInformation, calculation.warnings ?? [], stateIssues);
  const confidenceScore = confidenceForState(missingInformation, calculation.warnings ?? [], stateAllocations, validationStatus);
  const requiredForms = requiredStateForms(stateCode, {
    localTax,
    capitalGainsTax,
    allocatedIncome,
  });
  const filingRequirements = stateFilingRequirements(
    stateCode,
    allocatedIncome,
    calculation.grossTax,
    capitalGainsTax,
  );
  const auditTrail = [
    auditRecord(
      `state-${stateCode.toLowerCase()}-liability`,
      'state_rule_registry',
      stateCode,
      { allocatedIncome, filingStatus: facts.filingStatus, locality, longTermCapitalGains },
      [
        'Resolve annual state rule set from registry.',
        'Apply residency and allocation facts before calculating state liability.',
        'Use existing state calculator for bracket, local, payroll, and capital gains components.',
      ],
      {
        stateTaxLiability: calculation.grossTax,
        stateIncomeTax,
        localTax,
        payrollTax,
        capitalGainsTax,
      },
      validationStatus,
      confidenceScore,
    ),
    auditRecord(
      `state-${stateCode.toLowerCase()}-forms`,
      'form_mapping',
      stateCode,
      { filingRequirements, localTax, capitalGainsTax },
      ['Map state and local filing obligations to return form queue candidates.'],
      { requiredForms },
      validationStatus,
      confidenceScore,
    ),
  ];

  return {
    stateCode,
    stateName: rule.stateName,
    stateTaxLiability: money(calculation.grossTax),
    effectiveStateTaxRate: rate(calculation.effectiveRate),
    creditsApplied: money(creditsApplied),
    deductionsApplied: money(Math.min(allocatedIncome, deductionInfo.estimatedAmount)),
    filingRequirements,
    requiredForms,
    confidenceScore,
    missingInformation,
    validationStatus,
    taxableIncome: money(calculation.taxableIncome),
    stateIncomeTax: money(stateIncomeTax),
    localTax: money(localTax),
    payrollTax: money(payrollTax),
    capitalGainsTax: money(capitalGainsTax),
    residency: stateResidency,
    allocations: stateAllocations,
    deductions: deductionInfo.labels,
    credits: stateCredits(stateCode, stateAllocations),
    auditTrail,
  };
}

function stateCompareRows(facts: ReturnType<typeof buildFacts>): StateSurfaceOutputs['stateCompare']['rows'] {
  return getStateIntelligenceRules()
    .map((entry) => {
      const result = calculateStateIncomeTax(facts.federalAgi, entry.stateCode, facts.filingStatus, {
        inputIsPreDeductionIncome: true,
        longTermCapitalGains: facts.longTermCapitalGains,
        payrollWages: facts.payrollWages,
      });
      const filingComplexity =
        (entry.ruleSet.hasStateTax ? 2 : 0) +
        entry.ruleSet.localIncomeTaxes.length +
        (entry.ruleSet.capitalGainsTreatment === 'surcharge' ? 1 : 0);

      return {
        stateCode: entry.stateCode,
        stateName: entry.stateName,
        totalTax: money(result.grossTax),
        effectiveRate: rate(result.effectiveRate),
        localTax: money(positive(result.localIncomeTax)),
        creditsApplied: money(positive(result.creditsApplied)),
        filingComplexity,
        confidenceScore: entry.ruleSet.hasStateTax ? 86 : 92,
      };
    })
    .sort((a, b) => a.totalTax - b.totalTax || a.filingComplexity - b.filingComplexity || a.stateCode.localeCompare(b.stateCode));
}

function buildSimulationResult(stateCode: StateCode, facts: ReturnType<typeof buildFacts>): StateSimulationResult {
  const result = calculateStateIncomeTax(facts.federalAgi, stateCode, facts.filingStatus, {
    inputIsPreDeductionIncome: true,
    longTermCapitalGains: facts.longTermCapitalGains,
    payrollWages: facts.payrollWages,
  });

  return {
    stateCode,
    projectedTaxLiability: money(result.grossTax),
    projectedEffectiveRate: rate(result.effectiveRate),
    assumptions: [
      'Federal AGI is held constant for state comparison.',
      'No state-specific credits are assumed unless already provided.',
      'Local taxes are excluded unless a locality is known.',
    ],
  };
}

function filingComplexity(stateCode: StateCode): number {
  const ruleSet = getStateTaxRuleSet2026(stateCode);
  if (!ruleSet) return 3;
  return (ruleSet.hasStateTax ? 2 : 0) + ruleSet.localIncomeTaxes.length + ruleSet.payrollTaxes.length;
}

function buildRelocationProjections(
  fromState: StateCode,
  targets: StateCode[],
  facts: ReturnType<typeof buildFacts>,
): StateRelocationProjection[] {
  const base = calculateStateIncomeTax(facts.federalAgi, fromState, facts.filingStatus, {
    inputIsPreDeductionIncome: true,
    longTermCapitalGains: facts.longTermCapitalGains,
    payrollWages: facts.payrollWages,
  });

  return targets
    .filter((target) => target !== fromState)
    .flatMap((target) => {
      const targetResult = calculateStateIncomeTax(facts.federalAgi, target, facts.filingStatus, {
        inputIsPreDeductionIncome: true,
        longTermCapitalGains: facts.longTermCapitalGains,
        payrollWages: facts.payrollWages,
      });
      const annualTaxDifference = money(base.grossTax - targetResult.grossTax);

      return facts.projectionYears.map((years) => ({
        fromState,
        toState: target,
        years,
        annualTaxDifference,
        projectedDifference: money(annualTaxDifference * years),
        filingComplexityDelta: filingComplexity(target) - filingComplexity(fromState),
        residencyRisk: targetResult.warnings?.length ? 'warning' : 'valid',
      }));
    });
}

function buildSurfaces(
  states: StateOutput[],
  facts: ReturnType<typeof buildFacts>,
  validationIssues: StateValidationIssue[],
  auditTrail: StateAuditRecord[],
): StateSurfaceOutputs {
  const formQueue = Array.from(
    new Set(
      states
        .filter((state) => state.stateTaxLiability > 0 || state.localTax > 0 || state.capitalGainsTax > 0 || state.residency.residencyType !== 'nonresident')
        .flatMap((state) => state.requiredForms),
    ),
  );
  const filingStates = states
    .filter((state) => state.stateTaxLiability > 0 || state.localTax > 0 || state.capitalGainsTax > 0 || state.residency.residencyType !== 'nonresident')
    .map((state) => state.stateCode);
  const highestRiskState =
    states.find((state) => state.validationStatus === 'error')?.stateCode ??
    states.find((state) => state.validationStatus === 'warning')?.stateCode;
  const totalStateTax = money(states.reduce((sum, state) => sum + state.stateTaxLiability, 0));
  const averageConfidence = states.length > 0 ? score(states.reduce((sum, state) => sum + state.confidenceScore, 0) / states.length) : 0;

  return {
    stateCompare: {
      rows: stateCompareRows(facts),
    },
    dashboard: {
      totalStateTax,
      stateCount: states.length,
      highestRiskState,
      averageConfidence,
    },
    simulations: {
      futureStateSimulations: facts.relocationTargets.map((target) => buildSimulationResult(target, facts)),
      relocationProjections: buildRelocationProjections(facts.primaryState, facts.relocationTargets, facts),
    },
    reports: {
      summaryLines: states.map(
        (state) =>
          `${state.stateName}: ${state.validationStatus} with $${state.stateTaxLiability.toLocaleString()} modeled state liability and ${state.confidenceScore}% confidence.`,
      ),
      auditTrailIds: auditTrail.map((record) => record.id),
    },
    taxReturns: {
      formQueue,
      filingStates,
      validationIssues,
    },
  };
}

function summaryStatus(issues: StateValidationIssue[], states: StateOutput[]): StateValidationStatus {
  if (issues.some((issue) => issue.severity === 'error') || states.some((state) => state.validationStatus === 'error')) return 'error';
  if (issues.some((issue) => issue.severity === 'warning') || states.some((state) => state.validationStatus === 'warning')) return 'warning';
  return 'valid';
}

function targetStateCodes(
  residency: StateResidencyResult[],
  allocations: StateAllocationResult[],
  facts: ReturnType<typeof buildFacts>,
): StateCode[] {
  return Array.from(
    new Set([
      facts.primaryState,
      ...residency.map((period) => period.stateCode),
      ...allocations.map((allocation) => allocation.taxableStateCode),
      ...allocations.map((allocation) => allocation.stateCode),
    ]),
  );
}

export function runStateIntelligence(input: StateIntelligenceInput): StateIntelligenceSummary {
  const facts = buildFacts(input);
  const residency = detectStateResidency(input);
  const allocations = allocateStateIncome(input, residency);
  const validationIssues = validateStateFacts(residency, allocations);
  const registryAudit = auditRecord(
    'state-registry-coverage',
    'state_rule_registry',
    undefined,
    { taxYear: facts.taxYear },
    ['Load annual state intelligence registry for all 50 states and Washington DC.'],
    { supportedJurisdictions: getStateIntelligenceRules().length, registryVersion: STATE_INTELLIGENCE_REGISTRY_VERSION },
    getStateIntelligenceRules().length === 51 ? 'valid' : 'error',
    getStateIntelligenceRules().length === 51 ? 100 : 45,
  );
  const residencyAudit = auditRecord(
    'state-residency-detection',
    'residency',
    undefined,
    { periods: residency },
    ['Normalize profile residency periods, primary state, domicile, work-state, and allocation facts.'],
    { residencyStates: residency.map((period) => period.stateCode) },
    validationIssues.some((issue) => issue.id === 'state_residency_missing') ? 'error' : 'valid',
    validationIssues.some((issue) => issue.id === 'state_residency_missing') ? 45 : 92,
  );
  const allocationAudit = auditRecord(
    'state-income-allocation',
    'multi_state_allocation',
    undefined,
    { allocations },
    ['Explicit allocation facts are used first; profile income states and residency percentages are fallback sources.'],
    {
      taxableStates: Array.from(new Set(allocations.map((allocation) => allocation.taxableStateCode))),
      totalAllocatedIncome: money(allocations.reduce((sum, allocation) => sum + allocation.allocatedIncome, 0)),
    },
    validationIssues.some((issue) => issue.id.includes('allocation')) ? 'warning' : 'valid',
    validationIssues.some((issue) => issue.id.includes('allocation')) ? 82 : 94,
  );
  const states = targetStateCodes(residency, allocations, facts).map((stateCode) =>
    buildStateOutput(stateCode, input, facts, residency, allocations, validationIssues),
  );
  const auditTrail = [registryAudit, residencyAudit, allocationAudit, ...states.flatMap((state) => state.auditTrail)];
  const status = summaryStatus(validationIssues, states);
  const confidenceScore = states.length > 0 ? score(states.reduce((sum, state) => sum + state.confidenceScore, 0) / states.length) : 0;
  const surfaces = buildSurfaces(states, facts, validationIssues, auditTrail);

  return {
    taxYear: facts.taxYear,
    registryVersion: STATE_INTELLIGENCE_REGISTRY_VERSION,
    states,
    residency,
    allocations,
    validation: {
      status,
      issues: validationIssues,
    },
    confidenceScore,
    auditTrail,
    surfaces,
    totals: {
      totalStateTaxLiability: money(states.reduce((sum, state) => sum + state.stateTaxLiability, 0)),
      totalLocalTax: money(states.reduce((sum, state) => sum + state.localTax, 0)),
      totalCreditsApplied: money(states.reduce((sum, state) => sum + state.creditsApplied, 0)),
      totalDeductionsApplied: money(states.reduce((sum, state) => sum + state.deductionsApplied, 0)),
    },
  };
}
