"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { Save, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Profile } from "@/features/settings/types";
import type { TaxProfile } from "@/services/tax-engine";
import { STATE_NAME_TO_CODE, normalizeStateCode } from "@/entities/tax-profile/defaults";
import { useOptionalTaxProfileState } from "@/entities/tax-profile/provider";
import { trackProductEvent } from "@/lib/analytics/product-events";
import { savePlanningScenarioDraftAction } from "../server/actions";
import {
  simulationFormSchema,
  type SimulationFormInput,
  type SimulationFormRawInput,
} from "../schemas/simulation-form.schema";
import { runScenarioMatrix } from "../services/scenario-matrix-engine";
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

const STATE_OPTIONS = Array.from(new Set(Object.values(STATE_NAME_TO_CODE))).sort();

function getTargetState(state: string) {
  return state === "TX" ? "CA" : "TX";
}

function getInitialValues(
  initialProfile?: Profile | null,
  profile?: TaxProfile,
  retirementContribution = 0
): SimulationFormInput {
  if (profile) {
    // A central profile marked needs_review may contain onboarding metadata or
    // an unreconciled planning draft. It is not allowed to prefill a taxpayer
    // amount as though the value came from a W-2, 1099, ledger, or return.
    const hasPlanningInputs = profile.calculationInputStatus !== "needs_review";
    const income = hasPlanningInputs
      ? profile.incomeSources.reduce((sum, item) => sum + item.amount, 0)
      : 0;
    const deductions = hasPlanningInputs
      ? profile.deductions.reduce((sum, item) => sum + item.amount, 0)
      : 0;

    return {
      income,
      state: normalizeStateCode(profile.state),
      targetState: getTargetState(normalizeStateCode(profile.state)),
      businessType: profile.entityType,
      deductions,
      filingStatus: profile.filingStatus,
      growthRate: Math.round((profile.growthRate ?? 0.05) * 100),
      deductionBoostPercent: 5,
      retirementContribution,
      comparisonMode: "full_matrix",
    };
  }

  if (!initialProfile) {
    return {
      income: 0,
      state: "CA",
      targetState: "TX",
      businessType: "sole_proprietorship",
      deductions: 0,
      filingStatus: "single",
      growthRate: 5,
      deductionBoostPercent: 5,
      retirementContribution: 0,
      comparisonMode: "full_matrix",
    };
  }

  const stateCode = normalizeStateCode(initialProfile.state);
  const businessType = initialProfile.business_type || 'sole_proprietorship';

  return {
    // `profiles.income_range` is onboarding metadata, not an income fact. A
    // midpoint (and an assumed deduction percentage) would produce a false
    // taxpayer estimate before the user has entered any planning inputs.
    income: 0,
    state: stateCode,
    targetState: getTargetState(stateCode),
    businessType: businessType as SimulationFormInput["businessType"],
    deductions: 0,
    filingStatus: "single",
    growthRate: 5,
    deductionBoostPercent: 5,
    retirementContribution: 0,
    comparisonMode: "full_matrix",
  };
}

export function SimulationForm({ initialProfile }: { initialProfile?: Profile | null }) {
  const [step, setStep] = React.useState(1);
  const [snapshotStatus, setSnapshotStatus] = React.useState<"idle" | "saving" | "saved" | "error">("idle");
  const taxProfileContext = useOptionalTaxProfileState();
  const resolvedDefaultValues = React.useMemo(
    () => getInitialValues(
      initialProfile,
      taxProfileContext?.profile,
      taxProfileContext?.planning.annualRetirementContribution ?? 0
    ),
    [initialProfile, taxProfileContext?.planning.annualRetirementContribution, taxProfileContext?.profile]
  );
  const form = useForm<SimulationFormRawInput, unknown, SimulationFormInput>({
    resolver: zodResolver(simulationFormSchema),
    defaultValues: resolvedDefaultValues,
    mode: "onChange",
  });
  const values = useWatch({ control: form.control });
  const normalizedValues = simulationFormSchema.parse({ ...resolvedDefaultValues, ...values });
  const profile = React.useMemo(
    () => simulationFormToProfile(normalizedValues, taxProfileContext?.profile.taxYear ?? 2026),
    [normalizedValues, taxProfileContext?.profile.taxYear],
  );
  const scenarioMatrix = React.useMemo(() => {
    const mode = normalizedValues.comparisonMode;
    const relocationStates = mode === "entity" || mode === "retirement" || mode === "quarterly"
      ? []
      : [normalizedValues.targetState.toUpperCase()];
    const businessStructures = mode === "relocation" || mode === "retirement" || mode === "quarterly"
      ? [normalizedValues.businessType]
      : ["sole_proprietorship", "llc", "s_corp", "c_corp"] as const;
    const retirementContributions = mode === "relocation" || mode === "entity" || mode === "quarterly"
      ? []
      : normalizedValues.retirementContribution > 0
        ? [normalizedValues.retirementContribution]
        : [];
    const deductionIncreaseRates = mode === "retirement" || mode === "quarterly"
      ? []
      : [normalizedValues.deductionBoostPercent / 100];
    const incomeGrowthRates = mode === "relocation" || mode === "entity" || mode === "retirement"
      ? []
      : [normalizedValues.growthRate / 100];

    return runScenarioMatrix({
      baseProfile: profile,
      options: {
        incomeGrowthRates,
        relocationStates,
        deductionIncreaseRates,
        retirementContributions,
        businessStructures: [...businessStructures],
        includeContractorVsEmployee: mode === "full_matrix" || mode === "entity",
        includeQuarterlyForecast: mode === "full_matrix" || mode === "quarterly",
        quarterlyPaymentPreference: taxProfileContext?.planning.quarterlyPaymentPreference ?? "safe_harbor",
      },
    });
  }, [normalizedValues, profile, taxProfileContext?.planning.quarterlyPaymentPreference]);
  const output = scenarioMatrix.baseline.output;

  React.useEffect(() => {
    trackProductEvent("simulation_started", { surface: "live_form" });
  }, []);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      // Form values are an isolated planning experiment. They must not
      // overwrite source-reconciled profile facts or leave a cross-session
      // browser cache that can be mistaken for a taxpayer calculation.
      taxProfileContext?.updatePlanning({
        annualRetirementContribution: normalizedValues.retirementContribution,
      });
      trackProductEvent("simulation_completed", {
        state: profile.state,
        calculationScope: "planning_only",
        hasEnteredIncome: normalizedValues.income > 0,
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [normalizedValues.income, normalizedValues.retirementContribution, profile.state, taxProfileContext]);

  const saveSnapshot = async () => {
    setSnapshotStatus("saving");
    try {
      await savePlanningScenarioDraftAction({
        taxYear: profile.taxYear,
        state: normalizedValues.state,
        targetState: normalizedValues.targetState,
        businessType: normalizedValues.businessType,
        filingStatus: normalizedValues.filingStatus,
        annualIncomeDollars: normalizedValues.income,
        knownDeductionsDollars: normalizedValues.deductions,
        growthRatePercent: normalizedValues.growthRate,
        deductionBoostPercent: normalizedValues.deductionBoostPercent,
        retirementContributionDollars: normalizedValues.retirementContribution,
        comparisonMode: normalizedValues.comparisonMode,
      });
      setSnapshotStatus("saved");
      trackProductEvent("simulation_snapshot_saved", {
        scenarios: scenarioMatrix.snapshots.length,
        storage: "unverified_planning_draft",
      });
    } catch (error) {
      console.error("Failed to save scenario snapshot:", error);
      setSnapshotStatus("error");
    }
  };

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
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="growthRate">Income growth %</Label>
                  <Input id="growthRate" type="number" {...form.register("growthRate", { valueAsNumber: true })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="deductionBoostPercent">Deduction boost %</Label>
                  <Input id="deductionBoostPercent" type="number" {...form.register("deductionBoostPercent", { valueAsNumber: true })} />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="state">State</Label>
                <select id="state" {...form.register("state")} className="h-9 w-full rounded-lg border bg-background px-3 text-sm">
                  {STATE_OPTIONS.map((state) => (
                    <option key={state} value={state}>{state}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="targetState">Relocation state</Label>
                <select id="targetState" {...form.register("targetState")} className="h-9 w-full rounded-lg border bg-background px-3 text-sm">
                  {STATE_OPTIONS.map((state) => (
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
            <div className="space-y-4">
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
              <div className="space-y-2">
                <Label htmlFor="retirementContribution">Retirement contribution</Label>
                <Input id="retirementContribution" type="number" {...form.register("retirementContribution", { valueAsNumber: true })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="comparisonMode">Comparison mode</Label>
                <select id="comparisonMode" {...form.register("comparisonMode")} className="h-9 w-full rounded-lg border bg-background px-3 text-sm">
                  <option value="full_matrix">Full matrix</option>
                  <option value="relocation">Relocation</option>
                  <option value="entity">Entity</option>
                  <option value="retirement">Retirement</option>
                  <option value="quarterly">Quarterly</option>
                </select>
              </div>
            </div>
          )}

          <div className="sticky bottom-4 grid grid-cols-2 gap-2 rounded-lg bg-background/95 pt-2 backdrop-blur">
            <Button type="button" variant="outline" onClick={() => setStep(Math.max(1, step - 1))}>
              Back
            </Button>
            <Button type="button" onClick={() => setStep(Math.min(3, step + 1))}>
              {step === 3 ? "Live results ready" : "Next"}
            </Button>
            <Button type="button" variant="outline" className="col-span-2 gap-2" onClick={saveSnapshot} disabled={snapshotStatus === "saving"}>
              <Save className="size-4" />
              {snapshotStatus === "saving" ? "Saving planning draft" : snapshotStatus === "saved" ? "Planning draft saved" : "Save unverified planning draft"}
            </Button>
            {snapshotStatus === "error" && (
              <p className="col-span-2 text-xs text-destructive">Planning draft save failed. No tax result was saved to your profile.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <SimulationResults output={output} matrix={scenarioMatrix} />
        <Card className="rounded-lg">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>{output.calculationScope.filingReady ? "Scenario matrix" : "Scenario matrix — planning only"}</CardTitle>
              {!output.calculationScope.filingReady && (
                <p className="mt-1 text-xs text-muted-foreground">Tax deltas below are exploratory comparisons, not filing or payment amounts.</p>
              )}
            </div>
            <SlidersHorizontal className="size-5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {scenarioMatrix.comparisonRows.slice(0, 6).map((row) => (
              <div key={row.id} className="rounded-md border px-3 py-2">
                <p className="truncate text-sm font-medium">{row.scenario}</p>
                <p className="text-xs text-muted-foreground">
                  {row.state} - {row.entityType.replaceAll("_", " ")}
                </p>
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span>${Math.round(row.totalTax).toLocaleString()}</span>
                  <span className={output.calculationScope.filingReady
                    ? row.taxDelta <= 0 ? "text-success" : "text-destructive"
                    : "text-muted-foreground"}>
                    {row.taxDelta === 0 ? "$0" : `${row.taxDelta > 0 ? "+" : "-"}$${Math.abs(Math.round(row.taxDelta)).toLocaleString()}`}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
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
