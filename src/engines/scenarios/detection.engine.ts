import { getStateTaxRuleSet2026 } from '@/data/tax/2026/states/income-tax';
import { SCENARIO_QUESTION_BANK, SCENARIO_REGISTRY, SCENARIO_REGISTRY_VERSION } from './registry';
import type {
  DynamicScenarioQuestion,
  ScenarioDefinition,
  ScenarioDetectionContext,
  ScenarioDetectionProfile,
  ScenarioDetectionSignals,
  ScenarioDetectionSummary,
  ScenarioModule,
  ScenarioOutput,
  ScenarioSignalResult,
} from './types';

const NO_INCOME_TAX_STATES = new Set(['AK', 'FL', 'NV', 'NH', 'SD', 'TN', 'TX', 'WA', 'WY']);

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function lower(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase() : '';
}

function textMatches(text: string, keywords: string[] | undefined): boolean {
  if (!keywords || keywords.length === 0) return false;
  return keywords.some((keyword) => text.includes(keyword.toLowerCase()));
}

function collectSearchableText(profile: ScenarioDetectionProfile): string {
  const textParts: string[] = [];

  for (const source of profile.income?.sources ?? []) {
    textParts.push(source.payerName ?? '', source.description ?? '', JSON.stringify(source.metadata ?? {}));
  }

  for (const business of profile.business?.businesses ?? []) {
    textParts.push(
      business.businessName ?? '',
      business.industry ?? '',
      business.occupation ?? '',
      business.naicsCode ?? '',
      business.businessActivity ?? '',
      JSON.stringify(business.metadata ?? {}),
    );
  }

  for (const asset of profile.assets?.assets ?? []) {
    textParts.push(
      asset.description ?? '',
      asset.vehicleMake ?? '',
      asset.vehicleModel ?? '',
      JSON.stringify(asset.metadata ?? {}),
    );
  }

  for (const rental of profile.rentals?.properties ?? []) {
    textParts.push(rental.propertyType, rental.addressLine1 ?? '', rental.city ?? '', JSON.stringify(rental.metadata ?? {}));
  }

  for (const investment of profile.investments?.accounts ?? []) {
    textParts.push(investment.institutionName ?? '', investment.accountNickname ?? '', JSON.stringify(investment.metadata ?? {}));
  }

  textParts.push(
    JSON.stringify(profile.personal?.metadata ?? {}),
    JSON.stringify(profile.filing?.metadata ?? {}),
    JSON.stringify(profile.deductions?.preferences.metadata ?? {}),
    JSON.stringify(profile.specialSituations?.situation.metadata ?? {}),
  );

  return textParts.join(' ').toLowerCase();
}

export function createScenarioDetectionContext(profile: ScenarioDetectionProfile): ScenarioDetectionContext {
  const stateCodes = unique(
    [
      ...(profile.stateResidency?.periods ?? []).map((period) => period.stateCode),
      ...(profile.income?.sources ?? []).map((source) => source.stateCode),
      ...(profile.rentals?.properties ?? []).map((property) => property.stateCode),
      ...(profile.assets?.assets ?? []).map((asset) => asset.stateCode),
    ]
      .filter((stateCode): stateCode is string => Boolean(stateCode))
      .map((stateCode) => stateCode.toUpperCase()),
  );

  return {
    profile,
    taxYear: profile.taxYear ?? 2026,
    incomeSources: profile.income?.sources ?? [],
    businesses: profile.business?.businesses ?? [],
    householdMembers: profile.household?.members ?? [],
    rentalProperties: profile.rentals?.properties ?? [],
    investmentAccounts: profile.investments?.accounts ?? [],
    assets: profile.assets?.assets ?? [],
    deductionPreferences: profile.deductions?.preferences ?? null,
    specialSituation: profile.specialSituations?.situation ?? null,
    stateCodes,
    searchableText: collectSearchableText(profile),
  };
}

function addSignal(results: ScenarioSignalResult[], matched: boolean, weight: number, evidence: string, dataConfidenceScores: number[] = []) {
  results.push({
    matched,
    weight,
    matchedWeight: matched ? weight : 0,
    evidence: matched ? [evidence] : [],
    dataConfidenceScores,
  });
}

function evaluateSignals(signals: ScenarioDetectionSignals, context: ScenarioDetectionContext): ScenarioSignalResult {
  const results: ScenarioSignalResult[] = [];

  if (signals.incomeTypes?.length) {
    const matchedSources = context.incomeSources.filter((source) => signals.incomeTypes?.includes(source.incomeType));
    addSignal(
      results,
      matchedSources.length > 0,
      0.32,
      `Matched income type: ${unique(matchedSources.map((source) => source.incomeType)).join(', ')}`,
      matchedSources.map((source) => source.confidenceScore ?? 0.8),
    );
  }

  if (signals.incomeSourceCountAtLeast) {
    addSignal(
      results,
      context.incomeSources.length >= signals.incomeSourceCountAtLeast,
      0.2,
      `Matched income source count: ${context.incomeSources.length}`,
    );
  }

  if (signals.incomePayerKeywords?.length) {
    const matched = context.incomeSources.some((source) => textMatches(lower(source.payerName), signals.incomePayerKeywords));
    addSignal(results, matched, 0.4, `Matched payer keyword: ${signals.incomePayerKeywords.join(', ')}`);
  }

  if (signals.incomeDescriptionKeywords?.length) {
    const matched = context.incomeSources.some((source) => textMatches(lower(source.description), signals.incomeDescriptionKeywords)) ||
      textMatches(context.searchableText, signals.incomeDescriptionKeywords);
    addSignal(results, matched, 0.4, `Matched income description keyword: ${signals.incomeDescriptionKeywords.join(', ')}`);
  }

  if (signals.businessEntityTypes?.length) {
    const matched = context.businesses.some((business) => signals.businessEntityTypes?.includes(business.entityType));
    addSignal(results, matched, 0.35, `Matched business entity type: ${signals.businessEntityTypes.join(', ')}`);
  }

  if (signals.taxClassifications?.length) {
    const matched = context.businesses.some((business) => signals.taxClassifications?.includes(business.taxClassification));
    addSignal(results, matched, 0.35, `Matched tax classification: ${signals.taxClassifications.join(', ')}`);
  }

  if (signals.businessFlags?.length) {
    const matched = context.businesses.some((business) =>
      signals.businessFlags?.some((flag) => Boolean(business[flag])),
    );
    addSignal(results, matched, 0.45, `Matched business flag: ${signals.businessFlags.join(', ')}`);
  }

  if (signals.businessTextKeywords?.length) {
    const businessText = context.businesses
      .map((business) =>
        [
          business.businessName,
          business.industry,
          business.occupation,
          business.naicsCode,
          business.businessActivity,
          JSON.stringify(business.metadata ?? {}),
        ].join(' '),
      )
      .join(' ')
      .toLowerCase();
    const matched = textMatches(businessText, signals.businessTextKeywords) || textMatches(context.searchableText, signals.businessTextKeywords);
    addSignal(results, matched, 0.55, `Matched business keyword: ${signals.businessTextKeywords.join(', ')}`);
  }

  if (signals.rentalPropertyTypes?.length) {
    const matched = context.rentalProperties.some((property) => signals.rentalPropertyTypes?.includes(property.propertyType));
    addSignal(results, matched, 0.45, `Matched rental property type: ${signals.rentalPropertyTypes.join(', ')}`);
  }

  if (signals.investmentAccountTypes?.length) {
    const matched = context.investmentAccounts.some((account) => signals.investmentAccountTypes?.includes(account.accountType));
    addSignal(results, matched, 0.4, `Matched investment account type: ${signals.investmentAccountTypes.join(', ')}`);
  }

  if (signals.assetTypes?.length) {
    const matched = context.assets.some((asset) => signals.assetTypes?.includes(asset.assetType));
    addSignal(results, matched, 0.4, `Matched asset type: ${signals.assetTypes.join(', ')}`);
  }

  if (signals.filingStatuses?.length) {
    const matched = Boolean(context.profile.filing?.filingStatus && signals.filingStatuses.includes(context.profile.filing.filingStatus));
    addSignal(results, matched, 0.55, `Matched filing status: ${context.profile.filing?.filingStatus ?? 'unknown'}`);
  }

  if (signals.householdRelationships?.length) {
    const matched = context.householdMembers.some((member) => signals.householdRelationships?.includes(member.relationship));
    addSignal(results, matched, 0.35, `Matched household relationship: ${signals.householdRelationships.join(', ')}`);
  }

  if (signals.householdFlags?.length) {
    const matched = context.householdMembers.some((member) => signals.householdFlags?.some((flag) => Boolean(member[flag])));
    addSignal(results, matched, 0.35, `Matched household flag: ${signals.householdFlags.join(', ')}`);
  }

  if (signals.deductionFlags?.length) {
    const matched = Boolean(
      context.deductionPreferences &&
        signals.deductionFlags.some((flag) => Boolean(context.deductionPreferences?.[flag])),
    );
    addSignal(results, matched, 0.45, `Matched deduction flag: ${signals.deductionFlags.join(', ')}`);
  }

  if (signals.deductionExpenseCategories?.length) {
    const categories = context.deductionPreferences?.expenseCategories ?? [];
    const matched = categories.some((category) => signals.deductionExpenseCategories?.includes(category));
    addSignal(results, matched, 0.35, `Matched deduction category: ${signals.deductionExpenseCategories.join(', ')}`);
  }

  if (signals.specialFlags?.length) {
    const matched = Boolean(context.specialSituation && signals.specialFlags.some((flag) => Boolean(context.specialSituation?.[flag])));
    addSignal(results, matched, 0.55, `Matched special situation: ${signals.specialFlags.join(', ')}`);
  }

  if (signals.stateCodes?.length) {
    const matched = context.stateCodes.some((stateCode) => signals.stateCodes?.includes(stateCode));
    addSignal(results, matched, 0.3, `Matched state: ${signals.stateCodes.join(', ')}`);
  }

  if (signals.multiState) {
    addSignal(results, context.stateCodes.length > 1 || (context.profile.stateResidency?.periods.length ?? 0) > 1, 0.35, 'Matched multi-state profile');
  }

  if (signals.workedInAnyState) {
    const matched = (context.profile.stateResidency?.periods ?? []).some((period) => period.workedInState);
    addSignal(results, matched, 0.25, 'Matched worked-in-state profile');
  }

  if (signals.hasLocalIncomeTax) {
    const matched = (context.profile.stateResidency?.periods ?? []).some((period) => period.hasLocalIncomeTax);
    addSignal(results, matched, 0.45, 'Matched local income tax jurisdiction');
  }

  if (signals.noIncomeTaxState) {
    const matched = context.stateCodes.some((stateCode) => NO_INCOME_TAX_STATES.has(stateCode));
    addSignal(results, matched, 0.45, 'Matched no-income-tax resident state');
  }

  if (signals.custom) {
    results.push(signals.custom(context));
  }

  const weight = results.reduce((sum, result) => sum + result.weight, 0);
  const matchedWeight = results.reduce((sum, result) => sum + result.matchedWeight, 0);
  const evidence = results.flatMap((result) => result.evidence);
  const dataConfidenceScores = results.flatMap((result) => result.dataConfidenceScores ?? []);

  return {
    matched: matchedWeight > 0,
    weight,
    matchedWeight,
    evidence,
    dataConfidenceScores,
  };
}

function scenarioConfidence(signalResult: ScenarioSignalResult): number {
  if (!signalResult.matched || signalResult.weight <= 0) return 0;

  const signalScore = (signalResult.matchedWeight / signalResult.weight) * 100;
  const dataScore = signalResult.dataConfidenceScores?.length
    ? (signalResult.dataConfidenceScores.reduce((sum, score) => sum + score, 0) / signalResult.dataConfidenceScores.length) * 100
    : 82;

  return clampScore(signalScore * 0.85 + dataScore * 0.15);
}

function scenarioReadiness(definition: ScenarioDefinition, context: ScenarioDetectionContext): { score: number; missing: string[] } {
  const missingRules = definition.missingInfoRules.filter((rule) => !rule.check(context));
  const requiredMissing = missingRules.filter((rule) => rule.severity === 'required').length;
  const recommendedMissing = missingRules.filter((rule) => rule.severity === 'recommended').length;
  const riskCount = definition.riskIndicators.length;

  return {
    score: clampScore(100 - requiredMissing * 16 - recommendedMissing * 8 - Math.min(riskCount, 4) * 2),
    missing: missingRules.map((rule) => rule.label),
  };
}

function stateConsiderations(definition: ScenarioDefinition, context: ScenarioDetectionContext): string[] {
  const considerations = [...definition.stateConsiderations];

  for (const stateCode of context.stateCodes) {
    const ruleSet = getStateTaxRuleSet2026(stateCode);
    if (!ruleSet) continue;

    if (!ruleSet.hasStateTax) {
      considerations.push(`${ruleSet.stateName}: no broad individual income tax.`);
    } else {
      considerations.push(`${ruleSet.stateName}: state income tax filing and allocation rules may apply.`);
    }

    if (ruleSet.localIncomeTaxes.length > 0) {
      considerations.push(`${ruleSet.stateName}: local income tax review may be required.`);
    }

    if (definition.stateRuleTriggers.some((trigger) => trigger.includes('franchise') || trigger.includes('llc'))) {
      if (ruleSet.annualFranchiseFee > 0) {
        considerations.push(`${ruleSet.stateName}: annual franchise or LLC fee review is required.`);
      }
    }

    if (definition.stateRuleTriggers.some((trigger) => trigger.includes('capital_gains'))) {
      considerations.push(`${ruleSet.stateName}: capital gains treatment is ${ruleSet.capitalGainsTreatment}.`);
    }

    if (definition.category === 'retirement') {
      considerations.push(`${ruleSet.stateName}: ${ruleSet.retirementIncomeTreatment}`);
    }
  }

  return unique(considerations);
}

function buildQuestionExpansion(scenarios: ScenarioOutput[], definitionsById: Map<string, ScenarioDefinition>): DynamicScenarioQuestion[] {
  const questionScenarioIds = new Map<string, Set<string>>();
  const questionModules = new Map<string, ScenarioModule>();

  for (const scenario of scenarios) {
    const definition = definitionsById.get(scenario.scenarioId);
    if (!definition) continue;

    for (const questionId of scenario.dynamicQuestionIds) {
      if (!questionScenarioIds.has(questionId)) {
        questionScenarioIds.set(questionId, new Set());
      }
      questionScenarioIds.get(questionId)?.add(scenario.scenarioId);
    }

    for (const rule of definition.missingInfoRules) {
      if (!rule.questionId || !scenario.missingInformation.includes(rule.label)) continue;
      if (!questionScenarioIds.has(rule.questionId)) {
        questionScenarioIds.set(rule.questionId, new Set());
      }
      questionScenarioIds.get(rule.questionId)?.add(scenario.scenarioId);
      questionModules.set(rule.questionId, rule.module);
    }
  }

  return Array.from(questionScenarioIds.entries())
    .map(([questionId, scenarioIds]) => {
      const bankQuestion = SCENARIO_QUESTION_BANK[questionId];
      return {
        id: questionId,
        module: bankQuestion?.module ?? questionModules.get(questionId) ?? 'risk_review',
        prompt: bankQuestion?.prompt ?? `Collect missing information for ${questionId}.`,
        priority: bankQuestion?.priority ?? 50,
        requiredForScenarioIds: Array.from(scenarioIds).sort(),
      };
    })
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
}

export function detectTaxpayerScenarios(
  profile: ScenarioDetectionProfile,
  registry: ScenarioDefinition[] = SCENARIO_REGISTRY,
): ScenarioDetectionSummary {
  const context = createScenarioDetectionContext(profile);
  const definitionsById = new Map(registry.map((definition) => [definition.id, definition]));

  const scenarios = registry
    .map((definition): ScenarioOutput | null => {
      const signalResult = evaluateSignals(definition.detection, context);
      const confidenceScore = scenarioConfidence(signalResult);
      if (confidenceScore < definition.minConfidenceScore) return null;

      const readiness = scenarioReadiness(definition, context);

      return {
        scenarioId: definition.id,
        scenarioName: definition.name,
        category: definition.category,
        confidenceScore,
        readinessScore: readiness.score,
        missingInformation: readiness.missing,
        eligibleDeductions: unique(definition.eligibleDeductions).sort(),
        eligibleCredits: unique(definition.eligibleCredits).sort(),
        requiredForms: unique(definition.requiredForms).sort(),
        stateConsiderations: stateConsiderations(definition, context),
        riskIndicators: unique(definition.riskIndicators).sort(),
        activatedModules: unique(definition.activatedModules),
        dynamicQuestionIds: unique([
          ...definition.questionIds,
          ...definition.missingInfoRules.filter((rule) => !rule.check(context) && rule.questionId).map((rule) => rule.questionId as string),
        ]),
        evidence: signalResult.evidence,
      };
    })
    .filter((scenario): scenario is ScenarioOutput => Boolean(scenario))
    .sort((a, b) => b.confidenceScore - a.confidenceScore || a.scenarioName.localeCompare(b.scenarioName));

  const dynamicQuestions = buildQuestionExpansion(scenarios, definitionsById);
  const overallReadinessScore = scenarios.length > 0
    ? clampScore(scenarios.reduce((sum, scenario) => sum + scenario.readinessScore, 0) / scenarios.length)
    : 100;
  const overallConfidenceScore = scenarios.length > 0
    ? clampScore(scenarios.reduce((sum, scenario) => sum + scenario.confidenceScore, 0) / scenarios.length)
    : 100;

  return {
    taxYear: context.taxYear,
    registryVersion: SCENARIO_REGISTRY_VERSION,
    scenarios,
    activatedModules: unique(scenarios.flatMap((scenario) => scenario.activatedModules)).sort(),
    dynamicQuestions,
    missingInformation: unique(scenarios.flatMap((scenario) => scenario.missingInformation)).sort(),
    eligibleDeductions: unique(scenarios.flatMap((scenario) => scenario.eligibleDeductions)).sort(),
    eligibleCredits: unique(scenarios.flatMap((scenario) => scenario.eligibleCredits)).sort(),
    requiredForms: unique(scenarios.flatMap((scenario) => scenario.requiredForms)).sort(),
    stateConsiderations: unique(scenarios.flatMap((scenario) => scenario.stateConsiderations)).sort(),
    riskIndicators: unique(scenarios.flatMap((scenario) => scenario.riskIndicators)).sort(),
    overallReadinessScore,
    overallConfidenceScore,
  };
}

export function getScenarioById(scenarioId: string): ScenarioDefinition | undefined {
  return SCENARIO_REGISTRY.find((scenario) => scenario.id === scenarioId);
}

export function getScenariosByModule(module: ScenarioModule): ScenarioDefinition[] {
  return SCENARIO_REGISTRY.filter((scenario) => scenario.activatedModules.includes(module));
}
