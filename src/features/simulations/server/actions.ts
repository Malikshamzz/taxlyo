"use server";

import { createClient } from "@/services/supabase/server";
import { ensureUserProfile } from "@/features/auth/server/profile-bootstrap";
import { AuthenticationError, DatabaseError, ValidationError } from "@/lib/errors";
import type { Database } from "@/types/database";
import {
  buildPlanningScenarioDraftPayload,
  parsePlanningScenarioDraft,
  type PlanningScenarioDraftInput,
} from "./planning-scenario-draft";

export type { PlanningScenarioDraftInput } from "./planning-scenario-draft";

type TaxProfileRow = Database["public"]["Tables"]["tax_profiles"]["Row"];

/**
 * Browser-entered simulation values are deliberately not allowed to create an
 * authoritative tax profile.  Only an existing owner-scoped profile can own a
 * planning draft, and the draft remains separate from its source-reconciled
 * income, deduction, payment, and return facts.
 */
async function requireExistingEnterpriseTaxProfile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  taxYear: number,
): Promise<TaxProfileRow> {
  const { data: existing, error: existingError } = await supabase
    .from("tax_profiles")
    .select("*")
    .eq("user_id", userId)
    .eq("tax_year", taxYear)
    .eq("status", "active")
    .maybeSingle();

  if (existingError) {
    throw new DatabaseError("Failed to load enterprise tax profile: " + existingError.message);
  }

  if (existing) {
    return existing as TaxProfileRow;
  }

  throw new ValidationError(
    "Create or select an owner-scoped tax profile before saving a planning draft. Browser-entered simulation values cannot create an authoritative tax profile.",
  );
}

/**
 * Saves user-entered *planning inputs* as an unverified draft.  It never
 * accepts or persists a browser-calculated tax outcome: that would allow a
 * client-side legacy estimate to masquerade as a completed calculation run.
 */
export async function savePlanningScenarioDraftAction(input: PlanningScenarioDraftInput) {
  // Validate before any database work. A malformed browser payload must not
  // create bootstrap/profile state as a side effect of attempting a save.
  const parsedInput = parsePlanningScenarioDraft(input);
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new AuthenticationError("Authentication required");
  }

  await ensureUserProfile(supabase, user);

  const taxProfile = await requireExistingEnterpriseTaxProfile(supabase, user.id, parsedInput.taxYear);
  const { data, error } = await supabase
    .rpc("save_planning_scenario_draft", {
      p_tax_profile_id: taxProfile.id,
      p_input: buildPlanningScenarioDraftPayload(parsedInput),
    })
    .single();

  if (error || !data) {
    throw new DatabaseError("Failed to save unverified planning draft: " + (error?.message ?? "No data returned"));
  }

  return {
    success: true,
    scenarioId: data.id,
    updatedAt: data.updated_at,
    status: "draft" as const,
  };
}
