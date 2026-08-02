import type {
  CanonicalTaxCalculation,
  CalculationConfidence,
  TaxCalculationIssue,
  TaxRecommendation,
  TaxRiskLevel,
} from "@/services/tax-engine";
import type { DashboardViewModel, SavingsInsight } from "../types";
import { formatCurrency, formatPercent } from "../utils/format";

function confidenceFromScore(score: number): CalculationConfidence {
  if (score >= 80) return "high";
  if (score >= 55) return "medium";
  return "low";
}

function riskFromIssue(issue: TaxCalculationIssue): TaxRiskLevel {
  return issue.severity === "blocking" ? "high" : "medium";
}

function riskFromAuditLevel(level: CanonicalTaxCalculation["validation"]["auditRiskLevel"]): TaxRiskLevel {
  if (level === "critical" || level === "high") return "high";
  if (level === "medium") return "medium";
  return "low";
}

function recommendationFromIssue(issue: TaxCalculationIssue): TaxRecommendation {
  return {
    id: `readiness-${issue.code}-${issue.fieldPath ?? "profile"}`,
    category: "risk",
    priority: issue.severity === "blocking" ? "high" : "medium",
    title: issue.message,
    rationale: "A required legal fact or calculation boundary is unresolved.",
    estimatedImpact: 0,
    confidence: "high",
    riskLevel: riskFromIssue(issue),
    nextAction: issue.nextAction,
    source: "calculation-readiness",
    actionHref: editHrefForFieldPath(issue.fieldPath),
  };
}

function editHrefForFieldPath(fieldPath?: string): string {
  if (fieldPath?.startsWith("income.")) return "/onboarding?edit=1&step=income";
  if (fieldPath?.startsWith("business.")) return "/onboarding?edit=1&step=business";
  if (fieldPath?.startsWith("assets.") || fieldPath?.startsWith("investments.")) return "/onboarding?edit=1&step=assets-investments";
  if (fieldPath?.startsWith("rentals.")) return "/onboarding?edit=1&step=rentals";
  if (fieldPath?.startsWith("stateResidency.")) return "/onboarding?edit=1&step=state-residency";
  if (fieldPath?.startsWith("deductions.")) return "/onboarding?edit=1&step=deductions";
  if (fieldPath?.startsWith("specialSituations.")) return "/onboarding?edit=1&step=special-situations";
  if (fieldPath?.startsWith("filing.")) return "/onboarding?edit=1&step=filing";
  return "/onboarding?edit=1&step=personal";
}

function deductionRecommendations(calculation: CanonicalTaxCalculation): TaxRecommendation[] {
  return calculation.deductions.results
    .filter((deduction) => deduction.eligibilityStatus !== "not_eligible")
    .slice(0, 8)
    .map((deduction) => ({
      id: `deduction-${deduction.deductionId}`,
      category: "deduction" as const,
      priority: deduction.riskLevel === "high" ? "high" : deduction.eligibilityStatus === "needs_info" ? "medium" : "low",
      title: `Review ${deduction.deductionName}`,
      rationale: deduction.missingInformation[0] ?? "Confirm eligibility and retain the required evidence before claiming this deduction.",
      // Discovery may know a relevant rule before it knows a taxpayer-specific
      // amount. Never show a registry default as this taxpayer's savings.
      estimatedImpact: 0,
      confidence: deduction.confidenceBand,
      riskLevel: deduction.riskLevel,
      nextAction: deduction.missingInformation[0] ?? "Review eligibility and supporting records.",
      source: "deduction-discovery",
      actionHref: "/onboarding?edit=1&step=deductions",
    }));
}

function toSavingsInsight(recommendation: TaxRecommendation): SavingsInsight {
  return {
    title: recommendation.title,
    estimatedSavings: null,
    confidence: recommendation.confidence,
    riskLevel: recommendation.riskLevel,
    action: {
      label: recommendation.category === "deduction" ? "Review deduction" : "Complete profile",
      href: recommendation.actionHref ?? (recommendation.category === "deduction" ? "/onboarding?edit=1&step=deductions" : "/onboarding?edit=1&step=personal"),
    },
  };
}

function getReadinessLabel(score: number): string {
  if (score >= 85) return "Profile is ready for a reviewed projection";
  if (score >= 60) return "A few tax facts still need review";
  return "Complete required taxpayer facts";
}

function getPrimaryState(calculation: CanonicalTaxCalculation): string | null {
  return calculation.profile.stateResidency.periods.find((period) => period.isPrimary || period.isDomicile)?.stateCode ?? null;
}

export function getDashboardViewModelFromCanonicalCalculation(
  calculation: CanonicalTaxCalculation,
): DashboardViewModel {
  const { federal, states, validation, readiness } = calculation;
  const primaryState = getPrimaryState(calculation);
  const primaryStateOutput = primaryState
    ? states.states.find((state) => state.stateCode === primaryState)
    : undefined;
  const confidence = confidenceFromScore(validation.confidenceScore);
  const taxLiability = readiness.canShowTaxLiability
    ? {
        federal: federal.federalTax,
        state: states.totals.totalStateTaxLiability,
        selfEmployment: federal.additionalTaxes.selfEmploymentTax,
        taxableIncome: federal.taxableIncome,
        total: federal.federalTax + states.totals.totalStateTaxLiability,
        effectiveRate: federal.income.grossIncome > 0
          ? (federal.federalTax + states.totals.totalStateTaxLiability) / federal.income.grossIncome
          : 0,
        netAfterTaxIncome: federal.income.grossIncome - federal.federalTax - states.totals.totalStateTaxLiability,
      }
    : null;
  const recommendations = [
    ...readiness.issues.map(recommendationFromIssue),
    ...deductionRecommendations(calculation),
  ].slice(0, 8);
  const readinessScore = validation.readinessScore;
  const missingItems = readiness.issues.map((issue) => issue.nextAction);

  return {
    output: {
      availability: readiness.availability,
      taxLiability,
      confidence,
      riskLevel: riskFromAuditLevel(validation.auditRiskLevel),
    },
    summary: [
      {
        title: "Projected tax liability",
        value: taxLiability ? formatCurrency(taxLiability.total) : "Needs data",
        subValue: taxLiability
          ? `${formatCurrency(taxLiability.federal)} federal liability — not a balance due`
          : (readiness.issues[0]?.message ?? "Complete your taxpayer profile before viewing a liability."),
        confidence: confidenceToIndicator(confidence),
      },
      {
        title: "Tax opportunities",
        value: recommendations.length > 0 ? `${recommendations.length} to review` : "None found",
        subValue: "Dollar savings are shown only after eligibility and source records are verified.",
        confidence: confidenceToIndicator(confidence),
      },
      {
        title: "Readiness Score",
        value: `${readinessScore}%`,
        subValue: getReadinessLabel(readinessScore),
        confidence: readinessScore > 80 ? "high" : readinessScore > 55 ? "moderate" : "limited",
      },
      {
        title: "Effective Tax Rate",
        value: taxLiability ? formatPercent(taxLiability.effectiveRate) : "Pending",
        subValue: taxLiability ? `${formatCurrency(taxLiability.netAfterTaxIncome)} after modeled tax` : "Available when required tax facts are complete.",
        confidence: confidenceToIndicator(confidence),
      },
    ],
    savingsInsights: recommendations.slice(0, 3).map(toSavingsInsight),
    topRecommendations: recommendations.slice(0, 5),
    readinessScore,
    missingItems: missingItems.length > 0 ? missingItems.slice(0, 4) : ["No blocking information detected. Review documents before filing."],
    stateSnapshot: {
      state: primaryState,
      taxLiability: taxLiability ? primaryStateOutput?.stateTaxLiability ?? null : null,
      reviewMessage: !primaryState
        ? "Add a primary state residency period before state tax can be calculated."
        : calculation.profile.stateResidency.periods.length > 1
          ? "Multi-state results need allocation and credit-for-taxes-paid review; no relocation savings claim is shown."
          : "State liability reflects the entered resident state. It is not a relocation recommendation.",
    },
  };
}

function confidenceToIndicator(confidence: DashboardViewModel["output"]["confidence"]) {
  if (confidence === "high") return "high";
  if (confidence === "medium") return "moderate";
  return "limited";
}
