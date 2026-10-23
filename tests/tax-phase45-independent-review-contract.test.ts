import { describe, expect, it } from 'vitest';
import {
  getPhase45ReviewField,
  getPhase45ReviewFields,
  PHASE45_INDEPENDENT_REVIEW_TABLES,
  phase45ReportedValueDigest,
  phase45SourceKind,
} from '@/engines/tax/accuracy/phase45-independent-review-contract';

const profileId = '00000000-0000-4000-8000-000000000101';
const recordId = '00000000-0000-4000-8000-000000000201';

describe('Phase 3/4/5 independent source review field contract', () => {
  it('covers every persisted Schedule C, Schedule 1, and Schedule A comparison field with a non-empty typed allowlist', () => {
    expect(PHASE45_INDEPENDENT_REVIEW_TABLES).toHaveLength(16);
    expect(PHASE45_INDEPENDENT_REVIEW_TABLES.reduce((total, table) => total + getPhase45ReviewFields(table).length, 0)).toBe(88);
    expect(PHASE45_INDEPENDENT_REVIEW_TABLES.filter((table) => phase45SourceKind(table) === 'schedule_c')).toHaveLength(1);
    expect(PHASE45_INDEPENDENT_REVIEW_TABLES.filter((table) => phase45SourceKind(table) === 'adjustment')).toHaveLength(7);
    expect(PHASE45_INDEPENDENT_REVIEW_TABLES.filter((table) => phase45SourceKind(table) === 'itemized_deduction')).toHaveLength(8);
    for (const table of PHASE45_INDEPENDENT_REVIEW_TABLES) {
      expect(getPhase45ReviewFields(table).length, table).toBeGreaterThan(0);
    }
    expect(getPhase45ReviewFields('tax_ira_contributions').map((field) => field.field)).toContain('nondeductible_basis_cents');
    expect(getPhase45ReviewField('tax_businesses', 'recipient')).toMatchObject({
      kind: 'choice',
      options: ['primary', 'spouse'],
    });
    expect(phase45SourceKind('tax_businesses')).toBe('schedule_c');
    expect(getPhase45ReviewFields('tax_itemized_return_facts').map((field) => field.field)).toEqual([
      'noncash_form_8283_verification_status',
      'noncash_form_8283_verification_reference',
      'standard_deduction_eligibility_status',
      'standard_deduction_eligibility_reference',
    ]);
    expect(getPhase45ReviewField('tax_hsa_contributions', 'tax_profile_id')).toBeNull();
    expect(getPhase45ReviewField('tax_return_source_artifacts', 'sha256_at_link')).toBeNull();
  });

  it('canonicalizes only typed, bounded values and allows null only for nullable fields', () => {
    const base = {
      taxProfileId: profileId,
      taxYear: 2025,
      sourceRecordTable: 'tax_ira_contributions',
      sourceRecordId: recordId,
    } as const;
    const amount = phase45ReportedValueDigest({
      ...base,
      sourceField: 'contribution_amount_cents',
      value: '12345',
    });
    expect(amount).toMatch(/^[0-9a-f]{64}$/);
    expect(phase45ReportedValueDigest({
      ...base,
      sourceField: 'contribution_amount_cents',
      value: 12_345,
    })).toBe(amount);
    expect(phase45ReportedValueDigest({
      ...base,
      sourceField: 'is_spousal_ira',
      value: 'true',
    })).toBeNull();
    expect(phase45ReportedValueDigest({
      ...base,
      sourceRecordTable: 'tax_businesses',
      sourceField: 'recipient',
      value: 'spouse',
    })).toMatch(/^[0-9a-f]{64}$/);
    expect(phase45ReportedValueDigest({
      ...base,
      sourceRecordTable: 'tax_businesses',
      sourceField: 'recipient',
      value: 'joint',
    })).toBeNull();
    expect(phase45ReportedValueDigest({
      ...base,
      sourceField: 'contribution_amount_cents',
      value: null,
    })).toBeNull();
    expect(phase45ReportedValueDigest({
      ...base,
      sourceRecordTable: 'tax_salt_facts',
      sourceRecordId: recordId,
      sourceField: 'modified_adjusted_gross_income_cents',
      value: null,
    })).toMatch(/^[0-9a-f]{64}$/);
    expect(phase45ReportedValueDigest({
      ...base,
      sourceRecordTable: 'tax_hsa_contributions',
      sourceField: 'eligible_months_count',
      value: 13,
    })).toBeNull();
    expect(phase45ReportedValueDigest({
      ...base,
      sourceRecordTable: 'tax_other_adjustments',
      sourceField: 'alimony_agreement_date',
      value: '2025-02-30',
    })).toBeNull();
  });

  it('binds digests to profile, tax year, exact table, row, field, and value', () => {
    const args = {
      taxProfileId: profileId,
      taxYear: 2025,
      sourceRecordTable: 'tax_ira_contributions',
      sourceRecordId: recordId,
      sourceField: 'contribution_amount_cents',
      value: 45_600,
    } as const;
    const digest = phase45ReportedValueDigest(args);
    expect(digest).not.toBeNull();
    expect(phase45ReportedValueDigest({ ...args, sourceRecordId: '00000000-0000-4000-8000-000000000202' })).not.toBe(digest);
    expect(phase45ReportedValueDigest({ ...args, taxYear: 2024 })).not.toBe(digest);
    expect(phase45ReportedValueDigest({ ...args, sourceRecordTable: 'tax_educator_expenses', sourceField: 'qualified_expenses_cents' })).not.toBe(digest);
    expect(phase45ReportedValueDigest({ ...args, value: 45_601 })).not.toBe(digest);
    expect(phase45ReportedValueDigest({ ...args, taxYear: 2023 })).toBeNull();
  });
});
