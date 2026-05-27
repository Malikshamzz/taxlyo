"use server";

import { getBillingPlan, getPlanIdFromMetadata, getStripePriceId } from "@/billing/plans";
import { createClient } from "@/services/supabase/server";
import type { Json } from "@/types/database";
import type { BillingOverview, Payment } from "../types";

type OrganizationBillingRow = {
  id: string;
  billing_status: BillingOverview["billingStatus"];
  metadata: Json;
};

function pickPlanFromProfilePreferences(preferences: Json): ReturnType<typeof getPlanIdFromMetadata> {
  return getPlanIdFromMetadata(preferences);
}

export async function getBillingOverview(): Promise<BillingOverview> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Unauthorized");

  const { data: organization } = await supabase
    .from("organizations")
    .select("id, billing_status, metadata")
    .eq("created_by", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const { data: profile } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", user.id)
    .maybeSingle();

  const organizationBilling = organization as OrganizationBillingRow | null;
  const planId = organizationBilling
    ? getPlanIdFromMetadata(organizationBilling.metadata)
    : pickPlanFromProfilePreferences(profile?.preferences ?? {});
  const currentPlan = getBillingPlan(planId);

  const { data: payments } = await supabase
    .from("payments")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  return {
    currentPlan,
    currentPlanId: currentPlan.id,
    billingStatus: organizationBilling?.billing_status ?? (currentPlan.id === "starter" ? "trialing" : "active"),
    organizationId: organizationBilling?.id ?? null,
    invoices: (payments ?? []) as Payment[],
    checkoutConfigured: Boolean(getStripePriceId(currentPlan)),
  };
}
