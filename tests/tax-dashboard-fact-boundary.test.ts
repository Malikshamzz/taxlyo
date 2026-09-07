import { describe, expect, it } from "vitest";
import {
  getDashboardViewModel,
  getTaxProfileFromDbProfile,
  getTaxProfileFromIntelligenceProfile,
} from "../src/features/dashboard";
import { buildEnterpriseReportBundle } from "../src/features/reports";
import type { Profile } from "../src/features/settings/types";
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
    expect(profile.unreconciledTaxFacts?.join(" ")).toContain("Owner-scoped profile contains 1 income record(s) (w2)");
    expect(profile.unreconciledTaxFacts?.join(" ")).toContain("Income withholding facts are present");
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
});
