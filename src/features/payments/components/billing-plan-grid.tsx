"use client";

import * as React from "react";
import { Check, Loader2, ShieldCheck, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BILLING_PLANS, formatPlanPrice, type BillingPlanId } from "@/billing/plans";
import { trackProductEvent } from "@/lib/analytics/product-events";
import type { BillingOverview } from "../types";

interface BillingPlanGridProps {
  overview: BillingOverview;
  selectedPlanId?: BillingPlanId | null;
}

export function BillingPlanGrid({ overview, selectedPlanId = null }: BillingPlanGridProps) {
  const [pendingPlanId, setPendingPlanId] = React.useState<BillingPlanId | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const selectedPlanRef = React.useRef<HTMLDivElement | null>(null);
  const selectedPlanMessage = selectedPlanId
    ? "Plan selected from pricing. Confirm it below to update billing."
    : null;

  React.useEffect(() => {
    if (!selectedPlanId) return;
    selectedPlanRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [selectedPlanId]);

  const selectPlan = async (planId: BillingPlanId) => {
    setPendingPlanId(planId);
    setMessage(null);

    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan_id: planId }),
      });
      const payload = (await response.json()) as {
        checkoutUrl?: string;
        message?: string;
        error?: { message?: string };
      };

      if (!response.ok) {
        setMessage(payload.error?.message ?? "Billing checkout is not configured yet.");
        return;
      }

      trackProductEvent("billing_plan_selected", { planId });
      if (payload.checkoutUrl) {
        window.location.assign(payload.checkoutUrl);
      } else {
        setMessage(payload.message ?? "Plan selected. Checkout configuration is pending.");
      }
    } catch {
      setMessage("Unable to start billing checkout. Please try again.");
    } finally {
      setPendingPlanId(null);
    }
  };

  return (
    <div className="space-y-4">
      {(message ?? selectedPlanMessage) && (
        <div className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground" aria-live="polite">
          {message ?? selectedPlanMessage}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {BILLING_PLANS.map((plan) => {
          const isCurrent = plan.id === overview.currentPlanId;
          const isPending = pendingPlanId === plan.id;
          const isSelected = selectedPlanId === plan.id && !isCurrent;

          return (
            <section
              key={plan.id}
              ref={isSelected ? selectedPlanRef : undefined}
              className={`flex min-h-[420px] flex-col rounded-lg border bg-card p-5 ${
                isSelected || plan.id === "pro" ? "border-primary/35 bg-primary/5" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">{plan.badge}</p>
                  <h3 className="mt-1 text-xl font-semibold">{plan.name}</h3>
                </div>
                {isCurrent ? (
                  <span className="rounded-full border px-2 py-0.5 text-xs text-primary">Active</span>
                ) : isSelected ? (
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs text-primary">
                    Selected
                  </span>
                ) : plan.id === "pro" ? (
                  <Zap className="size-5 text-primary" aria-hidden="true" />
                ) : null}
              </div>

              <p className="mt-3 min-h-12 text-sm text-muted-foreground">{plan.description}</p>

              <div className="mt-4">
                <span className="text-3xl font-semibold">{formatPlanPrice(plan)}</span>
                <span className="text-sm text-muted-foreground"> / month</span>
              </div>

              <p className="mt-2 text-xs text-muted-foreground">{plan.recommendedFor}</p>

              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 rounded-md border bg-background px-3 py-2 text-xs text-muted-foreground">
                <p>
                  {plan.limits.reportExports === "unlimited"
                    ? "Unlimited report exports"
                    : `${plan.limits.reportExports} report exports per month`}
                </p>
                <p className="mt-1">
                  {plan.limits.aiRecommendationCredits === "unlimited"
                    ? "Unlimited AI recommendation credits"
                    : `${plan.limits.aiRecommendationCredits} AI recommendation credits per month`}
                </p>
              </div>

              <Button
                type="button"
                className="mt-4 w-full"
                variant={isCurrent ? "outline" : "default"}
                disabled={isCurrent || isPending}
                onClick={() => selectPlan(plan.id)}
              >
                {isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {isCurrent ? "Current plan" : isSelected ? `Confirm ${plan.name}` : "Choose plan"}
              </Button>
            </section>
          );
        })}
      </div>

      <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-4">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-1">
          <h4 className="text-sm font-semibold">Secure subscription controls</h4>
          <p className="text-xs text-muted-foreground">
            Plan state is stored on the organization billing record. Stripe checkout starts only when matching price
            identifiers are configured in the server environment.
          </p>
        </div>
      </div>
    </div>
  );
}
