import { describe, expect, it } from "vitest";
import { BILLING_PLANS, billingPlanIdSchema, getBillingPlan } from "../src/billing/plans";

describe("billing plan catalog", () => {
  it("removes custom enterprise pricing from selectable plans", () => {
    expect(BILLING_PLANS.map((plan) => plan.id)).toEqual(["starter", "pro", "business"]);
    expect(billingPlanIdSchema.safeParse("enterprise").success).toBe(false);
    expect(getBillingPlan("enterprise").id).toBe("starter");
  });

  it("gates Business AI recommendations with finite monthly quotas", () => {
    const businessPlan = getBillingPlan("business");

    expect(businessPlan.features).toContain("AI Write-Off Recommendations");
    expect(businessPlan.features).toContain("AI Deduction Intelligence");
    expect(businessPlan.features).toContain("Smart Expense Insights");
    expect(businessPlan.features.join(" ")).not.toMatch(/advisor|team/i);
    expect(businessPlan.limits.aiRecommendationCredits).toBe(500);
    expect(businessPlan.limits.smartExpenseInsights).toBe(1000);
  });
});
