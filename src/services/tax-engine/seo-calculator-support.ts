import type { AIReadyTaxOutput } from "./structured-output";
import type { TaxProfile } from "./profile";

export type SeoCalculatorPageType =
  | "calculator_landing"
  | "state_page"
  | "comparison_page"
  | "ai_retrieval_snippet";

export interface SeoCalculatorPayload {
  pageType: SeoCalculatorPageType;
  routePattern: string;
  productSurface: "marketing";
  appSurface: "product";
  structuredSnippet: {
    title: string;
    taxLiability: number;
    estimatedSavings: number;
    confidence: string;
    riskLevel: string;
    topRecommendationIds: string[];
  };
}

export function createSeoCalculatorPayload(
  profile: TaxProfile,
  output: AIReadyTaxOutput,
  pageType: SeoCalculatorPageType
): SeoCalculatorPayload {
  return {
    pageType,
    routePattern: getRoutePattern(profile, pageType),
    productSurface: "marketing",
    appSurface: "product",
    structuredSnippet: {
      title: getSnippetTitle(profile, pageType),
      taxLiability: output.taxLiability.total,
      estimatedSavings: output.estimatedSavings.total,
      confidence: output.confidence,
      riskLevel: output.riskLevel,
      topRecommendationIds: output.recommendations.slice(0, 3).map((item) => item.id),
    },
  };
}

function getRoutePattern(profile: TaxProfile, pageType: SeoCalculatorPageType): string {
  if (pageType === "comparison_page") {
    return "/california-vs-texas-tax-calculator";
  }

  if (pageType === "state_page") {
    return `/${profile.state.toLowerCase()}-freelancer-tax-estimator`;
  }

  if (pageType === "ai_retrieval_snippet") {
    return "/self-employment-tax-calculator";
  }

  return "/freelancer-tax-estimator";
}

function getSnippetTitle(profile: TaxProfile, pageType: SeoCalculatorPageType): string {
  if (pageType === "comparison_page") {
    return "State tax comparison calculator";
  }

  if (pageType === "state_page") {
    return `${profile.state} freelancer tax estimator`;
  }

  return "Self-employment tax calculator";
}
