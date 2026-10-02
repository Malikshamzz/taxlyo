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
});
