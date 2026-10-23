import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');
const hospitalStayMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008105349_phase1_qualifying_child_birth_hospitalization.sql',
  ),
  'utf8',
);
const tiebreakerMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008113000_phase1_qualifying_child_tiebreaker_facts.sql',
  ),
  'utf8',
);
const section152eMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008121339_phase1_qualifying_child_section152e_profile_facts.sql',
  ),
  'utf8',
);
const temporaryAbsenceMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008124400_phase1_qualifying_child_temporary_absence.sql',
  ),
  'utf8',
);
const kidnappingMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261008130600_phase1_qualifying_child_kidnapping_profile_facts.sql',
  ),
  'utf8',
);
const sqlFunctionLintHardeningMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261024050000_phase_sql_function_lint_hardening.sql',
  ),
  'utf8',
);
const deterministicJsonSizeMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261024060000_phase1_json_payload_size_limits.sql',
  ),
  'utf8',
);
const kidnappingStatusAdjudicationMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261024090000_phase1_kidnapping_status_adjudication.sql',
  ),
  'utf8',
);
const kidnappingEvidenceAttestationMigration = readFileSync(
  path.join(
    repoRoot,
    'supabase',
    'migrations',
    '20261024100000_phase1_kidnapping_evidence_attestation.sql',
  ),
  'utf8',
);

describe('Phase 1 birth-hospitalization database contract', () => {
  it('keeps new facts nullable and constrains the exception and night count', () => {
    expect(hospitalStayMigration).toContain('ALTER TABLE public.household_members');
    expect(hospitalStayMigration).toContain('qualifying_child_residency_exception IS NULL OR qualifying_child_residency_exception IN (');
    expect(hospitalStayMigration).toContain("'required_birth_hospital_stay'");
    expect(hospitalStayMigration).toContain('ADD COLUMN IF NOT EXISTS qualifying_child_required_hospital_stay boolean');
    expect(hospitalStayMigration).toContain('ADD COLUMN IF NOT EXISTS qualifying_child_hospital_first_night date');
    expect(hospitalStayMigration).toContain('ADD COLUMN IF NOT EXISTS qualifying_child_first_night_home_after_hospital date');
    expect(hospitalStayMigration).toContain('qualifying_child_hospital_nights_with_taxpayer BETWEEN 0 AND 366');
    expect(hospitalStayMigration).toContain('ADD COLUMN IF NOT EXISTS qualifying_child_would_have_resided_but_for_hospitalization boolean');
    expect(hospitalStayMigration).not.toMatch(/DEFAULT\s+(?:false|true|0|'none')/i);
  });

  it('persists optional tiebreaker facts with a bounded array and no fabricated defaults', () => {
    expect(tiebreakerMigration).toContain('qualifying_child_tiebreaker_nights_with_taxpayer BETWEEN 0 AND 366');
    expect(tiebreakerMigration).toContain('qualifying_child_other_claimants_inventory_complete boolean');
    expect(tiebreakerMigration).toContain('qualifying_child_other_claimants jsonb');
    expect(tiebreakerMigration).toContain("jsonb_typeof(qualifying_child_other_claimants) = 'array'");
    expect(tiebreakerMigration).toContain('jsonb_array_length(qualifying_child_other_claimants) <= 16');
    expect(tiebreakerMigration).toContain('is_taxpayer_biological_or_adoptive_parent boolean');
    expect(tiebreakerMigration).toContain('is_spouse_biological_or_adoptive_parent boolean');
    expect(tiebreakerMigration).not.toMatch(/DEFAULT\s+(?:false|true|0|'none')/i);
  });

  it('stores only bounded taxpayer-reported §152(e) facts, with no review or identity fields', () => {
    expect(section152eMigration).toContain('ADD COLUMN IF NOT EXISTS qualifying_child_section152e_facts jsonb');
    expect(section152eMigration).toContain('household_members_section152e_profile_facts_shape_check');
    expect(section152eMigration).toContain("jsonb_typeof(qualifying_child_section152e_facts) <> 'object'");
    expect(section152eMigration).toContain("pg_column_size(qualifying_child_section152e_facts) > 16384");
    expect(section152eMigration).toContain("jsonb_array_length(qualifying_child_section152e_facts->'release'->'releaseTaxYears') <= 100");
    expect(section152eMigration).toContain("jsonb_array_length(qualifying_child_section152e_facts->'release'->'revocationTaxYears') <= 100");
    expect(section152eMigration).toContain('reviewer decisions, names, or taxpayer-identification numbers');
    expect(section152eMigration).not.toContain("'review'");
    expect(section152eMigration).not.toContain("'ssn'");
    expect(section152eMigration).not.toMatch(/DEFAULT\s+(?:false|true|0|'none')/i);
  });

  it('stores bounded temporary-absence periods and rejects reviewer fields at the database boundary', () => {
    expect(temporaryAbsenceMigration).toContain('ADD COLUMN IF NOT EXISTS qualifying_child_temporary_absence_periods jsonb');
    expect(temporaryAbsenceMigration).toContain('validate_household_member_temp_absence_periods');
    expect(temporaryAbsenceMigration).toContain("jsonb_typeof(value) <> 'array'");
    expect(temporaryAbsenceMigration).toContain('period_count > 32');
    expect(temporaryAbsenceMigration).toContain("'firstNight', 'lastNight', 'absentPerson', 'reason', 'returnExpected', 'homeMaintained'");
    expect(temporaryAbsenceMigration).toContain('TO authenticated, service_role');
    expect(temporaryAbsenceMigration).not.toContain("'review'");
    expect(temporaryAbsenceMigration).not.toMatch(/DEFAULT\s+(?:false|true|0|'none')/i);
  });

  it('stores bounded kidnapped-child claims and rejects untrusted review fields at the database boundary', () => {
    expect(kidnappingMigration).toContain('ADD COLUMN IF NOT EXISTS qualifying_child_kidnapping_facts jsonb');
    expect(kidnappingMigration).toContain('validate_household_member_kidnapping_facts');
    expect(kidnappingMigration).toContain("jsonb_typeof(value) <> 'object'");
    expect(kidnappingMigration).toContain('pg_column_size(value) > 8192');
    expect(kidnappingMigration).toContain("'nightsWithTaxpayerBeforeKidnapping'");
    expect(kidnappingMigration).toContain("'nightsWithTaxpayerAfterReturn'");
    expect(kidnappingMigration).toContain('TO authenticated, service_role');
    expect(kidnappingMigration).not.toContain("'reviewerApproved'");
    expect(kidnappingMigration).not.toMatch(/DEFAULT\s+(?:false|true|0|'none')/i);
  });

  it('keeps the active SQL validators immutable and bounds JSON by deterministic serialized bytes', () => {
    expect(sqlFunctionLintHardeningMigration).toContain('make_date(');
    expect(sqlFunctionLintHardeningMigration).not.toMatch(/::date\b|to_char\s*\(/i);

    const executableSql = deterministicJsonSizeMigration.replace(/^--.*$/gm, '');
    expect(executableSql).toContain('octet_length(value::text) > 16384');
    expect(executableSql).toContain('octet_length(value::text) > 8192');
    expect(executableSql).toContain(
      'octet_length(qualifying_child_section152e_facts::text) > 16384',
    );
    expect(executableSql).not.toMatch(/\bpg_column_size\s*\(/i);
    expect(executableSql).toContain(
      'DROP CONSTRAINT IF EXISTS household_members_section152e_profile_facts_shape_check',
    );
    expect(executableSql).toContain(
      'ADD CONSTRAINT household_members_section152e_profile_facts_shape_check',
    );
  });

  it('stores HOH/QSS kidnapping findings in a separate append-only reviewer ledger', () => {
    expect(kidnappingStatusAdjudicationMigration).toContain('CREATE TABLE public.tax_phase1_kidnapping_status_reviews');
    expect(kidnappingStatusAdjudicationMigration).toContain("status_kind IN ('head_of_household', 'qualifying_surviving_spouse')");
    expect(kidnappingStatusAdjudicationMigration).toContain('finding text NOT NULL CHECK (finding IN (');
    expect(kidnappingStatusAdjudicationMigration).toContain("'would_have_qualified'");
    expect(kidnappingStatusAdjudicationMigration).toContain("'would_not_have_qualified'");
    expect(kidnappingStatusAdjudicationMigration).toContain("'unable_to_determine'");
    expect(kidnappingStatusAdjudicationMigration).toContain('facts_sha256 text NOT NULL');
    expect(kidnappingStatusAdjudicationMigration).toContain('member_exception IS DISTINCT FROM \'kidnapping\'');
    expect(kidnappingStatusAdjudicationMigration).toContain("reviewer_metadata->>'role', '') <> 'tax-reviewer'");
    expect(kidnappingStatusAdjudicationMigration).toContain('a.sha256_at_link = NEW.source_document_sha256');
    expect(kidnappingStatusAdjudicationMigration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase1_kidnapping_status_reviews TO service_role;');
    expect(kidnappingStatusAdjudicationMigration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(kidnappingStatusAdjudicationMigration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(kidnappingStatusAdjudicationMigration).toContain('REVOKE ALL ON TABLE public.tax_phase1_kidnapping_status_reviews FROM authenticated;');
  });

  it('keeps old kidnapping findings unconfirmed and requires an explicit evidence attestation on new rows', () => {
    expect(kidnappingEvidenceAttestationMigration).toContain(
      'ADD COLUMN kidnapping_facts_evidence_reviewed boolean NOT NULL DEFAULT false',
    );
    expect(kidnappingEvidenceAttestationMigration).toContain(
      'ALTER COLUMN kidnapping_facts_evidence_reviewed DROP DEFAULT',
    );
    expect(kidnappingEvidenceAttestationMigration).toContain(
      'False blocks the status finding from the family-status resolver.',
    );
  });
});
