import {
  runTaxCalculationPipeline,
  type BusinessEntity,
  type TaxProfile,
  type TaxRecommendation,
} from "@/services/tax-engine";
import { STATE_NAME_TO_CODE, normalizeStateCode } from "@/entities/tax-profile/defaults";
import { normalizeFilingStatus } from "@/features/tax-engine/constants/filing-status";
import type { Profile } from "@/features/settings/types";
import type { TaxIntelligenceProfile } from "@/types/profile.types";
import type { DashboardViewModel, SavingsInsight } from "../types";
import { formatCurrency, formatPercent } from "../utils/format";

const SUPPORTED_STATE_CODES = new Set(Object.values(STATE_NAME_TO_CODE));
const BUSINESS_ENTITIES = new Set<BusinessEntity>([
  "sole_proprietorship",
  "llc",
  "s_corp",
  "c_corp",
  "partnership",
  "other",
]);

interface ResolvedState {
  state: string;
  isEstablished: boolean;
}

export interface PendingTaxProfileOptions {
  taxYear?: number;
  id?: string;
  name?: string;
  state?: string | null;
  filingStatus?: string | null;
  entityType?: string | null;
  unreconciledTaxFacts?: readonly string[];
}

function resolveState(value: string | null | undefined): ResolvedState {
  const trimmed = value?.trim();
  const upper = trimmed?.toUpperCase();
  const isEstablished = Boolean(
    trimmed && (SUPPORTED_STATE_CODES.has(upper ?? "") || STATE_NAME_TO_CODE[trimmed]),
  );

  return {
    // The legacy calculator requires a supported jurisdiction even when it is
    // deliberately prevented from showing numeric output. CA is a technical
    // placeholder only; `isEstablished` prevents it from being presented as
    // the taxpayer's state when none was supplied.
    state: isEstablished ? normalizeStateCode(trimmed) : "CA",
    isEstablished,
  };
}

function resolveEntity(value: string | null | undefined): BusinessEntity {
  return value && BUSINESS_ENTITIES.has(value as BusinessEntity)
    ? (value as BusinessEntity)
    : "other";
}

function hasReportedDeductionAmounts(profile: TaxIntelligenceProfile): boolean {
  const preferences = profile.deductions?.preferences;
  if (!preferences) return false;

  return [
    preferences.mortgageInterestCents,
    preferences.stateLocalTaxesCents,
    preferences.propertyTaxesCents,
    preferences.charitableCashCents,
    preferences.charitableNoncashCents,
    preferences.medicalExpensesCents,
    preferences.studentLoanInterestCents,
    preferences.educatorExpensesCents,
    preferences.homeOfficeDeductionCents,
    preferences.vehicleDeductionCents,
    preferences.travelDeductionCents,
    preferences.equipmentDeductionCents,
    preferences.otherBusinessDeductionCents,
    preferences.hsaContributionCents,
    preferences.fsaContributionCents,
  ].some((amount) => amount !== 0);
}

function incomeFactDescription(profile: TaxIntelligenceProfile): string {
  const types = Array.from(new Set(profile.income.sources.map((source) => source.incomeType)));
  return types.length > 0
    ? `${profile.income.sources.length} income record(s) (${types.join(", ")})`
    : "no income records";
}

/**
 * Returns a deliberately incomplete legacy planning profile. It gives
 * server-rendered surfaces a safe value to pass through their existing view
 * models without manufacturing an income amount, deduction, prior-year tax,
 * or estimated payment from onboarding metadata.
 */
export function createTaxProfileNeedingReview(options: PendingTaxProfileOptions = {}): TaxProfile {
  const state = resolveState(options.state);
  const warnings = [
    ...(state.isEstablished
      ? []
      : ["A primary state residency fact is missing or unsupported, so no state tax amount can be determined." as const]),
    ...(options.unreconciledTaxFacts ?? []),
  ];

  return {
    id: options.id,
    name: options.name ?? "Tax facts pending reconciliation",
    taxYear: options.taxYear ?? 2026,
    state: state.state,
    entityType: resolveEntity(options.entityType),
    filingStatus: normalizeFilingStatus(options.filingStatus),
    incomeSources: [],
    deductions: [],
    quarterlyPayments: [],
    goals: [],
    calculationInputStatus: "needs_review",
    unreconciledTaxFacts: warnings,
  };
}

/**
 * Legacy `profiles` contains onboarding preferences and ranges, not a tax
 * ledger. In particular, an income-range label must never become a Form 1040
 * income amount, an assumed Schedule C expense rate, payment, or prior-year
 * tax liability.
 */
export function getTaxProfileFromDbProfile(dbProfile: Profile): TaxProfile {
  return createTaxProfileNeedingReview({
    id: dbProfile.id,
    name: dbProfile.full_name || "Tax facts pending reconciliation",
    state: dbProfile.state,
    filingStatus: dbProfile.filing_status,
    entityType: dbProfile.business_type,
    unreconciledTaxFacts: [
      "Legacy onboarding metadata and income-range labels are not source-reconciled tax facts. They were not converted into income, deductions, prior-year tax, or estimated payments.",
    ],
  });
}

/**
 * The 11-module profile is the owner-scoped source of facts. The old
 * dashboard calculator is not an approved adapter for those facts yet, so
 * this adapter preserves their existence as blockers rather than silently
 * mapping them into a lossy generic calculation.
 */
export function getTaxProfileFromIntelligenceProfile(profile: TaxIntelligenceProfile): TaxProfile {
  const residency =
    profile.stateResidency.periods.find((period) => period.isPrimary) ??
    profile.stateResidency.periods.find((period) => period.isDomicile) ??
    profile.stateResidency.periods[0];
  const entity = profile.business.businesses[0];
  const warnings: string[] = [
    `Owner-scoped profile contains ${incomeFactDescription(profile)}, but the legacy dashboard calculator is not a release-approved adapter for those records. No income amount was coerced into a legacy planning input.`,
  ];

  if (profile.income.sources.some((source) => source.federalTaxWithheldCents !== 0 || source.stateTaxWithheldCents !== 0)) {
    warnings.push(
      "Income withholding facts are present but have not been reconciled into the legacy calculator, so no balance due, refund, or estimated-payment amount can be determined.",
    );
  }

  if (hasReportedDeductionAmounts(profile)) {
    warnings.push(
      "Persisted deduction preferences are present but have not been classified, substantiated, or routed through the release-approved Schedule A, Schedule C, or Schedule 1 engines.",
    );
  }

  if (profile.household.members.length > 0) {
    warnings.push(
      "Household facts are present but have not been resolved for dependency, filing-status, and credit eligibility in this legacy dashboard path.",
    );
  }

  if (profile.specialSituations) {
    warnings.push(
      "Special-tax-situation facts are present and require their applicable forms or worksheets before a tax result can be determined.",
    );
  }

  return createTaxProfileNeedingReview({
    taxYear: profile.taxYear,
    id: profile.taxProfileId,
    name: "Owner-scoped tax facts pending released calculation adapter",
    state: residency?.stateCode,
    filingStatus: profile.filing?.filingStatus,
    entityType: entity?.entityType,
    unreconciledTaxFacts: warnings,
  });
}

export function getDashboardViewModel(
  profile: TaxProfile = createTaxProfileNeedingReview(),
): DashboardViewModel {
  const output = runTaxCalculationPipeline(profile);
  const filingReady = output.calculationScope.filingReady;
  const numericPlanningResultAvailable = output.calculationScope.numericPlanningResultAvailable;
  const readinessScore = getReadinessScore(output.recommendations, filingReady);
  const stateComparisons = output.comparisonData.stateComparisons;
  const lowestState = stateComparisons[0];
  const currentState = stateComparisons.find((state) => state.stateCode === profile.state) ?? lowestState;
  const potentialStateSavings = Math.max(0, currentState.totalStateTaxes - lowestState.totalStateTaxes);

  return {
    output,
    summary: [
      {
        title: filingReady ? "Estimated Taxes" : "Tax Result",
        value: numericPlanningResultAvailable ? formatCurrency(output.taxLiability.total) : "Not determined",
        subValue: filingReady
          ? `${formatCurrency(output.taxLiability.federal)} federal liability`
          : numericPlanningResultAvailable
            ? "Planning-only — not a filing or payment amount"
            : "Complete source reconciliation before a planning amount is shown",
        confidence: numericPlanningResultAvailable ? confidenceToIndicator(output.confidence) : "limited",
      },
      {
        title: "Potential Savings",
        value: numericPlanningResultAvailable ? formatCurrency(output.estimatedSavings.total) : "Not determined",
        subValue: numericPlanningResultAvailable
          ? "Planning-only; do not use to claim a deduction"
          : "Deductions and credits require form-level reconciliation",
        confidence: numericPlanningResultAvailable ? confidenceToIndicator(output.confidence) : "limited",
      },
      {
        title: "Readiness Score",
        value: `${readinessScore}%`,
        subValue: getReadinessLabel(readinessScore),
        confidence: readinessScore > 80 ? "high" : readinessScore > 55 ? "moderate" : "limited",
      },
      {
        title: "Effective Tax Rate",
        value: numericPlanningResultAvailable ? formatPercent(output.taxLiability.effectiveRate) : "Not determined",
        subValue: filingReady
          ? `${formatCurrency(output.taxLiability.netAfterTaxIncome)} after tax`
          : numericPlanningResultAvailable
            ? "Planning-only rate pending tax review"
            : "A rate cannot be inferred from incomplete facts",
        confidence: numericPlanningResultAvailable ? confidenceToIndicator(output.confidence) : "limited",
      },
    ],
    savingsInsights: numericPlanningResultAvailable
      ? output.recommendations.slice(0, 3).map(toSavingsInsight)
      : [],
    topRecommendations: numericPlanningResultAvailable ? output.recommendations.slice(0, 5) : [],
    readinessScore,
    missingItems: getMissingItems(output.recommendations, output.calculationScope.reasons, numericPlanningResultAvailable),
    stateSnapshot: {
      state: numericPlanningResultAvailable ? profile.state : "Not determined",
      taxLiability: numericPlanningResultAvailable ? currentState.totalStateTaxes : null,
      lowestTaxState: numericPlanningResultAvailable ? lowestState.stateCode : null,
      potentialStateSavings: numericPlanningResultAvailable ? potentialStateSavings : null,
    },
  };
}

function toSavingsInsight(recommendation: TaxRecommendation): SavingsInsight {
  return {
    title: recommendation.title,
    estimatedSavings: recommendation.estimatedImpact,
    confidence: recommendation.confidence,
    riskLevel: recommendation.riskLevel,
    action: {
      label: recommendation.category === "deduction" ? "Explore deductions" : "Run comparison",
      href: recommendation.category === "deduction" ? "/deductions" : "/simulations",
    },
  };
}

function getReadinessScore(recommendations: TaxRecommendation[], filingReady: boolean): number {
  if (!filingReady) return 0;
  const highPriorityCount = recommendations.filter((item) => item.priority === "high").length;
  const mediumPriorityCount = recommendations.filter((item) => item.priority === "medium").length;
  return Math.max(38, 92 - highPriorityCount * 18 - mediumPriorityCount * 8);
}

function getReadinessLabel(score: number): string {
  if (score === 0) return "Tax facts require review before a result is determined";
  if (score > 80) return "Ready for report generation";
  if (score > 55) return "A few decisions need attention";
  return "Start with deductions and simulations";
}

function getMissingItems(
  recommendations: TaxRecommendation[],
  scopeReasons: readonly string[],
  numericPlanningResultAvailable: boolean,
): string[] {
  if (!numericPlanningResultAvailable) {
    return scopeReasons.slice(0, 4);
  }

  const items = recommendations
    .filter((recommendation) => recommendation.priority !== "low")
    .map((recommendation) => recommendation.nextAction);

  return items.length > 0 ? items.slice(0, 4) : ["No major missing items detected."];
}

function confidenceToIndicator(confidence: DashboardViewModel["output"]["confidence"]) {
  if (confidence === "high") return "high";
  if (confidence === "medium") return "moderate";
  return "limited";
}
