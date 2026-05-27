import { getSalesTaxNexusRule } from "@/data/tax/2026/business";
import type { BusinessIncomeByState, ProductTaxabilityType, SalesTaxNexusExposure, SalesTaxNexusResult } from "../types";

function stateTaxabilityForProduct(
  stateCode: string,
  productType: ProductTaxabilityType | undefined,
): SalesTaxNexusExposure["taxability"] {
  const rule = getSalesTaxNexusRule(stateCode);
  if (!rule) return "review_required";

  if (!rule.hasStatewideSalesTax && !rule.localOnly) {
    return "not_taxable";
  }

  if (productType === "tangible_goods" || productType === "marketplace_facilitated") {
    return rule.hasStatewideSalesTax || rule.localOnly ? "taxable" : "not_taxable";
  }

  if (productType === "digital_products") {
    return rule.digitalProductTaxability;
  }

  if (productType === "saas") {
    return rule.saasTaxability;
  }

  return "review_required";
}

function meetsThreshold(
  salesAmount: number,
  transactionCount: number,
  revenueThreshold: number | null,
  transactionThreshold: number | null,
  thresholdTest: SalesTaxNexusExposure["thresholdTest"],
): boolean {
  const salesMet = revenueThreshold !== null && salesAmount >= revenueThreshold;
  const transactionsMet = transactionThreshold !== null && transactionCount >= transactionThreshold;

  if (thresholdTest === "none") return false;
  if (thresholdTest === "sales_only") return salesMet;
  if (thresholdTest === "transactions_only") return transactionsMet;
  if (thresholdTest === "both") return salesMet && transactionsMet;
  return salesMet || transactionsMet;
}

function approachingThreshold(
  salesAmount: number,
  transactionCount: number,
  revenueThreshold: number | null,
  transactionThreshold: number | null,
  thresholdTest: SalesTaxNexusExposure["thresholdTest"],
): boolean {
  const salesNear = revenueThreshold !== null && salesAmount >= revenueThreshold * 0.75;
  const transactionsNear = transactionThreshold !== null && transactionCount >= transactionThreshold * 0.75;

  if (thresholdTest === "none") return false;
  if (thresholdTest === "sales_only") return salesNear;
  if (thresholdTest === "transactions_only") return transactionsNear;
  if (thresholdTest === "both") return salesNear && transactionsNear;
  return salesNear || transactionsNear;
}

export function evaluateSalesTaxNexus(incomeByState: BusinessIncomeByState[]): SalesTaxNexusResult {
  const exposures: SalesTaxNexusExposure[] = incomeByState.map((stateIncome) => {
    const rule = getSalesTaxNexusRule(stateIncome.stateCode);
    if (!rule) {
      return {
        stateCode: stateIncome.stateCode,
        stateName: stateIncome.stateCode,
        hasNexus: false,
        approachingNexus: false,
        exposureLevel: "review",
        salesAmount: stateIncome.taxableSales ?? stateIncome.grossSales,
        transactionCount: stateIncome.transactionCount ?? 0,
        revenueThreshold: null,
        transactionThreshold: null,
        thresholdTest: "none",
        registrationAction: "monitor",
        taxability: "review_required",
        notes: ["Missing sales tax nexus rule for state."],
      };
    }

    const marketplaceSales = Math.max(0, stateIncome.marketplaceSales ?? 0);
    const thresholdSales = Math.max(
      0,
      (stateIncome.taxableSales ?? stateIncome.grossSales) -
        (rule.marketplaceSalesIncluded === "excluded" ? marketplaceSales : 0),
    );
    const transactionCount = Math.max(0, stateIncome.transactionCount ?? 0);
    const hasNexus = meetsThreshold(
      thresholdSales,
      transactionCount,
      rule.revenueThreshold,
      rule.transactionThreshold,
      rule.thresholdTest,
    );
    const approachingNexus = !hasNexus && approachingThreshold(
      thresholdSales,
      transactionCount,
      rule.revenueThreshold,
      rule.transactionThreshold,
      rule.thresholdTest,
    );
    const taxability = stateTaxabilityForProduct(stateIncome.stateCode, stateIncome.productType);
    const exposureLevel: SalesTaxNexusExposure["exposureLevel"] = hasNexus
      ? "triggered"
      : approachingNexus
        ? "approaching"
        : taxability === "review_required" || taxability === "mixed"
          ? "review"
          : "monitor";
    const registrationAction: SalesTaxNexusExposure["registrationAction"] = hasNexus
      ? rule.localOnly
        ? "review_local_only"
        : "register_and_collect"
      : approachingNexus
        ? "prepare_registration"
        : "monitor";

    return {
      stateCode: stateIncome.stateCode,
      stateName: rule.stateName,
      hasNexus,
      approachingNexus,
      exposureLevel,
      salesAmount: thresholdSales,
      transactionCount,
      revenueThreshold: rule.revenueThreshold,
      transactionThreshold: rule.transactionThreshold,
      thresholdTest: rule.thresholdTest,
      registrationAction,
      taxability,
      notes: [
        ...rule.notes,
        `Measurement period: ${rule.measurementPeriod}.`,
        taxability === "review_required" || taxability === "mixed"
          ? "Product taxability requires state-specific review before collection setup."
          : `Product taxability modeled as ${taxability}.`,
      ],
    };
  });

  return {
    exposures,
    triggeredStates: exposures.filter((state) => state.hasNexus).map((state) => state.stateCode),
    approachingStates: exposures.filter((state) => state.approachingNexus).map((state) => state.stateCode),
    reviewStates: exposures
      .filter((state) => state.taxability === "mixed" || state.taxability === "review_required")
      .map((state) => state.stateCode),
    warnings: exposures
      .filter((state) => state.exposureLevel === "review")
      .map((state) => `${state.stateCode}: product taxability or local-only nexus requires review.`),
  };
}
