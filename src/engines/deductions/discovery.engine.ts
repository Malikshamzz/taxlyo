import { detectTaxpayerScenarios } from '@/engines/scenarios';
import type { ScenarioDetectionProfile, ScenarioDetectionSummary } from '@/engines/scenarios';
import { DEDUCTION_REGISTRY, DEDUCTION_REGISTRY_VERSION } from './registry';
import type {
  DeductionClaimInput,
  DeductionConfidenceBand,
  DeductionDefinition,
  DeductionDiscoveryInput,
  DeductionDiscoveryResult,
  DeductionDiscoverySummary,
  DeductionEligibilityStatus,
  DeductionEvidenceRecord,
  DeductionEvidenceRequirement,
  DeductionEvidenceStatus,
  DeductionKnowledgeGraph,
  DeductionOpportunity,
  DeductionOptimizationInput,
  DeductionOptimizationResult,
  DeductionRiskLevel,
  DeductionSurfaceOutput,
} from './types';

type DeductionContext = {
  profile: ScenarioDetectionProfile;
  scenarios: ScenarioDetectionSummary;
  scenarioIds: Set<string>;
  stateCodes: Set<string>;
  grossIncomeCents: number;
  claimedAmountCents: Map<string, number>;
  evidence: Map<string, DeductionEvidenceRecord[]>;
  searchableText: string;
  optimization?: DeductionOptimizationInput;
};

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function confidenceBand(score: number): DeductionConfidenceBand {
  if (score >= 80) return 'high';
  if (score >= 55) return 'medium';
  return 'low';
}

function riskLevel(score: number): DeductionRiskLevel {
  if (score >= 70) return 'high';
  if (score >= 40) return 'medium';
  return 'low';
}

function evidenceWeight(status: DeductionEvidenceStatus): number {
  switch (status) {
    case 'verified':
      return 1;
    case 'uploaded':
      return 0.85;
    case 'self_reported':
      return 0.55;
    case 'missing':
      return 0.15;
  }
}

function collectSearchableText(profile: ScenarioDetectionProfile, claims: DeductionClaimInput[]): string {
  return [
    JSON.stringify(profile.deductions?.preferences ?? {}),
    JSON.stringify(profile.income?.sources ?? []),
    JSON.stringify(profile.business?.businesses ?? []),
    JSON.stringify(profile.rentals?.properties ?? []),
    JSON.stringify(profile.assets?.assets ?? []),
    JSON.stringify(profile.investments?.accounts ?? []),
    JSON.stringify(claims),
  ].join(' ').toLowerCase();
}

function collectStateCodes(profile: ScenarioDetectionProfile): Set<string> {
  return new Set(
    [
      ...(profile.stateResidency?.periods ?? []).map((period) => period.stateCode),
      ...(profile.income?.sources ?? []).map((source) => source.stateCode),
      ...(profile.rentals?.properties ?? []).map((property) => property.stateCode),
      ...(profile.assets?.assets ?? []).map((asset) => asset.stateCode),
    ]
      .filter((stateCode): stateCode is string => Boolean(stateCode))
      .map((stateCode) => stateCode.toUpperCase()),
  );
}

function grossIncomeCents(profile: ScenarioDetectionProfile): number {
  return (profile.income?.sources ?? []).reduce((sum, source) => sum + Math.max(0, source.amountCents), 0);
}

function addClaim(map: Map<string, number>, deductionId: string, amountCents: number | null | undefined) {
  if (!amountCents || amountCents <= 0) return;
  map.set(deductionId, (map.get(deductionId) ?? 0) + amountCents);
}

function buildClaimedAmountMap(profile: ScenarioDetectionProfile, claims: DeductionClaimInput[]): Map<string, number> {
  const map = new Map<string, number>();

  for (const claim of claims) {
    addClaim(map, claim.deductionId, claim.amountCents);
  }

  const preferences = profile.deductions?.preferences;
  if (preferences) {
    addClaim(map, 'itemized.mortgage_interest', preferences.mortgageInterestCents);
    addClaim(map, 'itemized.property_tax', preferences.propertyTaxesCents);
    addClaim(map, 'itemized.state_local_tax', preferences.stateLocalTaxesCents);
    addClaim(map, 'itemized.charitable_cash', preferences.charitableCashCents);
    addClaim(map, 'itemized.charitable_noncash', preferences.charitableNoncashCents);
    addClaim(map, 'itemized.medical_expenses', preferences.medicalExpensesCents);
    addClaim(map, 'above_line.student_loan_interest', preferences.studentLoanInterestCents);
    addClaim(map, 'above_line.educator_expenses', preferences.educatorExpensesCents);
    addClaim(map, 'above_line.hsa', preferences.hsaContributionCents);
    addClaim(map, 'business.home_office_actual', preferences.homeOfficeDeductionCents);
    addClaim(map, 'business.mileage', preferences.vehicleDeductionCents);
    addClaim(map, 'business.travel', preferences.travelDeductionCents);
    addClaim(map, 'business.equipment', preferences.equipmentDeductionCents);
  }

  for (const property of profile.rentals?.properties ?? []) {
    addClaim(map, 'rental.repairs', property.repairsMaintenanceCents);
    addClaim(map, 'rental.insurance', property.insuranceCents);
    addClaim(map, 'rental.management_fees', property.managementFeesCents);
    addClaim(map, 'rental.utilities', property.utilitiesCents);
    addClaim(map, 'rental.mortgage_interest', property.mortgageInterestCents);
    addClaim(map, 'itemized.property_tax', property.propertyTaxCents);
  }

  for (const account of profile.investments?.accounts ?? []) {
    addClaim(map, 'investment.capital_loss_carryover', account.realizedLossesCents);
  }

  return map;
}

function evidenceMap(records: DeductionEvidenceRecord[]): Map<string, DeductionEvidenceRecord[]> {
  const map = new Map<string, DeductionEvidenceRecord[]>();
  for (const record of records) {
    const recordsForDeduction = map.get(record.deductionId) ?? [];
    recordsForDeduction.push(record);
    map.set(record.deductionId, recordsForDeduction);
  }
  return map;
}

function createContext(input: DeductionDiscoveryInput): DeductionContext {
  const scenarios = input.scenarios ?? detectTaxpayerScenarios(input.profile);
  const claimed = input.claimedDeductions ?? [];

  return {
    profile: input.profile,
    scenarios,
    scenarioIds: new Set(scenarios.scenarios.map((scenario) => scenario.scenarioId)),
    stateCodes: collectStateCodes(input.profile),
    grossIncomeCents: grossIncomeCents(input.profile),
    claimedAmountCents: buildClaimedAmountMap(input.profile, claimed),
    evidence: evidenceMap(input.evidence ?? []),
    searchableText: collectSearchableText(input.profile, claimed),
    optimization: input.optimization,
  };
}

function hasScenarioMatch(definition: DeductionDefinition, context: DeductionContext): boolean {
  return definition.scenarioMapping.some((scenarioId) => context.scenarioIds.has(scenarioId));
}

function hasKeywordMatch(definition: DeductionDefinition, context: DeductionContext): boolean {
  return definition.keywords.some((keyword) => context.searchableText.includes(keyword.toLowerCase()));
}

function hasEvidence(definition: DeductionDefinition, context: DeductionContext): boolean {
  return (context.evidence.get(definition.id) ?? []).length > 0;
}

function hasClaimedAmount(definition: DeductionDefinition, context: DeductionContext): boolean {
  return (context.claimedAmountCents.get(definition.id) ?? 0) > 0;
}

export function evaluateDeductionEligibility(definition: DeductionDefinition, context: DeductionContext): DeductionEligibilityStatus {
  const scenarioMatch = hasScenarioMatch(definition, context);
  const amountMatch = hasClaimedAmount(definition, context);
  const evidenceMatch = hasEvidence(definition, context);
  const keywordMatch = hasKeywordMatch(definition, context);

  if (definition.stateCode && !context.stateCodes.has(definition.stateCode)) {
    return 'not_eligible';
  }

  if (amountMatch && evidenceMatch) return 'eligible';
  if (amountMatch || evidenceMatch) return 'needs_info';
  if (definition.stateCode && context.stateCodes.has(definition.stateCode)) {
    return scenarioMatch || definition.scenarioMapping.length === 0 ? 'potential' : 'not_eligible';
  }
  if (scenarioMatch || keywordMatch) return 'potential';

  return 'not_eligible';
}

export function evaluateDeductionEvidence(
  definition: DeductionDefinition,
  context: DeductionContext,
): Array<DeductionEvidenceRequirement & { status: DeductionEvidenceStatus }> {
  const records = context.evidence.get(definition.id) ?? [];

  return definition.requiredEvidence.map((requirement) => {
    const record = records.find((item) => item.evidenceId === requirement.id) ??
      records.find((item) => item.evidenceId === 'general');
    return {
      ...requirement,
      status: record?.status ?? 'missing',
    };
  });
}

export function scoreDeductionConfidence(
  definition: DeductionDefinition,
  context: DeductionContext,
  eligibilityStatus: DeductionEligibilityStatus,
  evidence: Array<DeductionEvidenceRequirement & { status: DeductionEvidenceStatus }>,
): number {
  if (eligibilityStatus === 'not_eligible') return 0;

  const scenarioScore = hasScenarioMatch(definition, context) ? 100 : definition.stateCode ? 70 : 40;
  const amountScore = hasClaimedAmount(definition, context) ? 100 : 35;
  const evidenceScore = evidence.length > 0
    ? evidence.reduce((sum, item) => sum + evidenceWeight(item.status) * 100, 0) / evidence.length
    : 70;
  const stateScore = definition.stateCode ? (context.stateCodes.has(definition.stateCode) ? 100 : 0) : 80;

  return clampScore(scenarioScore * 0.3 + amountScore * 0.25 + evidenceScore * 0.35 + stateScore * 0.1);
}

export function scoreDeductionRisk(
  definition: DeductionDefinition,
  context: DeductionContext,
  evidence: Array<DeductionEvidenceRequirement & { status: DeductionEvidenceStatus }>,
): number {
  const amount = context.claimedAmountCents.get(definition.id) ?? 0;
  const incomeRatio = context.grossIncomeCents > 0 ? amount / context.grossIncomeCents : 0;
  const missingRequired = evidence.filter((item) => item.required && item.status === 'missing').length;

  let score = 10;
  if (definition.riskThresholds.mediumAmountToIncomeRatio && incomeRatio >= definition.riskThresholds.mediumAmountToIncomeRatio) {
    score += 25;
  }
  if (definition.riskThresholds.highAmountToIncomeRatio && incomeRatio >= definition.riskThresholds.highAmountToIncomeRatio) {
    score += 35;
  }
  score += Math.min(35, missingRequired * 12);
  if (definition.riskThresholds.auditTags.includes('crypto') || definition.riskThresholds.auditTags.includes('vehicle_log')) {
    score += 8;
  }
  if (definition.riskThresholds.missingEvidenceRisk === 'high' && missingRequired > 0) {
    score += 12;
  }

  return clampScore(score);
}

function estimatedSavings(definition: DeductionDefinition, context: DeductionContext): number {
  const claimedAmount = context.claimedAmountCents.get(definition.id) ?? 0;
  const basis = claimedAmount > 0 ? claimedAmount : definition.defaultEstimatedAmountCents;
  return Math.round(basis * definition.defaultTaxBenefitRate);
}

export function optimizeDeduction(
  definition: DeductionDefinition,
  context: DeductionContext,
): DeductionOptimizationResult | undefined {
  if (!definition.optimizationGroup) return undefined;

  if (definition.optimizationGroup === 'home_office') {
    const homeOffice = context.optimization?.homeOffice;
    const simplified = Math.min(homeOffice?.officeSquareFeet ?? 0, 300) * 500;
    const actual = homeOffice?.actualExpenseCents ?? context.claimedAmountCents.get('business.home_office_actual') ?? 0;
    if (simplified <= 0 && actual <= 0) return undefined;

    return {
      group: 'home_office',
      recommendation: actual >= simplified ? 'Use actual home office method for the higher modeled deduction.' : 'Use simplified home office method for the higher modeled deduction.',
      estimatedBestAmountCents: Math.max(actual, simplified),
      alternatives: [
        { label: 'Actual method', amountCents: actual },
        { label: 'Simplified method', amountCents: simplified },
      ],
    };
  }

  if (definition.optimizationGroup === 'vehicle') {
    const vehicle = context.optimization?.vehicle;
    const mileageRate = vehicle?.standardMileageRateCents ?? 0;
    const mileage = (vehicle?.businessMiles ?? 0) * mileageRate;
    const actual = vehicle?.actualExpenseCents ?? context.claimedAmountCents.get('business.vehicle_actual') ?? 0;
    if (mileage <= 0 && actual <= 0) return undefined;

    return {
      group: 'vehicle',
      recommendation: mileage >= actual ? 'Use standard mileage method for the higher modeled deduction.' : 'Use actual vehicle expense method for the higher modeled deduction.',
      estimatedBestAmountCents: Math.max(mileage, actual),
      alternatives: [
        { label: 'Standard mileage', amountCents: mileage },
        { label: 'Actual vehicle expenses', amountCents: actual },
      ],
    };
  }

  if (definition.optimizationGroup === 'retirement') {
    const retirement = context.optimization?.retirement;
    const current = retirement?.annualContributionCents ?? 0;
    const potential = retirement?.potentialContributionCents ?? definition.defaultEstimatedAmountCents;
    if (potential <= current) return undefined;

    return {
      group: 'retirement',
      recommendation: 'Review additional deductible retirement contribution capacity before filing.',
      estimatedBestAmountCents: potential,
      alternatives: [
        { label: 'Current contribution', amountCents: current },
        { label: 'Potential contribution', amountCents: potential },
      ],
    };
  }

  return undefined;
}

export function findDeductionOpportunities(
  definition: DeductionDefinition,
  context: DeductionContext,
  eligibilityStatus: DeductionEligibilityStatus,
  evidence: Array<DeductionEvidenceRequirement & { status: DeductionEvidenceStatus }>,
  optimization: DeductionOptimizationResult | undefined,
): DeductionOpportunity[] {
  const opportunities: DeductionOpportunity[] = [];
  const claimedAmount = context.claimedAmountCents.get(definition.id) ?? 0;
  const missingRequiredEvidence = evidence.filter((item) => item.required && item.status === 'missing');

  if ((eligibilityStatus === 'potential' || eligibilityStatus === 'needs_info') && claimedAmount === 0) {
    opportunities.push({
      type: 'missing_amount',
      message: `Enter an amount for ${definition.name} to validate the deduction opportunity.`,
      estimatedSavingsCents: estimatedSavings(definition, context),
    });
  }

  if (missingRequiredEvidence.length > 0) {
    opportunities.push({
      type: 'missing_evidence',
      message: `Attach evidence for ${missingRequiredEvidence.map((item) => item.label).join(', ')}.`,
      estimatedSavingsCents: Math.round(estimatedSavings(definition, context) * 0.35),
    });
  }

  if (optimization) {
    opportunities.push({
      type: 'optimization',
      message: optimization.recommendation,
      estimatedSavingsCents: Math.round(optimization.estimatedBestAmountCents * definition.defaultTaxBenefitRate),
    });
  }

  if (definition.stateCode) {
    opportunities.push({
      type: 'state_review',
      message: `Review ${definition.name} for state-specific treatment.`,
      estimatedSavingsCents: estimatedSavings(definition, context),
    });
  }

  return opportunities;
}

export function discoverStateDeductions(context: DeductionContext, registry: DeductionDefinition[] = DEDUCTION_REGISTRY): DeductionDefinition[] {
  return registry.filter((definition) => definition.stateCode && context.stateCodes.has(definition.stateCode));
}

export function buildDeductionKnowledgeGraph(registry: DeductionDefinition[] = DEDUCTION_REGISTRY): DeductionKnowledgeGraph {
  const deductions = registry.map((deduction) => deduction.id);
  const scenarios = unique(registry.flatMap((deduction) => deduction.scenarioMapping));
  const forms = unique(registry.flatMap((deduction) => deduction.requiredForms));
  const evidence = unique(registry.flatMap((deduction) => deduction.requiredEvidence.map((item) => item.id)));
  const states = unique(registry.flatMap((deduction) => deduction.stateVariations.map((item) => item.stateCode)));
  const authorities = unique(registry.flatMap((deduction) => deduction.irsAuthority.map((item) => item.id)));

  return {
    nodes: { deductions, scenarios, forms, evidence, states, authorities },
    edges: registry.flatMap((deduction) => [
      ...deduction.scenarioMapping.map((scenarioId) => ({
        from: deduction.id,
        to: scenarioId,
        type: 'maps_to_scenario' as const,
      })),
      ...deduction.requiredForms.map((form) => ({
        from: deduction.id,
        to: form,
        type: 'requires_form' as const,
      })),
      ...deduction.requiredEvidence.map((item) => ({
        from: deduction.id,
        to: item.id,
        type: 'requires_evidence' as const,
      })),
      ...deduction.stateVariations.map((variation) => ({
        from: deduction.id,
        to: variation.stateCode,
        type: 'has_state_variation' as const,
      })),
      ...deduction.irsAuthority.map((authority) => ({
        from: deduction.id,
        to: authority.id,
        type: 'cites_authority' as const,
      })),
    ]),
  };
}

function buildSurfaceOutput(results: DeductionDiscoveryResult[]): DeductionSurfaceOutput {
  const eligible = results.filter((result) => result.eligibilityStatus === 'eligible' || result.eligibilityStatus === 'potential');
  const needsInfo = results.filter((result) => result.eligibilityStatus === 'needs_info' || result.missingInformation.length > 0);
  const highRisk = results.filter((result) => result.riskLevel === 'high');
  const topOpportunities = results
    .flatMap((result) => result.opportunities)
    .sort((a, b) => b.estimatedSavingsCents - a.estimatedSavingsCents)
    .slice(0, 8);

  return {
    dashboard: {
      availableCount: eligible.length,
      needsInfoCount: needsInfo.length,
      highRiskCount: highRisk.length,
      estimatedSavingsCents: results.reduce((sum, result) => sum + result.estimatedSavingsCents, 0),
      topOpportunities,
    },
    deductions: {
      discovered: results,
      eligible,
      needsInfo,
      highRisk,
    },
    reports: {
      summaryLines: results.slice(0, 12).map((result) => `${result.deductionName}: ${result.eligibilityStatus}, confidence ${result.confidenceScore}%.`),
      evidenceGaps: unique(results.flatMap((result) => result.missingInformation)).slice(0, 20),
      optimizationSummary: results
        .filter((result) => result.optimization)
        .map((result) => `${result.deductionName}: ${result.optimization?.recommendation}`),
    },
    simulations: {
      scenarioAdjustments: results
        .filter((result) => result.estimatedSavingsCents > 0)
        .sort((a, b) => Number(Boolean(b.optimization)) - Number(Boolean(a.optimization)) || b.estimatedSavingsCents - a.estimatedSavingsCents)
        .slice(0, 20)
        .map((result) => ({
          deductionId: result.deductionId,
          label: result.deductionName,
          estimatedSavingsCents: result.estimatedSavingsCents,
        })),
    },
    taxReturns: {
      formQueue: unique(results.flatMap((result) => result.associatedForms)).sort(),
      evidenceChecklist: unique(results.flatMap((result) => result.requiredEvidence.map((item) => item.label))).sort(),
      reviewFlags: unique(highRisk.flatMap((result) => result.missingInformation.length > 0 ? result.missingInformation : result.riskLevel)).sort(),
    },
  };
}

export function discoverDeductions(
  input: DeductionDiscoveryInput,
  registry: DeductionDefinition[] = DEDUCTION_REGISTRY,
): DeductionDiscoverySummary {
  const context = createContext(input);

  const results = registry
    .map((definition): DeductionDiscoveryResult | null => {
      const eligibilityStatus = evaluateDeductionEligibility(definition, context);
      if (eligibilityStatus === 'not_eligible') return null;

      const evidence = evaluateDeductionEvidence(definition, context);
      const confidenceScore = scoreDeductionConfidence(definition, context, eligibilityStatus, evidence);
      const riskScore = scoreDeductionRisk(definition, context, evidence);
      const optimization = optimizeDeduction(definition, context);
      const opportunities = findDeductionOpportunities(definition, context, eligibilityStatus, evidence, optimization);
      const missingInformation = evidence
        .filter((item) => item.required && item.status === 'missing')
        .map((item) => item.label);

      return {
        deductionId: definition.id,
        deductionName: definition.name,
        category: definition.category,
        eligibilityStatus,
        confidenceScore,
        confidenceBand: confidenceBand(confidenceScore),
        riskScore,
        riskLevel: riskLevel(riskScore),
        estimatedSavingsCents: estimatedSavings(definition, context),
        requiredEvidence: evidence,
        missingInformation,
        associatedForms: definition.requiredForms,
        opportunities,
        optimization,
        stateVariations: definition.stateVariations,
        scenarioIds: definition.scenarioMapping.filter((scenarioId) => context.scenarioIds.has(scenarioId)),
      };
    })
    .filter((result): result is DeductionDiscoveryResult => Boolean(result))
    .sort((a, b) => b.estimatedSavingsCents - a.estimatedSavingsCents || b.confidenceScore - a.confidenceScore);

  const surfaces = buildSurfaceOutput(results);

  return {
    registryVersion: DEDUCTION_REGISTRY_VERSION,
    taxYear: input.profile.taxYear ?? 2026,
    results,
    knowledgeGraph: buildDeductionKnowledgeGraph(registry),
    surfaces,
    totals: {
      eligibleCount: results.filter((result) => result.eligibilityStatus === 'eligible').length,
      potentialCount: results.filter((result) => result.eligibilityStatus === 'potential').length,
      needsInfoCount: results.filter((result) => result.eligibilityStatus === 'needs_info').length,
      highRiskCount: results.filter((result) => result.riskLevel === 'high').length,
      estimatedSavingsCents: results.reduce((sum, result) => sum + result.estimatedSavingsCents, 0),
      missingEvidenceCount: results.reduce(
        (sum, result) => sum + result.requiredEvidence.filter((item) => item.required && item.status === 'missing').length,
        0,
      ),
    },
  };
}
