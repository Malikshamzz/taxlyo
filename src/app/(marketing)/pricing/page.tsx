import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BILLING_PLANS } from "@/billing/plans";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Compare Taxlyo Starter, Pro, and Business plans with clear limits and upgrade paths.",
};

const comparisonRows = [
  { label: "Simulations", key: "simulations" },
  { label: "Report exports", key: "reportExports" },
  { label: "AI recommendation credits", key: "aiRecommendationCredits" },
  { label: "Smart expense insights", key: "smartExpenseInsights" },
  { label: "Organizations", key: "organizations" },
  { label: "Users", key: "users" },
] as const;

function getPlanSignupHref(planId: string) {
  const redirect = `/settings/billing?plan=${encodeURIComponent(planId)}`;
  const params = new URLSearchParams({
    plan: planId,
    redirect,
  });

  return `/auth/register?${params.toString()}`;
}

function formatLimit(value: number | "unlimited") {
  return value === "unlimited" ? "Unlimited" : String(value);
}

export default function Page() {
  return (
    <>
      <section className="border-b border-border bg-secondary/30">
        <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">
              Pricing
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-normal text-foreground sm:text-5xl">
              Simple plans for serious tax planning.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              Every plan includes the same trust posture: deterministic calculations, current-year
              data, and the ability to explain where each number came from.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild>
                <Link href="/contact">
                  Talk to sales
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/features">Review features</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-4 lg:grid-cols-3">
          {BILLING_PLANS.map((plan) => {
            const highlighted = plan.id === "pro";
            return (
              <Card
                key={plan.id}
                className={highlighted ? "border-primary/40 shadow-lg shadow-primary/5" : undefined}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardDescription>{plan.badge}</CardDescription>
                      <CardTitle className="mt-2 text-2xl">{plan.name}</CardTitle>
                    </div>
                    {highlighted ? <ShieldCheck className="size-5 text-primary" aria-hidden /> : null}
                  </div>
                  <CardDescription className="mt-3">{plan.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div>
                    <p className="text-3xl font-semibold text-foreground">
                      {plan.monthlyPrice === 0 ? "$0" : `$${plan.monthlyPrice}`}
                      <span className="text-base font-medium text-muted-foreground">/month</span>
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {plan.annualPrice === 0 ? "Free forever" : `$${plan.annualPrice}/year billed annually`}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {plan.features.map((feature) => (
                      <div key={feature} className="flex gap-2 text-sm text-muted-foreground">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        <span>{feature}</span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-border/70 bg-muted/20 p-3 text-sm">
                    <p className="font-medium text-foreground">Recommended for</p>
                    <p className="mt-1 text-muted-foreground">{plan.recommendedFor}</p>
                  </div>

                  <Button asChild className="w-full" variant={highlighted ? "default" : "outline"}>
                    <Link href={getPlanSignupHref(plan.id)}>
                      {highlighted ? "Start with Pro" : "Choose this plan"}
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="border-t border-border bg-muted/20">
        <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 className="text-2xl font-semibold tracking-normal text-foreground">
              Compare limits side by side
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              The pricing model stays straightforward: start small, upgrade when planning volume grows,
              and keep the trust layer intact at every tier.
            </p>
          </div>

          <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-background">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Limit</th>
                  {BILLING_PLANS.map((plan) => (
                    <th key={plan.id} className="px-4 py-3 font-medium">
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {comparisonRows.map((row) => (
                  <tr key={row.label}>
                    <td className="px-4 py-3 font-medium text-foreground">{row.label}</td>
                    {BILLING_PLANS.map((plan) => (
                      <td key={plan.id} className="px-4 py-3 text-muted-foreground">
                        {formatLimit(plan.limits[row.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}
