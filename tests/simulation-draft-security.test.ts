import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "..");
const migration = readFileSync(
  path.join(
    repoRoot,
    "supabase",
    "migrations",
    "20260913193219_lock_simulation_scenario_writes.sql",
  ),
  "utf8",
);
const serverActionSource = readFileSync(
  path.join(repoRoot, "src", "features", "simulations", "server", "actions.ts"),
  "utf8",
);
const formSource = readFileSync(
  path.join(repoRoot, "src", "features", "simulations", "components", "simulation-form.tsx"),
  "utf8",
);

describe("simulation planning draft database boundary", () => {
  it("keeps the application on the draft RPC and out of canonical profile and browser-result storage", () => {
    expect(serverActionSource).toContain('.rpc("save_planning_scenario_draft"');
    expect(serverActionSource).not.toContain('.from("simulation_scenarios")');
    expect(serverActionSource).not.toContain("saveScenarioMatrixAction");
    expect(formSource).toContain("savePlanningScenarioDraftAction");
    expect(formSource).not.toContain("saveSimulationCache");
    expect(formSource).not.toContain("updateProfile({");
    expect(formSource).not.toContain("liability: output.taxLiability.total");
  });

  it("closes browser direct DML and keeps reads owner-scoped", () => {
    expect(migration).toContain("REVOKE ALL ON TABLE public.simulation_scenarios FROM PUBLIC;");
    expect(migration).toContain("REVOKE ALL ON TABLE public.simulation_scenarios FROM anon;");
    expect(migration).toContain("REVOKE ALL ON TABLE public.simulation_scenarios FROM authenticated;");
    expect(migration).toContain("GRANT SELECT ON TABLE public.simulation_scenarios TO authenticated;");
    expect(migration).toContain('FROM pg_policies');
    expect(migration).toContain("tablename = 'simulation_scenarios'");
    expect(migration).toContain("DROP POLICY %I ON public.simulation_scenarios");
    expect(migration).toContain("CREATE POLICY simulation_scenarios_select");
    expect(migration).toContain("FOR SELECT");
    expect(migration).toContain("(SELECT app_private.can_access_tax_profile(tax_profile_id))");
    expect(migration).not.toMatch(/simulation_scenarios[\s\S]{0,300}FOR ALL TO authenticated/i);
  });

  it("uses a restricted definer function that independently authenticates and authorizes the caller", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.save_planning_scenario_draft(");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = ''");
    expect(migration).toContain("v_actor_user_id := auth.uid();");
    expect(migration).toContain("NOT app_private.can_access_tax_profile(p_tax_profile_id)");
    expect(migration).toContain("AND status = 'active';");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.save_planning_scenario_draft(uuid, jsonb) FROM PUBLIC;");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.save_planning_scenario_draft(uuid, jsonb) FROM anon;");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.save_planning_scenario_draft(uuid, jsonb) TO authenticated;");
  });

  it("accepts a strict, bounded input shape and pins every integrity-sensitive output field", () => {
    expect(migration).toContain("jsonb_object_keys(p_input)");
    expect(migration).toContain("Planning draft field types are invalid.");
    expect(migration).toContain("Planning draft tax year is unsupported.");
    expect(migration).toContain("Planning draft amount is outside the supported range.");
    expect(migration).toContain("'Unverified planning scenario'");
    expect(migration).toContain("'custom'");
    expect(migration).toContain("'draft'");
    expect(migration).toContain("'browser_entered_planning_draft'");
    expect(migration).toContain("'planning_only'");
    expect(migration).toContain("'filingReady', false");
    expect(migration).toContain("    NULL,\n    false\n  )\n  RETURNING simulation_scenarios.id, simulation_scenarios.updated_at;");
    expect(migration).toContain("created_by,");
    expect(migration).toContain("v_actor_user_id,");
  });
});
