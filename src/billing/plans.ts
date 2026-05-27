import { z } from "zod";
import type { Json } from "@/types/database";

export const billingPlanIdSchema = z.enum(["starter", "pro", "business"]);

export type BillingPlanId = z.infer<typeof billingPlanIdSchema>;

export interface BillingPlan {
  id: BillingPlanId;
  name: string;
  badge: string;
  description: string;
  monthlyPrice: number;
  annualPrice: number;
  stripePriceEnvKey?: string;
  limits: {
    simulations: number | "unlimited";
    reportExports: number | "unlimited";
    aiRecommendationCredits: number | "unlimited";
    smartExpenseInsights: number | "unlimited";
    organizations: number;
    users: number;
  };
  features: string[];
  recommendedFor: string;
}

export const BILLING_PLANS: BillingPlan[] = [
  {
    id: "starter",
    name: "Starter",
    badge: "Free",
    description: "Core profile, income tracking, and basic federal planning for early-stage users.",
    monthlyPrice: 0,
    annualPrice: 0,
    limits: {
      simulations: 3,
      reportExports: 2,
      aiRecommendationCredits: 5,
      smartExpenseInsights: 10,
      organizations: 1,
      users: 1,
    },
    features: [
      "Federal and basic state summary",
      "Three active simulations",
      "Two report exports per month",
      "Offline dashboard cache",
    ],
    recommendedFor: "Creators validating their first tax plan",
  },
  {
    id: "pro",
    name: "TaxLayer Pro",
    badge: "Most popular",
    description: "Advanced AI insights, state comparisons, PDF exports, and quarterly planning.",
    monthlyPrice: 19,
    annualPrice: 190,
    stripePriceEnvKey: "STRIPE_PRICE_TAXLAYER_PRO",
    limits: {
      simulations: "unlimited",
      reportExports: "unlimited",
      aiRecommendationCredits: 150,
      smartExpenseInsights: 300,
      organizations: 1,
      users: 1,
    },
    features: [
      "Unlimited simulations and report exports",
      "Audit-risk insight cards",
      "Quarterly safe harbor planning",
      "Multi-state comparison mode",
    ],
    recommendedFor: "Freelancers, creators, and solo LLC owners",
  },
  {
    id: "business",
    name: "Business",
    badge: "Growth",
    description: "Business entity modeling, S-Corp planning, limited AI deduction intelligence, and enhanced reporting.",
    monthlyPrice: 49,
    annualPrice: 490,
    stripePriceEnvKey: "STRIPE_PRICE_TAXLAYER_BUSINESS",
    limits: {
      simulations: "unlimited",
      reportExports: "unlimited",
      aiRecommendationCredits: 500,
      smartExpenseInsights: 1000,
      organizations: 1,
      users: 1,
    },
    features: [
      "LLC vs S-Corp comparisons",
      "Business health reports",
      "AI Write-Off Recommendations",
      "AI Deduction Intelligence",
      "Smart Expense Insights",
      "Priority support queue",
    ],
    recommendedFor: "Agencies, ecommerce sellers, and growing SMBs",
  },
];

export const DEFAULT_BILLING_PLAN_ID: BillingPlanId = "starter";

export function getBillingPlan(planId: string | null | undefined): BillingPlan {
  const parsed = billingPlanIdSchema.safeParse(planId);
  const resolvedPlanId = parsed.success ? parsed.data : DEFAULT_BILLING_PLAN_ID;
  return BILLING_PLANS.find((plan) => plan.id === resolvedPlanId) ?? BILLING_PLANS[0];
}

function asRecord(value: Json | null | undefined): Record<string, Json> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, Json>;
}

export function getPlanIdFromMetadata(metadata: Json | null | undefined): BillingPlanId {
  const record = asRecord(metadata);
  const billing = asRecord(record.billing);
  const planId = typeof billing.plan_id === "string" ? billing.plan_id : record.plan_id;
  const parsed = billingPlanIdSchema.safeParse(planId);
  return parsed.success ? parsed.data : DEFAULT_BILLING_PLAN_ID;
}

export function getStripePriceId(plan: BillingPlan): string | null {
  if (!plan.stripePriceEnvKey) return null;
  return process.env[plan.stripePriceEnvKey] ?? null;
}

export function formatPlanPrice(plan: BillingPlan) {
  if (plan.monthlyPrice === 0) return "$0";
  return `$${plan.monthlyPrice}`;
}
