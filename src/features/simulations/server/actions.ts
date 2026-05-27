"use server";

import { createClient } from "@/services/supabase/server";
import { ensureUserProfile } from "@/features/auth/server/profile-bootstrap";
import { AuthenticationError, DatabaseError } from "@/lib/errors";
import type { Database, Json } from "@/types/database";
import type { ScenarioMatrixResult } from "../types";

type TaxProfileRow = Database["public"]["Tables"]["tax_profiles"]["Row"];
type TaxProfileInsert = Database["public"]["Tables"]["tax_profiles"]["Insert"];
type SimulationScenarioInsert = Database["public"]["Tables"]["simulation_scenarios"]["Insert"];
type JsonObject = { [key: string]: Json | undefined };

function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

function toScenarioType(value: string): SimulationScenarioInsert["scenario_type"] {
  switch (value) {
    case "baseline":
      return "baseline";
    case "income_growth":
      return "forecast";
    case "relocation":
      return "relocation";
    case "deduction_optimization":
      return "deduction_optimization";
    case "retirement":
      return "retirement";
    case "quarterly":
      return "quarterly";
    case "business_structure":
    case "contractor_vs_employee":
      return "business_structure";
    default:
      return "custom";
  }
}

async function ensureEnterpriseTaxProfile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  matrix: ScenarioMatrixResult,
  userId: string
): Promise<TaxProfileRow> {
  const baseProfile = matrix.baseline.profile;
  const { data: existing, error: existingError } = await supabase
    .from("tax_profiles")
    .select("*")
    .eq("user_id", userId)
    .eq("tax_year", baseProfile.taxYear)
    .eq("status", "active")
    .maybeSingle();

  if (existingError) {
    throw new DatabaseError("Failed to load enterprise tax profile: " + existingError.message);
  }

  if (existing) {
    return existing as TaxProfileRow;
  }

  const insert: TaxProfileInsert = {
    user_id: userId,
    tax_year: baseProfile.taxYear,
    filing_status: baseProfile.filingStatus,
    primary_state_code: baseProfile.state,
    residency_type: "resident",
    status: "active",
    household_metadata: {
      source: "simulation_snapshot",
      profileName: baseProfile.name ?? null,
    } satisfies JsonObject,
    preferences: {
      goals: baseProfile.goals.map((goal) => goal.type),
    } satisfies JsonObject,
  };

  const { data: created, error: createError } = await supabase
    .from("tax_profiles")
    .insert(insert)
    .select("*")
    .single();

  if (createError || !created) {
    throw new DatabaseError("Failed to create enterprise tax profile: " + (createError?.message ?? "No data returned"));
  }

  return created as TaxProfileRow;
}

export async function saveScenarioMatrixAction(matrix: ScenarioMatrixResult) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new AuthenticationError("Authentication required");
  }

  await ensureUserProfile(supabase, user);

  const taxProfile = await ensureEnterpriseTaxProfile(supabase, matrix, user.id);
  const bestOutcome = matrix.bestTaxOutcome;
  const insert: SimulationScenarioInsert = {
    tax_profile_id: taxProfile.id,
    created_by: user.id,
    name: bestOutcome.name,
    scenario_type: toScenarioType(bestOutcome.scenarioType),
    status: "completed",
    input_snapshot: toJson({
      baselineProfile: matrix.baseline.profile,
      scenarios: matrix.snapshots.map((snapshot) => ({
        id: snapshot.id,
        name: snapshot.name,
        scenarioType: snapshot.scenarioType,
        profile: snapshot.profile,
        assumptions: snapshot.assumptions,
      })),
    }),
    result_snapshot: toJson(matrix),
    is_shareable: false,
  };

  const { data, error } = await supabase
    .from("simulation_scenarios")
    .insert(insert)
    .select("id, updated_at")
    .single();

  if (error || !data) {
    throw new DatabaseError("Failed to save scenario snapshot: " + (error?.message ?? "No data returned"));
  }

  return {
    success: true,
    scenarioId: data.id,
    updatedAt: data.updated_at,
  };
}
