import { describe, expect, it } from "vitest";
import { buildCentralTaxProfileState } from "../src/entities/tax-profile/defaults";
import { runScenarioMatrix } from "../src/features/simulations/services/scenario-matrix-engine";
import { demoTaxProfiles } from "../src/services/tax-engine";

describe("phase 7 scenario matrix engine", () => {
  it("runs relocation, deduction, retirement, and entity snapshots through the tax pipeline", () => {
    const matrix = runScenarioMatrix({
      baseProfile: demoTaxProfiles.freelancer,
      options: {
        incomeGrowthRates: [0.1],
        relocationStates: ["TX"],
        deductionIncreaseRates: [0.05],
        retirementContributions: [12000],
        businessStructures: ["sole_proprietorship", "llc", "s_corp", "c_corp"],
        includeContractorVsEmployee: true,
        includeQuarterlyForecast: true,
      },
      generatedAt: "2026-05-27T00:00:00.000Z",
    });

    expect(matrix.baseline.output.taxLiability.total).toBeGreaterThan(0);
    expect(matrix.snapshots.length).toBeGreaterThan(5);
    expect(matrix.snapshots.some((snapshot) => snapshot.scenarioType === "relocation")).toBe(true);
    expect(matrix.snapshots.some((snapshot) => snapshot.scenarioType === "retirement")).toBe(true);
    expect(matrix.comparisonRows).toHaveLength(matrix.snapshots.length);
    expect(matrix.verification.status).toBe("planning_only");
    expect(matrix.verification.requiresCanonicalProfileReview).toBe(true);
  });

  it("models a W-2 employee comparison with lower self-employment tax than a sole proprietor baseline", () => {
    const matrix = runScenarioMatrix({
      baseProfile: demoTaxProfiles.freelancer,
      options: {
        incomeGrowthRates: [],
        relocationStates: [],
        deductionIncreaseRates: [],
        retirementContributions: [],
        businessStructures: [],
        includeContractorVsEmployee: true,
        includeQuarterlyForecast: false,
      },
      generatedAt: "2026-05-27T00:00:00.000Z",
    });
    const employee = matrix.snapshots.find((snapshot) => snapshot.scenarioType === "contractor_vs_employee");

    expect(employee).toBeDefined();
    expect(employee?.output.taxLiability.selfEmployment).toBeLessThan(
      matrix.baseline.output.taxLiability.selfEmployment
    );
  });
});

describe("phase 8 centralized profile state", () => {
  it("hydrates state-aware defaults from onboarding metadata", () => {
    const state = buildCentralTaxProfileState({
      userId: "user_123",
      fullName: "Taylor",
      state: "New York",
      city: "New York",
      filingStatus: "head_of_household",
      businessType: "llc",
      estimatedIncome: "100k_250k",
      annualRetirementContribution: 15000,
      healthcareDeductionEstimate: 2000,
      quarterlyPaymentPreference: "safe_harbor",
      taxOptimizationGoals: ["tax_planning"],
    });

    expect(state.profile.state).toBe("NY");
    expect(state.profile.filingStatus).toBe("head_of_household");
    expect(state.defaults.localTaxReviewRequired).toBe(true);
    expect(state.planning.annualRetirementContribution).toBe(15000);
    expect(state.hydration.completeness).toBeGreaterThan(0.8);
  });
});
