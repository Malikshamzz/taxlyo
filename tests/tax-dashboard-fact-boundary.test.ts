import { describe, expect, it } from "vitest";
import {
  getDashboardViewModel,
  getTaxProfileFromDbProfile,
  getTaxProfileFromIntelligenceProfile,
} from "../src/features/dashboard";
import { buildEnterpriseReportBundle } from "../src/features/reports";
import type { Profile } from "../src/features/settings/types";
import { buildPlanningScenarioDraftPayload } from "../src/features/simulations/server/planning-scenario-draft";
import { simulationFormToProfile } from "../src/features/simulations/utils/profile";
import { runTaxCalculationPipeline } from "../src/services/tax-engine";
import type { TaxIntelligenceProfile } from "../src/types/profile.types";

function legacyProfileFixture(): Profile {
  return {
    id: "legacy-profile-1",
    full_name: "Taylor Example",
    state: "New York",
    filing_status: "single",
    business_type: "llc",
    income_range: "100k_250k",
  } as unknown as Profile;
}

function intelligenceProfileFixture(): TaxIntelligenceProfile {
  return {
    taxProfileId: "canonical-profile-1",
    userId: "user-1",
    taxYear: 2026,
    profileStatus: "complete",
    personal: null,
    filing: { filingStatus: "single" },
    household: { members: [] },
    income: {
      sources: [
        {
          incomeType: "w2",
          amountCents: 12_500_000,
          federalTaxWithheldCents: 1_500_000,
          stateTaxWithheldCents: 400_000,
        },
      ],
    },
    business: { businesses: [] },
    assets: { assets: [] },
    investments: { accounts: [] },
    rentals: { properties: [] },
    stateResidency: {
      periods: [{ stateCode: "NY", isPrimary: true, isDomicile: true }],
    },
    deductions: null,
    specialSituations: null,
    completeness: {} as TaxIntelligenceProfile["completeness"],
    confidence: {} as TaxIntelligenceProfile["confidence"],
    readiness: {} as TaxIntelligenceProfile["readiness"],
  } as unknown as TaxIntelligenceProfile;
}

describe("dashboard tax fact boundary", () => {
  it("does not turn legacy onboarding metadata or an income range into a taxpayer calculation", () => {
    const profile = getTaxProfileFromDbProfile(legacyProfileFixture());
    const dashboard = getDashboardViewModel(profile);

    expect(profile).toMatchObject({
      taxYear: 2026,
      state: "NY",
      calculationInputStatus: "needs_review",
      incomeSources: [],
      deductions: [],
      quarterlyPayments: [],
    });
    expect(profile.unreconciledTaxFacts?.join(" ")).toContain("income-range labels");
    expect(dashboard.output.calculationScope).toMatchObject({
      status: "planning_only",
      filingReady: false,
      numericPlanningResultAvailable: false,
    });
    expect(dashboard.summary.map((metric) => metric.value)).toEqual([
      "Not determined",
      "Not determined",
      "0%",
      "Not determined",
    ]);
    expect(dashboard.stateSnapshot).toMatchObject({
      state: "Not determined",
      taxLiability: null,
      lowestTaxState: null,
      potentialStateSavings: null,
    });
  });

  it("preserves owner-scoped facts as explicit blockers until a release-approved adapter consumes them", () => {
    const profile = getTaxProfileFromIntelligenceProfile(intelligenceProfileFixture());
    const report = buildEnterpriseReportBundle(profile);

    expect(profile.incomeSources).toEqual([]);
    expect(profile.unreconciledTaxFacts?.join(" ")).toContain("retained 1 income record(s) (w2)");
    expect(profile.unreconciledTaxFacts?.join(" ")).toContain("Income withholding facts are present");
    expect(profile.unreconciledTaxFacts?.join(" ")).toContain("do not establish a currency");
    expect(report.baseReport.summary).toMatchObject({
      state: "not_determined",
      numericPlanningResultAvailable: false,
      totalTaxLiability: null,
      effectiveRate: null,
    });
    expect(report.baseReport.savingsOpportunities).toBeNull();
    expect(report.baseReport.comparisonAnalysis).toBeNull();
    expect(report.sections.flatMap((section) => section.metrics).some((metric) => metric.value === "$0")).toBe(false);
  });

  it("does not turn a generic simulation form into 1099 income, a business deduction, or a fictional prior-year tax", () => {
    const profile = simulationFormToProfile({
      income: 85_000,
      state: "CA",
      targetState: "TX",
      businessType: "sole_proprietorship",
      deductions: 5_000,
      filingStatus: "single",
      growthRate: 5,
      deductionBoostPercent: 5,
      retirementContribution: 0,
      comparisonMode: "full_matrix",
    }, 2025);
    const noIncomeProfile = simulationFormToProfile({
      income: 0,
      state: "CA",
      targetState: "TX",
      businessType: "sole_proprietorship",
      deductions: 0,
      filingStatus: "single",
      growthRate: 5,
      deductionBoostPercent: 5,
      retirementContribution: 0,
      comparisonMode: "full_matrix",
    }, 2025);

    expect(profile).toMatchObject({
      taxYear: 2025,
      calculationInputStatus: "ready_for_planning",
      incomeSources: [expect.objectContaining({ type: "other", amount: 85_000 })],
      deductions: [expect.objectContaining({ category: "other", amount: 5_000 })],
    });
    expect(profile.lastYearTaxLiability).toBeUndefined();
    expect(runTaxCalculationPipeline(profile, { includeEnterpriseValidation: false }).calculationScope.reasons).toContain(
      "One or more income totals have no reconciled tax character (for example, W-2, Form 1099, investment, or rental). The legacy model treats them only as a user-entered planning total and cannot establish the applicable federal form treatment.",
    );
    expect(noIncomeProfile).toMatchObject({
      calculationInputStatus: "needs_review",
      incomeSources: [],
    });
  });

  it("sends only normalized planning inputs to the database draft boundary", () => {
    const payload = buildPlanningScenarioDraftPayload({
      taxYear: 2025,
      state: "ca",
      targetState: "tx",
      businessType: "sole_proprietorship",
      filingStatus: "single",
      annualIncomeDollars: 85_000,
      knownDeductionsDollars: 5_000,
      growthRatePercent: 5,
      deductionBoostPercent: 5,
      retirementContributionDollars: 0,
      comparisonMode: "full_matrix",
    });

    expect(payload).toMatchObject({
      taxYear: 2025,
      state: "CA",
      targetState: "TX",
      annualIncomeDollars: 85_000,
      knownDeductionsDollars: 5_000,
    });
    expect(payload).not.toHaveProperty("status");
    expect(payload).not.toHaveProperty("result_snapshot");
    expect(payload).not.toHaveProperty("created_by");
  });
});
