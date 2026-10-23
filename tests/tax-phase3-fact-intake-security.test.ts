import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261008034008_phase3_reported_fact_intake.sql'),
  'utf8',
);
const receiptWorkpaperMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261022202840_phase3_schedule_c_cogs_part_iii_persistence.sql'),
  'utf8',
);
const receiptAtomicGuardMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261022204520_phase3_schedule_c_receipt_atomic_intake_guard.sql'),
  'utf8',
);
const businessRecipientMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261024000000_phase3_business_recipient.sql'),
  'utf8',
);
const route = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'phase3-facts', 'route.ts'),
  'utf8',
);

describe('Phase 3 taxpayer-reported fact intake security', () => {
  it('keeps browser roles read-only and grants the RPC only to the server role', () => {
    expect(migration).toContain('SECURITY INVOKER');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.insert_reported_phase3_fact(text, uuid, smallint, uuid, jsonb)');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.insert_reported_phase3_fact(text, uuid, smallint, uuid, jsonb)');
    expect(migration).toMatch(/TO service_role;/);
    expect(migration).toContain('REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_businesses FROM service_role;');
    expect(migration).toContain('REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_business_assets FROM service_role;');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_businesses TO service_role;');
    expect(migration).toContain('CREATE POLICY tax_phase3_fact_intake_events_select');
    expect(migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(migration).not.toMatch(/SECURITY\s+DEFINER/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+(authenticated|service_role)/i);
  });

  it('checks owner and year inside the transaction and persists only reported_needs_review intake state', () => {
    expect(migration).toContain('WHERE id = p_tax_profile_id');
    expect(migration).toContain('AND user_id = p_submitted_by');
    expect(migration).toContain('profile_tax_year IS DISTINCT FROM p_tax_year');
    expect(migration).toContain('business.tax_profile_id = p_tax_profile_id');
    expect(migration).toContain('business.tax_year = p_tax_year');
    expect(migration).toContain("'tax_profile_id', 'tax_year', 'business_name'");
    expect(migration).toContain("'tax_profile_id', 'business_id', 'form_type'");
    expect(migration).toContain("'tax_profile_id', 'business_id', 'asset_description'");
    expect(migration).toContain("jsonb_build_object('documentation_verified', false)");
    expect(migration).toContain("DEFAULT 'reported_needs_review'");
    expect(migration).toContain('INSERT INTO public.tax_phase3_fact_intake_events');
    expect(migration).toContain('assert_tax_business_profile_year_consistency');
  });

  it('accepts owner-authenticated input while hardcoding the review-only response', () => {
    expect(route).toContain('requireAuth: true');
    expect(route).toContain(".eq('user_id', ownerId)");
    expect(route).toContain("'insert_reported_phase3_fact'");
    expect(route).toContain("status: 'reported_needs_review'");
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('verifiedFactCount: 0');
  });

  it('serializes receipt corrections and blocks the generic RPC from bypassing the current-row guard', () => {
    expect(route).toContain("admin.rpc('insert_reported_phase3_receipt_fact'");
    expect(receiptWorkpaperMigration).toContain('pg_advisory_xact_lock(hashtextextended(p_tax_profile_id::text, 0))');
    expect(receiptWorkpaperMigration).toContain('current_receipt_count');
    expect(receiptWorkpaperMigration).toContain('cogs_workpaper_reported');
    expect(receiptAtomicGuardMigration).toContain("IF current_user = 'service_role' THEN");
    expect(receiptAtomicGuardMigration).toContain('tr_tax_business_receipts_atomic_intake');
    expect(receiptAtomicGuardMigration).toContain('USING ERRCODE = \'insufficient_privilege\'');
  });

  it('requires an explicit taxpayer or spouse recipient for new business rows and leaves legacy rows unresolved', () => {
    expect(businessRecipientMigration).toContain('ADD COLUMN recipient text');
    expect(businessRecipientMigration).toContain('CHECK (recipient IS NULL OR recipient IN (\'primary\', \'spouse\'))');
    expect(businessRecipientMigration).toContain("jsonb_typeof(p_fact -> 'recipient') IS DISTINCT FROM 'string'");
    expect(businessRecipientMigration).toContain("p_fact ->> 'recipient' NOT IN ('primary', 'spouse')");
    expect(route).toContain("recipient: z.enum(['primary', 'spouse'])");
    expect(route).toContain(".select('id,business_name,recipient')");
  });
});
