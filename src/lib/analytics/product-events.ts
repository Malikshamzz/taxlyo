"use client";

import posthog from "posthog-js";

export type ProductAnalyticsEvent =
  | "simulation_started"
  | "simulation_completed"
  | "simulation_snapshot_saved"
  | "report_generated"
  | "report_exported"
  | "report_shared"
  | "billing_plan_selected"
  | "deduction_clicked"
  | "state_compared";

export function trackProductEvent(
  event: ProductAnalyticsEvent,
  properties?: Record<string, string | number | boolean | null>
) {
  if (typeof window === "undefined") return;

  if (posthog.__loaded) {
    posthog.capture(event, properties);
  }
}
