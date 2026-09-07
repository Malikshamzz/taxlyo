import { calculateComprehensiveFederalTax } from "@/features/tax-engine/calculators/federal";
import {
  runTaxCalculationPipeline,
  type AIReadyTaxOutput,
  type TaxProfile,
  type TaxProfileDeduction,
  type TaxProfileIncomeSource,
} from "@/services/tax-engine";
import type {
  ScenarioDelta,
  ScenarioMatrixComparisonRow,
  ScenarioMatrixOptions,
  ScenarioMatrixResult,
  SimulationScenarioSnapshot,
  SimulationScenarioType,
} from "../types";

const DEFAULT_OPTIONS: ScenarioMatrixOptions = {
  incomeGrowthRates: [0.1, 0.25],
  relocationStates: ["TX", "FL", "WA"],
  deductionIncreaseRates: [0.05],
  retirementContributions: [],
  businessStructures: ["sole_proprietorship", "llc", "s_corp", "c_corp"],
  includeQuarterlyForecast: true,
  includeContractorVsEmployee: true,
  quarterlyPaymentPreference: "safe_harbor",
};

function money(value: number): number {
  return Number(value.toFixed(2));
}

function rate(value: number): number {
  return Number(value.toFixed(4));
}

function cloneProfile(profile: TaxProfile, patch: Partial<TaxProfile> = {}): TaxProfile {
  return {
    ...profile,
    ...patch,
    state: (patch.state ?? profile.state).toUpperCase(),
    incomeSources: (patch.incomeSources ?? profile.incomeSources).map((income) => ({ ...income })),
    deductions: (patch.deductions ?? profile.deductions).map((deduction) => ({ ...deduction })),
    quarterlyPayments: [...(patch.quarterlyPayments ?? profile.quarterlyPayments)],
    goals: (patch.goals ?? profile.goals).map((goal) => ({ ...goal })),
  };
}

function grossIncome(profile: TaxProfile): number {
  return profile.incomeSources.reduce((sum, income) => sum + income.amount, 0);
}

function scaleIncome(incomeSources: TaxProfileIncomeSource[], factor: number): TaxProfileIncomeSource[] {
  return incomeSources.map((income) => ({
    ...income,
    amount: money(income.amount * factor),
  }));
}

function makeDelta(output: AIReadyTaxOutput, baseline: AIReadyTaxOutput): ScenarioDelta {
  return {
    totalTax: money(output.taxLiability.total - baseline.taxLiability.total),
    federalTax: money(output.taxLiability.federal - baseline.taxLiability.federal),
    stateTax: money(output.taxLiability.state - baseline.taxLiability.state),
    selfEmploymentTax: money(output.taxLiability.selfEmployment - baseline.taxLiability.selfEmployment),
    effectiveRate: rate(output.taxLiability.effectiveRate - baseline.taxLiability.effectiveRate),
    netAfterTaxIncome: money(output.taxLiability.netAfterTaxIncome - baseline.taxLiability.netAfterTaxIncome),
  };
}

function makeSnapshot(
  scenarioType: SimulationScenarioType,
  name: string,
  profile: TaxProfile,
  baselineOutput: AIReadyTaxOutput,
  createdAt: string,
  assumptions: string[],
  warnings: string[] = [],
  outputOverride?: AIReadyTaxOutput
): SimulationScenarioSnapshot {
  const output = outputOverride ?? runTaxCalculationPipeline(profile, { includeEnterpriseValidation: false });
  const scopeWarnings = output.calculationScope.filingReady
    ? []
    : [
        'Planning-only scenario: this comparison cannot establish a filing result, a deductible amount, or an estimated-payment obligation.',
      ];

  return {
    id: `${scenarioType}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}`,
    name,
    scenarioType,
    createdAt,
    profile,
    output,
    deltaFromBaseline: makeDelta(output, baselineOutput),
    assumptions,
    warnings: [...warnings, ...scopeWarnings],
  };
}

function buildComparisonRow(snapshot: SimulationScenarioSnapshot, baseline: SimulationScenarioSnapshot): ScenarioMatrixComparisonRow {
  return {
    id: snapshot.id,
    scenario: snapshot.name,
    scenarioType: snapshot.scenarioType,
    totalTax: snapshot.output.taxLiability.total,
    taxDelta: snapshot.deltaFromBaseline.totalTax,
    netAfterTaxIncome: snapshot.output.taxLiability.netAfterTaxIncome,
    netDelta: money(snapshot.output.taxLiability.netAfterTaxIncome - baseline.output.taxLiability.netAfterTaxIncome),
    effectiveRate: snapshot.output.taxLiability.effectiveRate,
    state: snapshot.profile.state,
    entityType: snapshot.profile.entityType,
  };
}

function applyRetirementFederalDelta(
  profile: TaxProfile,
  baselineOutput: AIReadyTaxOutput,
  retirementContribution: number
): AIReadyTaxOutput {
  if (!baselineOutput.calculationScope.filingReady) {
    // The retirement contribution is a generic planning entry here.  Without
    // a released Phase 4/3 adapter it cannot establish IRA, SEP, 401(k), QBI,
    // or taxable-income treatment, so preserve the baseline instead of
    // inventing a federal savings delta.
    return baselineOutput;
  }

  const totalIncome = grossIncome(profile);
  const w2Income = profile.incomeSources
    .filter((income) => income.type === "w2")
    .reduce((sum, income) => sum + income.amount, 0);
  const form1099Income = profile.incomeSources
    .filter((income) => income.type === "1099_misc" || income.type === "1099_nec")
    .reduce((sum, income) => sum + income.amount, 0);
  const otherIncome = Math.max(0, totalIncome - w2Income - form1099Income);
  const isSelfEmployedPlan = profile.entityType !== "other";
  const planType = isSelfEmployedPlan ? "sepIraContribution" : "traditional401kContribution";
  const baselineFederal = calculateComprehensiveFederalTax({
    taxYear: profile.taxYear,
    filingStatus: profile.filingStatus,
    w2Income,
    form1099Income,
    otherIncome,
  });
  const scenarioFederal = calculateComprehensiveFederalTax({
    taxYear: profile.taxYear,
    filingStatus: profile.filingStatus,
    w2Income,
    form1099Income,
    otherIncome,
    [planType]: retirementContribution,
  });
  const federalSavings = money(Math.max(0, baselineFederal.totalFederalTax - scenarioFederal.totalFederalTax));
  const nextFederal = money(Math.max(0, baselineOutput.taxLiability.federal - federalSavings));
  const nextTotal = money(
    nextFederal + baselineOutput.taxLiability.state + baselineOutput.taxLiability.selfEmployment
  );
  const nextNetAfterTax = money(
    baselineOutput.taxLiability.netAfterTaxIncome + federalSavings
  );

  return {
    ...baselineOutput,
    taxLiability: {
      ...baselineOutput.taxLiability,
      federal: nextFederal,
      total: nextTotal,
      effectiveRate: totalIncome > 0 ? rate(nextTotal / totalIncome) : 0,
      netAfterTaxIncome: nextNetAfterTax,
    },
  };
}

function addDeduction(
  profile: TaxProfile,
  amount: number,
  category: TaxProfileDeduction["category"],
  description: string
): TaxProfile {
  return cloneProfile(profile, {
    deductions: [
      ...profile.deductions,
      {
        id: `scenario-${category}-${profile.deductions.length + 1}`,
        category,
        amount: money(amount),
        description,
      },
    ],
  });
}

function normalizeOptions(options?: Partial<ScenarioMatrixOptions>): ScenarioMatrixOptions {
  return {
    ...DEFAULT_OPTIONS,
    ...options,
    incomeGrowthRates: options?.incomeGrowthRates?.length ? options.incomeGrowthRates : DEFAULT_OPTIONS.incomeGrowthRates,
    relocationStates: options?.relocationStates?.length ? options.relocationStates : DEFAULT_OPTIONS.relocationStates,
    deductionIncreaseRates: options?.deductionIncreaseRates?.length ? options.deductionIncreaseRates : DEFAULT_OPTIONS.deductionIncreaseRates,
    retirementContributions: options?.retirementContributions ?? DEFAULT_OPTIONS.retirementContributions,
    businessStructures: options?.businessStructures?.length ? options.businessStructures : DEFAULT_OPTIONS.businessStructures,
  };
}

export function runScenarioMatrix(input: {
  baseProfile: TaxProfile;
  options?: Partial<ScenarioMatrixOptions>;
  generatedAt?: string;
}): ScenarioMatrixResult {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const options = normalizeOptions(input.options);
  const normalizedBaseProfile = cloneProfile(input.baseProfile, {
    id: input.baseProfile.id ?? "scenario-baseline",
    name: input.baseProfile.name ?? "Baseline scenario",
  });
  const baselineOutput = runTaxCalculationPipeline(normalizedBaseProfile);
  const baseline = makeSnapshot(
    "baseline",
    "Baseline",
    normalizedBaseProfile,
    baselineOutput,
    generatedAt,
    ["Baseline uses the centralized tax profile and the current federal/state planning pipeline."],
    [],
    baselineOutput
  );
  const snapshots: SimulationScenarioSnapshot[] = [baseline];
  const baseIncome = grossIncome(normalizedBaseProfile);

  for (const growthRate of options.incomeGrowthRates) {
    if (growthRate === 0) continue;

    const factor = 1 + growthRate;
    const profile = cloneProfile(normalizedBaseProfile, {
      id: `${normalizedBaseProfile.id}-income-${growthRate}`,
      name: `Income ${growthRate >= 0 ? "+" : ""}${Math.round(growthRate * 100)}%`,
      incomeSources: scaleIncome(normalizedBaseProfile.incomeSources, factor),
      deductions: normalizedBaseProfile.deductions.map((deduction) => ({
        ...deduction,
        amount: money(deduction.amount * factor),
      })),
      growthRate,
    });

    snapshots.push(makeSnapshot(
      "income_growth",
      profile.name ?? "Income growth",
      profile,
      baselineOutput,
      generatedAt,
      [`Income and recurring deductions are scaled by ${(factor * 100).toFixed(0)}%.`]
    ));
  }

  for (const state of options.relocationStates) {
    const stateCode = state.toUpperCase();
    if (stateCode === normalizedBaseProfile.state) continue;

    const profile = cloneProfile(normalizedBaseProfile, {
      id: `${normalizedBaseProfile.id}-relocation-${stateCode}`,
      name: `${normalizedBaseProfile.state} to ${stateCode}`,
      state: stateCode,
    });

    snapshots.push(makeSnapshot(
      "relocation",
      profile.name ?? `Relocation to ${stateCode}`,
      profile,
      baselineOutput,
      generatedAt,
      ["Relocation keeps federal income facts constant and recalculates state income tax in the target state."]
    ));
  }

  for (const deductionRate of options.deductionIncreaseRates) {
    if (deductionRate <= 0) continue;
    const additionalDeduction = baseIncome * deductionRate;
    const profile = addDeduction(
      normalizedBaseProfile,
      additionalDeduction,
      "business",
      `Additional substantiated business deductions at ${Math.round(deductionRate * 100)}% of gross income`
    );

    const deductionCalculationReady = baselineOutput.calculationScope.filingReady;
    snapshots.push(makeSnapshot(
      "deduction_optimization",
      `Add ${Math.round(deductionRate * 100)}% deductions`,
      profile,
      baselineOutput,
      generatedAt,
      deductionCalculationReady
        ? ["Deduction optimization uses a released deduction adapter to rerun the applicable business and itemized deduction rules."]
        : ["The requested deduction change is retained as a planning scenario but is not converted into a tax saving until source-backed Phase 3/5 deduction facts are released."],
      deductionCalculationReady
        ? []
        : ["No deduction-driven tax delta was calculated because generic profile entries cannot establish Schedule C or Schedule A treatment."],
      deductionCalculationReady ? undefined : baselineOutput,
    ));
  }

  for (const contribution of options.retirementContributions) {
    if (contribution <= 0) continue;

    const retirementCalculationReady = baselineOutput.calculationScope.filingReady;
    const output = applyRetirementFederalDelta(normalizedBaseProfile, baselineOutput, contribution);
    snapshots.push(makeSnapshot(
      "retirement",
      `Retirement contribution $${Math.round(contribution).toLocaleString()}`,
      normalizedBaseProfile,
      baselineOutput,
      generatedAt,
      retirementCalculationReady
        ? [
            "Retirement scenario uses a released federal adapter to apply deductible retirement contribution limits.",
            "State treatment of retirement contribution adjustments is left unchanged unless state-specific rules provide explicit conformity inputs.",
          ]
        : ["The requested retirement contribution is recorded for planning, but no tax saving is calculated until the applicable contribution, income, and Phase 3/4 facts are released."],
      retirementCalculationReady
        ? []
        : ["No retirement-driven federal tax delta was calculated from the generic planning profile."],
      output
    ));
  }

  for (const entityType of options.businessStructures) {
    if (entityType === normalizedBaseProfile.entityType) continue;

    const profile = cloneProfile(normalizedBaseProfile, {
      id: `${normalizedBaseProfile.id}-entity-${entityType}`,
      name: `${entityType.replaceAll("_", " ")} structure`,
      entityType,
    });

    snapshots.push(makeSnapshot(
      "business_structure",
      profile.name ?? entityType,
      profile,
      baselineOutput,
      generatedAt,
      ["Business structure comparison reruns the calculation pipeline with the selected entity classification."]
    ));
  }

  if (options.includeContractorVsEmployee) {
    const w2IncomeSources = normalizedBaseProfile.incomeSources.map((income) => ({
      ...income,
      type: "w2" as const,
      description: income.description ?? "Converted to W-2 income for employee comparison",
    }));
    const profile = cloneProfile(normalizedBaseProfile, {
      id: `${normalizedBaseProfile.id}-w2-employee`,
      name: "Contractor vs employee",
      entityType: "other",
      incomeSources: w2IncomeSources,
    });

    snapshots.push(makeSnapshot(
      "contractor_vs_employee",
      "Contractor vs employee",
      profile,
      baselineOutput,
      generatedAt,
      ["Employee comparison converts income to W-2 and removes self-employment tax from the profile-level pipeline."]
    ));
  }

  if (options.includeQuarterlyForecast) {
    const profile = cloneProfile(normalizedBaseProfile, {
      id: `${normalizedBaseProfile.id}-quarterly`,
      name: "Quarterly payment review",
    });

    snapshots.push(makeSnapshot(
      "quarterly",
      "Quarterly payment review",
      profile,
      baselineOutput,
      generatedAt,
      baselineOutput.calculationScope.filingReady
        ? [
            options.quarterlyPaymentPreference === "current_year"
              ? "Quarterly view emphasizes the current-year projection while still exposing safe-harbor schedule data."
              : "Quarterly view uses the IRS safe-harbor schedule produced by the approved payment calculation.",
          ]
        : ["Dates may be useful for planning, but this scenario does not compute a safe-harbor payment amount from the generic planning profile."],
      baselineOutput.calculationScope.filingReady
        ? []
        : ["No quarterly payment amount is determined until a filing-ready calculation is available."],
    ));
  }

  const comparisonRows = snapshots.map((snapshot) => buildComparisonRow(snapshot, baseline));
  const bestTaxOutcome = snapshots.reduce((best, current) =>
    current.output.taxLiability.total < best.output.taxLiability.total ? current : best
  );
  const bestNetIncomeOutcome = snapshots.reduce((best, current) =>
    current.output.taxLiability.netAfterTaxIncome > best.output.taxLiability.netAfterTaxIncome ? current : best
  );

  return {
    generatedAt,
    baseline,
    snapshots,
    comparisonRows,
    bestTaxOutcome,
    bestNetIncomeOutcome,
    assumptions: [
      "All scenarios run through Taxlyo's federal, state, self-employment, projection, comparison, risk, and recommendation pipeline unless explicitly noted.",
      "Scenario snapshots are planning models and should be refreshed whenever tax facts or rule data changes.",
      "No scenario result may be used to file a return, claim a deduction, select an entity, or direct a payment until its underlying accuracy package is release-approved.",
    ],
  };
}
