import { describe, expect, it } from 'vitest';
import {
  createPhase3FactValueDigest,
  isPhase3ReviewableField,
  PHASE3_REVIEWABLE_FIELDS,
} from '@/services/tax-engine/phase3-source-review-contract';
import { readFileSync } from 'node:fs';
import path from 'node:path';

describe('Phase 3 field source-review contract', () => {
  it('hashes the normalized current fact together with its row and field identity', () => {
    const amount = {
      table: 'tax_business_expenses' as const,
      recordId: 'expense-1',
      field: 'gross_amount_cents',
    };
    const numericDigest = createPhase3FactValueDigest({ ...amount, value: 12_345 });

    expect(numericDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(createPhase3FactValueDigest({ ...amount, value: '12345' })).toBe(numericDigest);
    expect(createPhase3FactValueDigest({ ...amount, value: 12_346 })).not.toBe(numericDigest);
    expect(createPhase3FactValueDigest({ ...amount, recordId: 'expense-2', value: 12_345 })).not.toBe(numericDigest);
    expect(createPhase3FactValueDigest({ ...amount, field: 'deductible_amount_cents', value: 12_345 })).not.toBe(numericDigest);
  });

  it('limits reviewable fields to explicit persisted Phase 3 tax facts and rejects malformed values', () => {
    expect(PHASE3_REVIEWABLE_FIELDS.tax_business_expenses).toContain('business_use_percentage');
    expect(PHASE3_REVIEWABLE_FIELDS.tax_businesses).toContain('recipient');
    expect(PHASE3_REVIEWABLE_FIELDS.tax_business_expenses).not.toContain('metadata');
    expect(createPhase3FactValueDigest({
      table: 'tax_business_expenses', recordId: 'expense-1', field: 'metadata', value: {},
    })).toBeNull();
    expect(createPhase3FactValueDigest({
      table: 'tax_business_expenses', recordId: 'expense-1', field: 'gross_amount_cents', value: Number.NaN,
    })).toBeNull();
    expect(createPhase3FactValueDigest({
      table: 'tax_business_expenses', recordId: 'expense-1', field: 'gross_amount_cents', value: -1,
    })).toBeNull();
    expect(createPhase3FactValueDigest({
      table: 'tax_business_expenses', recordId: 'expense-1', field: 'description', value: null,
    })).toBeNull();
    expect(isPhase3ReviewableField('tax_business_expenses', 'gross_amount_cents')).toBe(true);
    expect(isPhase3ReviewableField('tax_business_expenses', 'metadata')).toBe(false);
  });

  it('canonicalizes exact persisted decimals without floating-point collisions', () => {
    const expense = {
      table: 'tax_business_expenses' as const,
      recordId: 'expense-1',
      field: 'business_use_percentage',
    };
    const decimalDigest = createPhase3FactValueDigest({ ...expense, value: '12.3400' });

    expect(createPhase3FactValueDigest({ ...expense, value: 12.34 })).toBe(decimalDigest);
    expect(createPhase3FactValueDigest({ ...expense, value: '12.3400000000001' })).not.toBe(decimalDigest);
    expect(createPhase3FactValueDigest({ ...expense, value: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('binds the business recipient source comparison to its exact claimed value', () => {
    const business = {
      table: 'tax_businesses' as const,
      recordId: 'business-1',
      field: 'recipient',
    };

    expect(createPhase3FactValueDigest({ ...business, value: 'primary' })).not.toBe(
      createPhase3FactValueDigest({ ...business, value: 'spouse' }),
    );
  });

  it('keeps the TypeScript and SQL allowlists identical', () => {
    const migration = readFileSync(path.resolve(
      __dirname,
      '../supabase/migrations/20261024000000_phase3_business_recipient.sql',
    ), 'utf8');

    for (const [table, fields] of Object.entries(PHASE3_REVIEWABLE_FIELDS)) {
      const match = new RegExp(
        `\\(source_record_table = '${table}' AND source_field IN \\(([\\s\\S]*?)\\)\\)`,
      ).exec(migration);
      expect(match, `${table} SQL field allowlist`).not.toBeNull();
      const sqlFields = [...(match?.[1] ?? '').matchAll(/'([^']+)'/g)].map((field) => field[1]).sort();
      expect(sqlFields, `${table} allowlist parity`).toEqual([...fields].sort());
    }
  });
});
