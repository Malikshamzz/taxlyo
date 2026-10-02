import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  mapPersistedItemizedReturnFacts,
  mapPersistedItemizedStandardDeductionProfileFacts,
  type PersistedItemizedReturnFacts,
  type PersistedItemizedStandardDeductionProfileFacts,
} from '@/engines/tax/accuracy/federal-itemized-profile-facts';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20260923094218_phase5_itemized_return_documentation_facts.sql',
  ),
  'utf8',
);
const databaseTypes = readFileSync(path.join(repoRoot, 'src', 'types', 'database.ts'), 'utf8');

function facts(
  noncashForm8283Status: PersistedItemizedReturnFacts['noncash_form_8283_verification_status'],
  standardDeductionStatus: PersistedItemizedReturnFacts['standard_deduction_eligibility_status'],
): PersistedItemizedReturnFacts {
  return {
    noncash_form_8283_verification_status: noncashForm8283Status,
    standard_deduction_eligibility_status: standardDeductionStatus,
  };
}

function profileFacts(
  canBeClaimedAsDependent: boolean | null,
  filingStatus: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household' | 'qualifying_surviving_spouse',
  spouseItemizesDeductions: boolean | null,
): PersistedItemizedStandardDeductionProfileFacts {
  return {
    personal: { can_be_claimed_as_dependent: canBeClaimedAsDependent },
    filing: {
      filing_status: filingStatus,
      spouse_itemizes_deductions: spouseItemizesDeductions,
    },
  };
}

describe('Phase 5 return-level itemized-documentation contract', () => {
  it('adds a separate return-level record for aggregate Form 8283 evidence without silently defaulting either review fact', () => {
    expect(migration).toContain('CREATE TABLE public.tax_itemized_return_facts (');
    expect(migration).toContain('CONSTRAINT tax_itemized_return_facts_unique_profile_year UNIQUE (tax_profile_id, tax_year)');
    expect(migration).toContain("'not_required',");
    expect(migration).toContain("'required_not_verified',");
    expect(migration).toContain("'verified'");
    expect(migration).toContain("standard_deduction_eligibility_status IN ('needs_review', 'verified')");
    expect(migration).toContain('CONSTRAINT tax_itemized_return_facts_verified_form_8283_reference CHECK');
    expect(migration).toContain("NULLIF(btrim(noncash_form_8283_verification_reference), '') IS NOT NULL");
    expect(migration).toContain('CONSTRAINT tax_itemized_return_facts_verified_standard_deduction_reference CHECK');
    expect(migration).not.toMatch(/noncash_form_8283_verification_status\s+text\s+NOT NULL DEFAULT/i);
    expect(migration).not.toMatch(/standard_deduction_eligibility_status\s+text\s+NOT NULL DEFAULT/i);
  });

  it('keeps the companion table read-only for clients under owner-scoped RLS until a reviewed save RPC exists', () => {
    expect(migration).toContain('ALTER TABLE public.tax_itemized_return_facts ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_itemized_return_facts FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_itemized_return_facts FROM anon;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_itemized_return_facts FROM authenticated;');
    expect(migration).toContain('GRANT SELECT ON TABLE public.tax_itemized_return_facts TO authenticated;');
    expect(migration).toContain('CREATE POLICY tax_itemized_return_facts_select ON public.tax_itemized_return_facts');
    expect(migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(migration).not.toMatch(/GRANT\s+(?:INSERT|UPDATE|DELETE|ALL)\s+ON\s+TABLE/i);
    expect(migration).not.toMatch(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i);
  });

  it('represents all Phase 5 persisted tables and the new return-level fact in the typed database contract', () => {
    for (const table of [
      'tax_medical_expenses',
      'tax_salt_facts',
      'tax_mortgage_interest',
      'tax_charitable_contributions',
      'tax_casualty_losses',
      'tax_investment_interest',
      'tax_other_itemized_deductions',
      'tax_itemized_return_facts',
    ]) {
      expect(databaseTypes).toContain(`${table}: {`);
    }
    expect(databaseTypes).toContain("noncash_form_8283_verification_status: 'not_required' | 'required_not_verified' | 'verified'");
    expect(databaseTypes).toContain("standard_deduction_eligibility_status: 'needs_review' | 'verified'");
  });

  it('maps only literal verified persistence states to favorable Phase 5 engine facts', () => {
    expect(mapPersistedItemizedReturnFacts(facts('verified', 'verified'))).toStrictEqual({
      hasRequiredNoncashForm8283: true,
      standardDeductionEligibilityVerified: true,
    });
    expect(mapPersistedItemizedReturnFacts(facts('not_required', 'needs_review'))).toStrictEqual({
      hasRequiredNoncashForm8283: false,
      standardDeductionEligibilityVerified: false,
    });
    expect(mapPersistedItemizedReturnFacts(facts('required_not_verified', 'needs_review'))).toStrictEqual({
      hasRequiredNoncashForm8283: false,
      standardDeductionEligibilityVerified: false,
    });
    expect(mapPersistedItemizedReturnFacts(undefined)).toStrictEqual({});
  });

  it('maps canonical dependency and MFS spouse-itemization facts without guessing joint-return eligibility', () => {
    expect(mapPersistedItemizedStandardDeductionProfileFacts(
      profileFacts(false, 'single', null),
    )).toStrictEqual({ canBeClaimedAsDependent: false });
    expect(mapPersistedItemizedStandardDeductionProfileFacts(
      profileFacts(false, 'married_separately', false),
    )).toStrictEqual({
      canBeClaimedAsDependent: false,
      spouseItemizes: false,
    });
    expect(mapPersistedItemizedStandardDeductionProfileFacts(
      profileFacts(false, 'married_jointly', null),
    )).toStrictEqual({});
    expect(mapPersistedItemizedStandardDeductionProfileFacts(
      profileFacts(true, 'married_jointly', null),
    )).toStrictEqual({ canBeClaimedAsDependent: true });
    expect(mapPersistedItemizedStandardDeductionProfileFacts(
      profileFacts(null, 'married_separately', null),
    )).toStrictEqual({});
  });

  it('does not turn malformed persistence values into favorable selector facts or invent dependent earned income', () => {
    const malformed = {
      personal: { can_be_claimed_as_dependent: 'false' },
      filing: {
        filing_status: 'married_separately',
        spouse_itemizes_deductions: 'no',
      },
    } as unknown as PersistedItemizedStandardDeductionProfileFacts;

    expect(mapPersistedItemizedStandardDeductionProfileFacts(malformed)).toStrictEqual({});
  });
});
