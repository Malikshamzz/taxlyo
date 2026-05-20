"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { runTaxCalculationPipeline } from "@/services/tax-engine";
import { saveSimulationCache } from "@/lib/cache/simulation-cache";
import { trackProductEvent } from "@/lib/analytics/product-events";
import {
  simulationFormSchema,
  type SimulationFormInput,
  type SimulationFormRawInput,
} from "../schemas/simulation-form.schema";
import { simulationFormToProfile } from "../utils/profile";
import { SimulationResults } from "./simulation-results";

const TaxBreakdownChart = dynamic(() => import("./tax-breakdown-chart").then((mod) => mod.TaxBreakdownChart), {
  ssr: false,
  loading: () => <div className="h-[220px] animate-pulse rounded-lg bg-muted" />,
});
const ProjectionChart = dynamic(() => import("./projection-chart").then((mod) => mod.ProjectionChart), {
  ssr: false,
  loading: () => <div className="h-[220px] animate-pulse rounded-lg bg-muted" />,
});
const SimulationComparisonChart = dynamic(() => import("./comparison-chart").then((mod) => mod.SimulationComparisonChart), {
  ssr: false,
  loading: () => <div className="h-[220px] animate-pulse rounded-lg bg-muted" />,
});

const defaultValues: SimulationFormInput = {
  income: 85000,
  state: "CA",
  businessType: "sole_proprietorship",
  deductions: 5000,
  filingStatus: "single",
};

export function SimulationForm() {
  const [step, setStep] = React.useState(1);
  const form = useForm<SimulationFormRawInput, unknown, SimulationFormInput>({
    resolver: zodResolver(simulationFormSchema),
    defaultValues,
    mode: "onChange",
  });
  const values = useWatch({ control: form.control });
  const normalizedValues = simulationFormSchema.parse({ ...defaultValues, ...values });
  const profile = React.useMemo(() => simulationFormToProfile(normalizedValues), [normalizedValues]);
  const output = React.useMemo(() => runTaxCalculationPipeline(profile), [profile]);

  React.useEffect(() => {
    trackProductEvent("simulation_started", { surface: "live_form" });
  }, []);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      void saveSimulationCache({
        id: profile.id ?? "live-simulation",
        updatedAt: new Date().toISOString(),
        profile,
        output,
      });
      trackProductEvent("simulation_completed", {
        state: profile.state,
        liability: output.taxLiability.total,
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [profile, output]);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,420px)_1fr]">
      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Build a scenario</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setStep(item)}
                className={`h-2 rounded-full ${step >= item ? "bg-primary" : "bg-muted"}`}
                aria-label={`Go to step ${item}`}
              />
            ))}
          </div>

          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="income">Annual income</Label>
                <Input id="income" type="number" {...form.register("income", { valueAsNumber: true })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="deductions">Known deductions</Label>
                <Input id="deductions" type="number" {...form.register("deductions", { valueAsNumber: true })} />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="state">State</Label>
                <select id="state" {...form.register("state")} className="h-9 w-full rounded-lg border bg-background px-3 text-sm">
                  {["CA", "NY", "TX", "FL", "WA"].map((state) => (
                    <option key={state} value={state}>{state}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="filingStatus">Filing status</Label>
                <select id="filingStatus" {...form.register("filingStatus")} className="h-9 w-full rounded-lg border bg-background px-3 text-sm">
                  <option value="single">Single</option>
                  <option value="married_jointly">Married jointly</option>
                  <option value="married_separately">Married separately</option>
                  <option value="head_of_household">Head of household</option>
                </select>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-2">
              <Label htmlFor="businessType">Business type</Label>
              <select id="businessType" {...form.register("businessType")} className="h-9 w-full rounded-lg border bg-background px-3 text-sm">
                <option value="sole_proprietorship">Sole proprietor</option>
                <option value="llc">LLC</option>
                <option value="s_corp">S-Corp</option>
                <option value="c_corp">C-Corp</option>
                <option value="partnership">Partnership</option>
                <option value="other">Other</option>
              </select>
            </div>
          )}

          <div className="sticky bottom-4 grid grid-cols-2 gap-2 rounded-lg bg-background/95 pt-2 backdrop-blur">
            <Button type="button" variant="outline" onClick={() => setStep(Math.max(1, step - 1))}>
              Back
            </Button>
            <Button type="button" onClick={() => setStep(Math.min(3, step + 1))}>
              {step === 3 ? "Live results ready" : "Next"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <SimulationResults output={output} />
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="rounded-lg">
            <CardHeader><CardTitle>Tax breakdown</CardTitle></CardHeader>
            <CardContent><TaxBreakdownChart output={output} /></CardContent>
          </Card>
          <Card className="rounded-lg">
            <CardHeader><CardTitle>Projection</CardTitle></CardHeader>
            <CardContent><ProjectionChart output={output} /></CardContent>
          </Card>
          <Card className="rounded-lg">
            <CardHeader><CardTitle>State comparison</CardTitle></CardHeader>
            <CardContent><SimulationComparisonChart output={output} /></CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
