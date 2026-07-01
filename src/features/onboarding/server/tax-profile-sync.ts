import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/services/supabase/server";
import type { Database, Json } from "@/types/database";
import { DatabaseError } from "@/lib/errors";
import { normalizeStateCode } from "@/entities/tax-profile/defaults";
import type { OnboardingFormData } from "../schemas";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
type TaxProfileRow = Database["public"]["Tables"]["tax_profiles"]["Row"];
type TaxProfileInsert = Database["public"]["Tables"]["tax_profiles"]["Insert"];
type TaxProfileUpdate = Database["public"]["Tables"]["tax_profiles"]["Update"];
type OnboardingSessionInsert = Database["public"]["Tables"]["onboarding_sessions"]["Insert"];
type OnboardingSessionUpdate = Database["public"]["Tables"]["onboarding_sessions"]["Update"];
type JsonObject = { [key: string]: Json | undefined };

function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

import type { InvestmentAccount } from "@/types/profile.types";

function profilePreferences(metadata: Partial<OnboardingFormData>): JsonObject {
  const accounts = (metadata.investments?.accounts || []) as Partial<InvestmentAccount>[];
  const primaryIraOr401k = accounts.find((a) => 
    a?.accountType?.includes('ira') || a?.accountType?.includes('401k')
  );
  
  const annualRetirementContribution = accounts.reduce(
    (acc: number, cur) => acc + (cur?.annualContributionCents || 0), 
    0
  ) / 100;

  const medicalExpensesCents = metadata.deductions?.preferences?.medicalExpensesCents || 0;

  return {
    onboarding: toJson({
      taxOptimizationGoals: [],
      aiPersonalizationEnabled: true,
      retirementPlanType: primaryIraOr401k?.accountType || "none",
      annualRetirementContribution,
      healthcareDeductionEstimate: medicalExpensesCents / 100,
      quarterlyPaymentPreference: "safe_harbor",
    }),
  };
}

async function loadActiveTaxProfile(
  supabase: SupabaseServerClient,
  userId: string,
  taxYear: number
): Promise<TaxProfileRow | null> {
  const { data, error } = await supabase
    .from("tax_profiles")
    .select("*")
    .eq("user_id", userId)
    .eq("tax_year", taxYear)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    throw new DatabaseError("Failed to load active tax profile: " + error.message);
  }

  return data as TaxProfileRow | null;
}

async function upsertTaxProfile(
  supabase: SupabaseServerClient,
  user: User,
  metadata: Partial<OnboardingFormData>
): Promise<TaxProfileRow> {
  const taxYear = metadata.taxYear || 2026;
  const existing = await loadActiveTaxProfile(supabase, user.id, taxYear);
  
  const primaryPeriod = metadata.state_residency?.periods?.find(p => p.isPrimary) || metadata.state_residency?.periods?.[0];
  const rawState = primaryPeriod?.stateCode || "US";
  const stateCode = normalizeStateCode(rawState);
  
  const filingStatus = metadata.filing?.filingStatus || "single";
  const nowPreferences = profilePreferences(metadata);
  const city = primaryPeriod?.locality || null;

  if (existing) {
    const update: TaxProfileUpdate = {
      filing_status: filingStatus,
      primary_state_code: stateCode,
      primary_locality: city,
      preferences: {
        ...(typeof existing.preferences === "object" && !Array.isArray(existing.preferences)
          ? existing.preferences
          : {}),
        ...nowPreferences,
      },
    };

    const { data, error } = await supabase
      .from("tax_profiles")
      .update(update)
      .eq("id", existing.id)
      .select("*")
      .single();

    if (error || !data) {
      throw new DatabaseError("Failed to update tax profile: " + (error?.message ?? "No data returned"));
    }

    return data as TaxProfileRow;
  }

  const incomeSources = (metadata.income?.sources || []) as Partial<import("@/types/profile.types").IncomeSource>[];
  const totalIncomeCents = incomeSources.reduce((acc: number, cur) => acc + (cur?.amountCents || 0), 0);
  const totalIncomeDollars = totalIncomeCents / 100;
  
  let estimatedIncomeRange = "under_50k";
  if (totalIncomeDollars >= 500000) estimatedIncomeRange = "over_500k";
  else if (totalIncomeDollars >= 250000) estimatedIncomeRange = "250k_500k";
  else if (totalIncomeDollars >= 100000) estimatedIncomeRange = "100k_250k";
  else if (totalIncomeDollars >= 50000) estimatedIncomeRange = "50k_100k";

  const insert: TaxProfileInsert = {
    user_id: user.id,
    tax_year: taxYear,
    filing_status: filingStatus,
    primary_state_code: stateCode,
    primary_locality: city,
    residency_type: "resident",
    status: "active",
    household_metadata: {
      source: "onboarding",
      estimatedIncome: estimatedIncomeRange,
    },
    preferences: nowPreferences,
  };

  const { data, error } = await supabase
    .from("tax_profiles")
    .insert(insert)
    .select("*")
    .single();

  if (error || !data) {
    throw new DatabaseError("Failed to create tax profile: " + (error?.message ?? "No data returned"));
  }

  return data as TaxProfileRow;
}

async function upsertOnboardingSession(
  supabase: SupabaseServerClient,
  user: User,
  taxProfile: TaxProfileRow,
  metadata: Partial<OnboardingFormData>
) {
  const { data: existing, error: existingError } = await supabase
    .from("onboarding_sessions")
    .select("id, version")
    .eq("user_id", user.id)
    .eq("tax_profile_id", taxProfile.id)
    .maybeSingle();

  if (existingError) {
    throw new DatabaseError("Failed to load onboarding session: " + existingError.message);
  }

  const now = new Date().toISOString();
  if (existing) {
    const update: OnboardingSessionUpdate = {
      current_step: "complete",
      status: "completed",
      version: existing.version + 1,
      payload: toJson(metadata),
      completed_at: now,
      updated_at: now,
    };

    const { error } = await supabase
      .from("onboarding_sessions")
      .update(update)
      .eq("id", existing.id);

    if (error) {
      throw new DatabaseError("Failed to update onboarding session: " + error.message);
    }

    return;
  }

  const insert: OnboardingSessionInsert = {
    user_id: user.id,
    tax_profile_id: taxProfile.id,
    current_step: "complete",
    status: "completed",
    version: 1,
    payload: toJson(metadata),
    completed_at: now,
  };

  const { error } = await supabase.from("onboarding_sessions").insert(insert);

  if (error) {
    throw new DatabaseError("Failed to create onboarding session: " + error.message);
  }
}

export async function syncOnboardingToTaxProfile(
  supabase: SupabaseServerClient,
  user: User,
  metadata: Partial<OnboardingFormData>
) {
  const taxProfile = await upsertTaxProfile(supabase, user, metadata);
  await upsertOnboardingSession(supabase, user, taxProfile, metadata);

  return taxProfile;
}
