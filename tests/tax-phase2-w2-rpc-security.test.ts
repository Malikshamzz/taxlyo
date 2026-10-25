import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20260923100704_harden_w2_rpc_execution.sql',
  ),
  'utf8',
);
const box8Migration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261014010842_phase2_w2_box8_allocated_tips_review_gate.sql',
  ),
  'utf8',
);
const rrtaMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261023200000_phase2_w2_rrta_form8959.sql',
  ),
  'utf8',
);
const tipReportingMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261024140000_phase2_w2_2026_tip_reporting.sql',
  ),
  'utf8',
);

describe('Phase 2 W-2 RPC security hardening', () => {
  it('leaves the definer writer callable only by authenticated users', () => {
    expect(migration).toContain('ALTER FUNCTION public.save_tax_w2_record(');
    expect(migration).toContain('SET search_path = public, auth, pg_temp;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.save_tax_w2_record(');
    expect(migration).toContain(') FROM PUBLIC;');
    expect(migration).toContain(') FROM anon;');
    expect(migration).toContain(') TO authenticated;');
    expect(migration).toContain("Anonymous execution is explicitly revoked");
  });

  it('keeps missing box 8 values nullable and gates the new definer writer to authenticated owners', () => {
    expect(box8Migration).toContain('box8_allocated_tips_cents bigint');
    expect(box8Migration).toContain('box8_allocated_tips_cents IS NULL');
    expect(box8Migration).not.toMatch(/box8_allocated_tips_cents\s+bigint\s+NOT NULL/i);
    const schemaChange = box8Migration.split('CREATE OR REPLACE FUNCTION')[0] ?? '';
    expect(schemaChange).not.toMatch(/UPDATE public\.tax_w2_records/i);
    expect(schemaChange).not.toMatch(/box8_allocated_tips_cents\s+DEFAULT\s+0/i);
    expect(box8Migration).toContain('CREATE OR REPLACE FUNCTION public.save_tax_w2_record_with_box8(');
    expect(box8Migration).toContain('SECURITY DEFINER');
    expect(box8Migration).toContain('SET search_path = public, auth, pg_temp');
    expect(box8Migration).toContain('public.can_access_tax_profile(p_tax_profile_id)');
    expect(box8Migration).toContain('REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_box8(');
    expect(box8Migration).toContain(') FROM PUBLIC;');
    expect(box8Migration).toContain(') FROM anon;');
    expect(box8Migration).toContain(') TO authenticated;');
  });

  it('keeps RRTA source facts nullable and adds an owner-scoped authenticated writer', () => {
    expect(rrtaMigration).toContain('ADD COLUMN box14_rrta_compensation_cents bigint');
    expect(rrtaMigration).toContain('ADD COLUMN box14_additional_medicare_tax_withheld_cents bigint');
    expect(rrtaMigration).not.toMatch(/box14_rrta_compensation_cents\s+bigint\s+NOT NULL/i);
    const schemaChange = rrtaMigration.split('CREATE OR REPLACE FUNCTION')[0] ?? '';
    expect(schemaChange).not.toMatch(/UPDATE public\.tax_w2_records/i);
    expect(schemaChange).not.toMatch(/box14_rrta_compensation_cents\s+DEFAULT\s+0/i);
    expect(rrtaMigration).toContain('CREATE OR REPLACE FUNCTION public.save_tax_w2_record_with_box8_and_rrta(');
    expect(rrtaMigration).toContain('SECURITY DEFINER');
    expect(rrtaMigration).toContain('public.can_access_tax_profile(p_tax_profile_id)');
    expect(rrtaMigration).toContain('REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_box8_and_rrta(');
    expect(rrtaMigration).toContain(') FROM PUBLIC, anon;');
    expect(rrtaMigration).toContain(') FROM service_role;');
    expect(rrtaMigration).toContain(') TO authenticated;');
    expect(rrtaMigration).toContain("'box14_rrta_compensation_cents'");
    expect(rrtaMigration).toContain("'box14_additional_medicare_tax_withheld_cents'");
  });

  it('persists 2026 code TP and occupation codes without backfills and keeps the writer owner/year scoped', () => {
    expect(tipReportingMigration).toContain('ADD COLUMN box12_code_tp_tips_cents bigint');
    expect(tipReportingMigration).toContain('ADD COLUMN box14b_tipped_occupation_codes jsonb');
    expect(tipReportingMigration).not.toMatch(/box12_code_tp_tips_cents\s+bigint\s+NOT NULL/i);
    expect(tipReportingMigration).not.toMatch(/box12_code_tp_tips_cents\s+DEFAULT\s+0/i);
    expect(tipReportingMigration).toContain('jsonb_array_length(p_codes) > 2');
    expect(tipReportingMigration).toContain("(entry.value #>> '{}') !~ '^[0-9]{3}$'");
    expect(tipReportingMigration).toContain('CREATE OR REPLACE FUNCTION public.save_tax_w2_record_with_2026_tip_reporting(');
    expect(tipReportingMigration).toContain('public.can_access_tax_profile(p_tax_profile_id)');
    expect(tipReportingMigration).toContain('IF v_tax_year <> 2026');
    expect(tipReportingMigration).toContain('REVOKE ALL ON FUNCTION public.save_tax_w2_record_with_2026_tip_reporting(');
    expect(tipReportingMigration).toContain(') FROM service_role;');
    expect(tipReportingMigration).toContain(') TO authenticated;');
    expect(tipReportingMigration).toContain("'box12_code_tp_tips_cents'");
    expect(tipReportingMigration).toContain("'box14b_tipped_occupation_codes'");
    expect(tipReportingMigration).toContain('NEW.tax_year <> 2026');
  });
});
