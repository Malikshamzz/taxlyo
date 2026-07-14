import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/services/supabase/server";
import type { Database, Json } from "@/types/database";
import {
  buildCentralTaxProfileState,
  type CentralTaxProfileState,
  type OnboardingProfileInput,
  type QuarterlyPaymentPreference,
} from "./defaults";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
type LegacyProfile = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  | "id"
  | "email"
  | "full_name"
  | "state"
  | "business_type"
  | "income_range"
  | "filing_status"
  | "profile_data"
  | "preferences"
>;

type OnboardingProgress = Pick<
  Database["public"]["Tables"]["onboarding_progress"]["Row"],
  "metadata" | "draft_data" | "current_step"
>;

type JsonObject = { [key: string]: Json | undefined };

function asJsonObject(value: Json | null | undefined): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as JsonObject;
}

function stringValue(value: Json | undefined): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function numberValue(value: Json | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function booleanValue(value: Json | undefined): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function stringArrayValue(value: Json | undefined): string[] | null {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : null;
}

function quarterlyPreferenceValue(value: Json | undefined): QuarterlyPaymentPreference | null {
  if (
    value === "safe_harbor" ||
    value === "current_year" ||
    value === "manual" ||
    value === "none"
  ) {
    return value;
  }

  return null;
}

function mergeOnboardingInput(
  user: User,
  profile: LegacyProfile,
  progress: OnboardingProgress | null
): OnboardingProfileInput {
  const metadata = asJsonObject(progress?.metadata);
  const progressDraft = asJsonObject(progress?.draft_data);
  const profileData = asJsonObject(profile.profile_data);
  const preferences = asJsonObject(profile.preferences);
  const onboardingPreferences = asJsonObject(preferences.onboarding);
  const onboardingSource = {
    ...progressDraft,
    ...onboardingPreferences,
    ...profileData,
  } as JsonObject;
  const summary = asJsonObject(onboardingSource.summary);
  const filing = asJsonObject(onboardingSource.filing);

  return {
    userId: user.id,
    email: profile.email || user.email || null,
    fullName: profile.full_name,
    state:
      stringValue(summary.primaryState) ??
      stringValue(metadata.state) ??
      profile.state,
    city: stringValue(metadata.city),
    filingStatus: (
      stringValue(filing.filingStatus) ??
      stringValue(summary.filingStatus) ??
      stringValue(metadata.filingStatus) ??
      profile.filing_status
    ) as OnboardingProfileInput["filingStatus"],
    businessType: (
      stringValue(summary.businessType) ??
      stringValue(metadata.businessType) ??
      profile.business_type
    ) as OnboardingProfileInput["businessType"],
    estimatedIncome:
      stringValue(summary.incomeRange) ??
      stringValue(metadata.estimatedIncome) ??
      profile.income_range,
    annualRetirementContribution: numberValue(metadata.annualRetirementContribution),
    retirementPlanType: stringValue(metadata.retirementPlanType),
    healthcareDeductionEstimate: numberValue(metadata.healthcareDeductionEstimate),
    quarterlyPaymentPreference: quarterlyPreferenceValue(metadata.quarterlyPaymentPreference),
    taxOptimizationGoals:
      stringArrayValue(metadata.taxOptimizationGoals) ??
      stringArrayValue(onboardingPreferences.taxOptimizationGoals),
    aiPersonalizationEnabled:
      booleanValue(metadata.aiPersonalizationEnabled) ??
      booleanValue(onboardingPreferences.aiPersonalizationEnabled),
  };
}

export async function loadCentralTaxProfileState(
  supabase: SupabaseServerClient,
  user: User,
  profile: LegacyProfile
): Promise<CentralTaxProfileState> {
  const { data: progress } = await supabase
    .from("onboarding_progress")
    .select("metadata, draft_data, current_step")
    .eq("user_id", user.id)
    .maybeSingle();

  return buildCentralTaxProfileState(
    mergeOnboardingInput(user, profile, progress as OnboardingProgress | null),
    progress ? "onboarding" : "profile"
  );
}
