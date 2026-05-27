import { z } from "zod";
import type { Json } from "@/types/database";

export const billingPlanIdSchema = z.enum(["starter", "pro", "business", "enterprise"]);

export type BillingPlanId = z.infer<typeof billingPlanIdSchema>;

export interface BillingPlan {
  id: BillingPlanId;
  name: string;
  badge: string;
  description: string;
  monthlyPrice: number | null;
  annualPrice: number | null;
  stripePriceEnvKey?: string;
  limits: {
    simulations: number | "unlimited";
    reportExports: number | "unlimited";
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
    badge: "Team",
    description: "Business entity modeling, S-Corp planning, team workflows, and enhanced reporting.",
    monthlyPrice: 49,
    annualPrice: 490,
    stripePriceEnvKey: "STRIPE_PRICE_TAXLAYER_BUSINESS",
    limits: {
      simulations: "unlimited",
      reportExports: "unlimited",
      organizations: 3,
      users: 5,
    },
    features: [
      "LLC vs S-Corp comparisons",
      "Business health reports",
      "Team and advisor access",
      "Priority support queue",
    ],
    recommendedFor: "Agencies, ecommerce sellers, and growing SMBs",
  },
  {
    id: "enterprise",
    name: "Enterprise",
    badge: "Custom",
    description: "Advanced controls for firms, multi-entity organizations, and high-volume reporting.",
    monthlyPrice: null,
    annualPrice: null,
    stripePriceEnvKey: "STRIPE_PRICE_TAXLAYER_ENTERPRISE",
    limits: {
      simulations: "unlimited",
      reportExports: "unlimited",
      organizations: 25,
      users: 50,
    },
    features: [
      "Custom billing and usage limits",
      "Enterprise audit logs",
      "Dedicated compliance workflow",
      "Security review support",
    ],
    recommendedFor: "Tax teams, finance teams, and advisory firms",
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
  if (plan.monthlyPrice === null) return "Custom";
  if (plan.monthlyPrice === 0) return "$0";
  return `$${plan.monthlyPrice}`;
}
