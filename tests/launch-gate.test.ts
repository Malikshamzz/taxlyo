import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  getFederalDatasetVersion,
  getFederalTaxRules,
  getStateDatasetVersion,
  getTaxDatasetVersionSnapshot,
} from "../src/data/tax";
import { ALL_STATE_CODES, STATE_TAX_RULES_2026 } from "../src/data/tax/2026/states/income-tax";
import {
  calculateComprehensiveFederalTax,
  calculateFederalIncomeTax,
} from "../src/features/tax-engine/calculators/federal";
import { calculateSelfEmploymentTax } from "../src/features/tax-engine/calculators/self-employment";
import type { FilingStatus, TaxBracket } from "../src/data/tax";
import { demoTaxProfiles, generateTaxEngineReport, runTaxCalculationPipeline } from "../src/services/tax-engine";

const repoRoot = path.resolve(__dirname, "..");

const criticalDashboardRoutes = [
  "/dashboard",
  "/simulations",
  "/tax-returns",
  "/documents",
  "/income",
  "/deductions",
  "/state-compare",
  "/payments",
  "/reports",
  "/settings",
  "/support",
] as const;

const adminControlCenterRoutes = [
  "/ms-admin",
  "/ms-admin/access",
  "/ms-admin/users",
  "/ms-admin/billing",
  "/ms-admin/revenue",
  "/ms-admin/tax-engine",
  "/ms-admin/datasets",
  "/ms-admin/accuracy",
  "/ms-admin/irs",
  "/ms-admin/states",
  "/ms-admin/ai-governance",
  "/ms-admin/ai",
  "/ms-admin/reports",
  "/ms-admin/documents",
  "/ms-admin/simulations",
  "/ms-admin/customer-success",
  "/ms-admin/support",
  "/ms-admin/security",
  "/ms-admin/observability",
  "/ms-admin/releases",
  "/ms-admin/compliance",
  "/ms-admin/notifications",
  "/ms-admin/audit",
  "/ms-admin/feature-flags",
  "/ms-admin/analytics",
  "/ms-admin/audit-log",
  "/ms-admin/system",
  "/ms-admin/seo",
  "/ms-admin/jobs",
  "/ms-admin/data-quality",
] as const;

const federalMatrixIncomes = [
  10_000,
  25_000,
  50_000,
  75_000,
  100_000,
  150_000,
  250_000,
  500_000,
  1_000_000,
] as const;

const engineFilingStatuses = [
  "single",
  "married_jointly",
  "married_separately",
  "head_of_household",
] as const satisfies readonly FilingStatus[];

const selfEmploymentMatrixIncomes = [
  25_000,
  50_000,
  75_000,
  100_000,
  150_000,
  250_000,
  500_000,
] as const;

function routeToPagePath(route: string): string {
  const segments = route === "/" ? [] : route.slice(1).split("/");
  return path.join(repoRoot, "src", "app", "(dashboard)", ...segments, "page.tsx");
}

function adminRouteToPagePath(route: string): string {
  const segments = route === "/ms-admin" ? [] : route.slice("/ms-admin/".length).split("/");
  return path.join(repoRoot, "src", "app", "(admin)", "ms-admin", ...segments, "page.tsx");
}

function manualProgressiveTax(taxableIncome: number, brackets: TaxBracket[]): number {
  let previousLimit = 0;
  let tax = 0;

  for (const bracket of brackets) {
    const bracketLimit = bracket.limit ?? taxableIncome;
    const incomeInBracket = Math.max(0, Math.min(taxableIncome, bracketLimit) - previousLimit);

    tax += incomeInBracket * bracket.rate;

    if (bracket.limit === null || taxableIncome <= bracket.limit) {
      break;
    }

    previousLimit = bracket.limit;
  }

  return Number(tax.toFixed(2));
}

describe("launch gate: critical route inventory", () => {
  it("keeps the required app routes present and proxy protected", () => {
    const proxySource = readFileSync(path.join(repoRoot, "src", "proxy.ts"), "utf8");
    const dashboardLayoutSource = readFileSync(
      path.join(repoRoot, "src", "app", "(dashboard)", "layout.tsx"),
      "utf8",
    );

    for (const route of criticalDashboardRoutes) {
      expect(existsSync(routeToPagePath(route)), `${route} has a page file`).toBe(true);
      expect(proxySource, `${route} is covered by the auth proxy`).toContain(`"${route}"`);
    }

    expect(dashboardLayoutSource).toContain("supabase.auth.getUser()");
    expect(dashboardLayoutSource).toContain("redirect('/auth/login')");
  });

  it("keeps every admin control center route present and proxy protected", () => {
    const proxySource = readFileSync(path.join(repoRoot, "src", "proxy.ts"), "utf8");

    for (const route of adminControlCenterRoutes) {
      expect(existsSync(adminRouteToPagePath(route)), `${route} has a page file`).toBe(true);
    }

    expect(proxySource, "admin routes are covered by the auth proxy prefix").toContain("\"/ms-admin\"");
    expect(proxySource).toContain("matchesRoute(pathname, route)");
  });
});

describe("launch gate: federal tax engine matrix", () => {
  it("validates standard deductions and progressive brackets for every supported filing status", () => {
    const rules = getFederalTaxRules(2026);

    expect(rules.standardDeductions).toEqual({
      single: 16_100,
      married_jointly: 32_200,
      married_separately: 16_100,
      head_of_household: 24_150,
    });

    for (const filingStatus of engineFilingStatuses) {
      for (const income of federalMatrixIncomes) {
        const comprehensive = calculateComprehensiveFederalTax({
          taxYear: 2026,
          filingStatus,
          w2Income: income,
        });
        const expectedTaxableIncome = Math.max(0, income - rules.standardDeductions[filingStatus]);
        const expectedOrdinaryTax = manualProgressiveTax(
          expectedTaxableIncome,
          rules.ordinaryIncomeBrackets[filingStatus],
        );

        expect(comprehensive.taxableIncome, `${filingStatus} ${income} taxable income`).toBe(expectedTaxableIncome);
        expect(comprehensive.ordinaryIncomeTax.grossTax, `${filingStatus} ${income} ordinary tax`).toBe(expectedOrdinaryTax);
        expect(comprehensive.marginalFederalRate, `${filingStatus} ${income} marginal rate`).toBeGreaterThanOrEqual(0);
        expect(comprehensive.effectiveFederalRate, `${filingStatus} ${income} effective rate`).toBeGreaterThanOrEqual(0);
        expect(comprehensive.totalFederalTax, `${filingStatus} ${income} total federal tax`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("handles one-dollar progressive bracket crossings without skipping marginal brackets", () => {
    const rules = getFederalTaxRules(2026);

    for (const filingStatus of engineFilingStatuses) {
      for (const bracket of rules.ordinaryIncomeBrackets[filingStatus]) {
        if (bracket.limit === null) continue;

        const atBoundary = calculateFederalIncomeTax(bracket.limit, filingStatus, 2026);
        const oneDollarOver = calculateFederalIncomeTax(bracket.limit + 1, filingStatus, 2026);

        expect(oneDollarOver.grossTax, `${filingStatus} ${bracket.limit} + 1 tax`).toBeGreaterThan(atBoundary.grossTax);
        expect(oneDollarOver.marginalRate, `${filingStatus} ${bracket.limit} + 1 marginal rate`).toBeGreaterThanOrEqual(
          atBoundary.marginalRate,
        );
      }
    }
  });
});

describe("launch gate: self-employment tax engine matrix", () => {
  it("applies 92.35 percent net earnings, wage base, Medicare, and Additional Medicare rules", () => {
    const payrollRules = getFederalTaxRules(2026).payrollTax;

    for (const income of selfEmploymentMatrixIncomes) {
      const result = calculateSelfEmploymentTax(income, "single", { taxYear: 2026 });
      const netEarnings = Number((income * payrollRules.netEarningsMultiplier).toFixed(2));
      const socialSecurityTax = Number(
        (Math.min(netEarnings, payrollRules.socialSecurityWageBase) *
          payrollRules.socialSecuritySelfEmploymentRate).toFixed(2),
      );
      const medicareTax = Number((netEarnings * payrollRules.medicareSelfEmploymentRate).toFixed(2));
      const additionalMedicareTaxableEarnings = Number(
        Math.max(0, netEarnings - payrollRules.additionalMedicareThresholds.single).toFixed(2),
      );
      const additionalMedicareTax = Number(
        (additionalMedicareTaxableEarnings * payrollRules.additionalMedicareRate).toFixed(2),
      );

      expect(result.netEarnings, `${income} net earnings`).toBe(netEarnings);
      expect(result.socialSecurityTax, `${income} Social Security tax`).toBe(socialSecurityTax);
      expect(result.medicareTax, `${income} Medicare tax`).toBe(medicareTax);
      expect(result.additionalMedicareTax, `${income} Additional Medicare tax`).toBe(additionalMedicareTax);
      expect(result.totalSelfEmploymentTax, `${income} total SE tax`).toBe(
        Number((socialSecurityTax + medicareTax + additionalMedicareTax).toFixed(2)),
      );
    }
  });
});

describe("launch gate: state datasets and report provenance", () => {
  it("versions federal data and all 50 states plus DC with source metadata", () => {
    const federalVersion = getFederalDatasetVersion(2026);

    expect(federalVersion.version).toBe("IRS 2026.1");
    expect(federalVersion.sources.every((source) => source.url.startsWith("https://"))).toBe(true);
    expect(ALL_STATE_CODES).toHaveLength(51);

    for (const stateCode of ALL_STATE_CODES) {
      const ruleSet = STATE_TAX_RULES_2026[stateCode];
      const version = getStateDatasetVersion(stateCode);

      expect(version.version, `${stateCode} dataset version`).toBe(`${stateCode} 2026.1`);
      expect(version.sourceCount, `${stateCode} source count`).toBeGreaterThan(0);
      expect(ruleSet.sources.length, `${stateCode} rule source count`).toBeGreaterThan(0);
      expect(ruleSet.methodologyNotes.length, `${stateCode} methodology notes`).toBeGreaterThan(0);

      if (!ruleSet.hasStateTax) {
        expect(ruleSet.brackets, `${stateCode} no-tax state brackets`).toBeNull();
      } else {
        expect(ruleSet.brackets?.single.length, `${stateCode} single brackets`).toBeGreaterThan(0);
      }
    }
  });

  it("puts tax year, inputs, assumptions, formulas, and dataset versions into reports", () => {
    const profile = demoTaxProfiles.creatorEconomy;
    const output = runTaxCalculationPipeline(profile);
    const report = generateTaxEngineReport(profile, output, {
      generatedAt: "2026-05-31T00:00:00.000Z",
    });
    const datasetSnapshot = getTaxDatasetVersionSnapshot(profile.taxYear, profile.state);

    expect(report.metadata.taxYear).toBe(profile.taxYear);
    expect(report.metadata.generatedAt).toBe("2026-05-31T00:00:00.000Z");
    expect(report.metadata.calculationVersion).toBe(datasetSnapshot.calculationVersion);
    expect(report.metadata.federalVersion).toBe(datasetSnapshot.federalVersion.version);
    expect(report.metadata.stateVersion).toBe(datasetSnapshot.stateVersion.version);
    expect(report.metadata.dataSource.length).toBeGreaterThan(0);
    expect(report.inputs).toMatchObject({
      state: profile.state,
      entityType: profile.entityType,
      filingStatus: profile.filingStatus,
    });
    expect(report.assumptions.length).toBeGreaterThan(0);
    expect(report.formulas.length).toBeGreaterThan(0);
    expect(report.dataSources.length).toBeGreaterThan(0);
  });
});
