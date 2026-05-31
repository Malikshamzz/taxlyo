import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "..");
const migrationsDir = path.join(repoRoot, "supabase", "migrations");

function readMigration(fileName: string): string {
  return readFileSync(path.join(migrationsDir, fileName), "utf8");
}

describe("Supabase Security Advisor hardening", () => {
  const hardeningMigration = readMigration("20260531000000_security_advisor_hardening.sql");

  it("moves the simulation owner helper out of the exposed public schema", () => {
    expect(hardeningMigration).toContain("CREATE SCHEMA IF NOT EXISTS private");
    expect(hardeningMigration).toContain("CREATE OR REPLACE FUNCTION private.is_simulation_owner(sim_id uuid)");
    expect(hardeningMigration).toContain("SET search_path = public, auth, pg_temp");
    expect(hardeningMigration).toContain("DROP FUNCTION IF EXISTS public.is_simulation_owner(uuid)");
    expect(hardeningMigration).toContain("private.is_simulation_owner(simulation_id)");
  });

  it("revokes browser-facing access to legacy SECURITY DEFINER RPC functions", () => {
    expect(hardeningMigration).toContain(
      "REVOKE ALL PRIVILEGES ON FUNCTION public.upsert_onboarding_progress(text,jsonb,integer,text) FROM PUBLIC, anon, authenticated",
    );
    expect(hardeningMigration).toContain(
      "REVOKE ALL PRIVILEGES ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated",
    );
  });

  it("pins search_path for mutable helper functions", () => {
    const coreSchema = readMigration("20260519000000_core_financial_schema.sql");
    const enterpriseSchema = readMigration("20260527000000_enterprise_tax_data_model.sql");

    expect(coreSchema).toContain("SET search_path = public, pg_temp");
    expect(enterpriseSchema).toContain("SET search_path = public, pg_temp");
    expect(hardeningMigration).toContain(
      "ALTER FUNCTION public.upsert_onboarding_progress(text,jsonb,integer,text) SET search_path = public, auth, pg_temp",
    );
    expect(hardeningMigration).toContain(
      "ALTER FUNCTION public.rls_auto_enable() SET search_path = pg_catalog",
    );
  });

  it("documents the hosted Auth toggle that cannot be represented in SQL migrations", () => {
    const runbook = readFileSync(
      path.join(repoRoot, "docs", "supabase-security-runbook.md"),
      "utf8",
    );

    expect(runbook).toContain("leaked password protection");
    expect(runbook).toContain("HaveIBeenPwned");
    expect(runbook).toContain("Pro Plan");
  });
});
