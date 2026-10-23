import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  inspectPhase6Form1095AReport,
  phase6Form1095AReportedFactsSchema,
  PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
} from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261005215455_phase6_federal_credit_claim_inventory.sql'),
  'utf8',
);
const reportedFactsSizeMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261024070000_phase6_credit_claim_reported_facts_size_limit.sql'),
  'utf8',
);
const route = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-return', 'route.ts'),
  'utf8',
);

const originalStatementKey = '00000000-0000-4000-8000-000000000001';
const correctedStatementKey = '00000000-0000-4000-8000-000000000002';
const chainKey = '00000000-0000-4000-8000-000000000003';

function statement(options: {
  statementRecordKey?: string;
  formStatus?: 'original' | 'corrected' | 'void';
  supersedesStatementRecordKey?: string | null;
  correctionChainKey?: string;
  dollars?: number | null;
} = {}) {
  const dollars = options.dollars === undefined ? 100 : options.dollars;
  const monthlyAmounts = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    columnAEnrollmentPremiumDollars: dollars,
    columnBSLCSPPremiumDollars: dollars,
    columnCAdvancePremiumTaxCreditDollars: dollars,
  }));
  return {
    statementRecordKey: options.statementRecordKey ?? originalStatementKey,
    correctionChainKey: options.correctionChainKey ?? chainKey,
    formStatus: options.formStatus ?? 'original',
    supersedesStatementRecordKey: options.supersedesStatementRecordKey ?? null,
    monthlyAmounts,
    annualTotals: {
      columnAEnrollmentPremiumDollars: dollars === null ? null : dollars * 12,
      columnBSLCSPPremiumDollars: dollars === null ? null : dollars * 12,
      columnCAdvancePremiumTaxCreditDollars: dollars === null ? null : dollars * 12,
    },
  };
}

function reportedFacts(statements: readonly ReturnType<typeof statement>[]) {
  return {
    form1095AReportedFacts: {
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
      statements,
    },
  };
}

describe('Phase 6 credit claim persistence boundary', () => {
  it('accepts only the bounded 2025 Form 1095-A Part III shape and leaves missing lines unknown', () => {
    const sourceFacts = statement({ dollars: null });
    const parsed = phase6Form1095AReportedFactsSchema.safeParse({
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
      statements: [sourceFacts],
    });

    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.statements[0]?.monthlyAmounts[0]?.columnAEnrollmentPremiumDollars).toBeNull();
    expect(inspectPhase6Form1095AReport(reportedFacts([sourceFacts]), 2025)).toMatchObject({
      present: true,
      valid: true,
    });
    expect(inspectPhase6Form1095AReport(reportedFacts([sourceFacts]), 2026)).toMatchObject({
      present: true,
      valid: false,
      reason: 'Structured Form 1095-A report intake is source-locked only for tax year 2025.',
    });
  });

  it('rejects incomplete, unordered, non-whole-dollar, and inconsistent Form 1095-A reports', () => {
    const valid = statement();
    const missingMonth = { ...valid, monthlyAmounts: valid.monthlyAmounts.slice(1) };
    const unorderedMonths = {
      ...valid,
      monthlyAmounts: [valid.monthlyAmounts[1]!, valid.monthlyAmounts[0]!, ...valid.monthlyAmounts.slice(2)],
    };
    const fractionalDollar = {
      ...valid,
      monthlyAmounts: valid.monthlyAmounts.map((month, index) => index === 0
        ? { ...month, columnAEnrollmentPremiumDollars: 100.5 }
        : month),
    };
    const wrongAnnualTotal = {
      ...valid,
      annualTotals: { ...valid.annualTotals, columnCAdvancePremiumTaxCreditDollars: 1199 },
    };

    for (const candidate of [missingMonth, unorderedMonths, fractionalDollar, wrongAnnualTotal]) {
      expect(phase6Form1095AReportedFactsSchema.safeParse({
        schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
        statements: [candidate],
      }).success).toBe(false);
    }
  });

  it('requires a single non-branching corrected/void chain with its original statement retained', () => {
    const original = statement();
    const corrected = statement({
      statementRecordKey: correctedStatementKey,
      formStatus: 'corrected',
      supersedesStatementRecordKey: originalStatementKey,
      dollars: 150,
    });
    const valid = phase6Form1095AReportedFactsSchema.safeParse({
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
      statements: [original, corrected],
    });
    const missingOriginal = phase6Form1095AReportedFactsSchema.safeParse({
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
      statements: [corrected],
    });
    const disconnectedCorrection = phase6Form1095AReportedFactsSchema.safeParse({
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
      statements: [original, statement({
        statementRecordKey: correctedStatementKey,
        formStatus: 'corrected',
        supersedesStatementRecordKey: '00000000-0000-4000-8000-000000000009',
      })],
    });
    const competingVoid = phase6Form1095AReportedFactsSchema.safeParse({
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
      statements: [original, corrected, statement({
        statementRecordKey: '00000000-0000-4000-8000-000000000004',
        formStatus: 'void',
        supersedesStatementRecordKey: originalStatementKey,
      })],
    });

    expect(valid.success).toBe(true);
    expect(missingOriginal.success).toBe(false);
    expect(disconnectedCorrection.success).toBe(false);
    expect(competingVoid.success).toBe(false);
  });

  it('creates a bounded, year-scoped claim inventory with a fixed unverified state', () => {
    expect(migration).toContain('CREATE TABLE public.tax_federal_credit_claim_inventory');
    expect(migration).toContain('tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026)');
    expect(migration).toContain("fact_status text NOT NULL DEFAULT 'reported_needs_review' CHECK (");
    expect(migration).toContain("fact_status = 'reported_needs_review'");
    expect(migration).toContain("jsonb_typeof(reported_facts) = 'object' AND reported_facts <> '{}'::jsonb");
    expect(migration).toContain('tax_federal_credit_claim_inventory_claim_revision_fk');
    expect(migration).toContain('tax_federal_credit_claim_inventory_one_successor_idx');
  });

  it('bounds direct database inserts by serialized JSONB bytes with a narrow Form 1095-A allowance', () => {
    const executableSql = reportedFactsSizeMigration.replace(/^--.*$/gm, '');

    expect(executableSql).toContain('tax_federal_credit_claim_inventory_reported_facts_size_check');
    expect(executableSql).toContain('octet_length(reported_facts::text)');
    expect(executableSql).toContain("credit_family = 'premium_tax_credit'");
    expect(executableSql).toContain("reported_facts ? 'form1095AReportedFacts'");
    expect(executableSql).toContain("reported_facts - 'form1095AReportedFacts' = '{}'::jsonb");
    expect(executableSql).toContain('THEN 1100000');
    expect(executableSql).toContain('ELSE 40000');
    expect(executableSql).toContain('VALIDATE CONSTRAINT tax_federal_credit_claim_inventory_reported_facts_size_check');
    expect(executableSql).not.toMatch(/\bpg_column_size\s*\(/i);
  });

  it('requires authenticated owner-scoped RLS for every read and write', () => {
    expect(migration).toContain('ALTER TABLE public.tax_federal_credit_claim_inventory ENABLE ROW LEVEL SECURITY;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_federal_credit_claim_inventory FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON TABLE public.tax_federal_credit_claim_inventory FROM anon;');
    expect(migration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_federal_credit_claim_inventory TO authenticated;');
    expect(migration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+authenticated/i);
    expect(migration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+authenticated/i);
    for (const action of ['select', 'insert']) {
      expect(migration).toContain(`CREATE POLICY tax_federal_credit_claim_inventory_${action}`);
      expect(migration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    }
    expect(migration).not.toMatch(/FOR\s+UPDATE\s+TO\s+authenticated/i);
    expect(migration).not.toMatch(/FOR\s+DELETE\s+TO\s+authenticated/i);
    expect(migration).not.toMatch(/GRANT\s+.*\s+TO\s+anon/i);
  });

  it('stores client submissions only as unverified facts and never calculates credits from them', () => {
    expect(route).toContain('inspectPhase6Form1095AReport');
    expect(route).toContain("payload.creditFamily !== 'premium_tax_credit'");
    expect(route).not.toContain('calculateFederalCreditAccuracy(');
    expect(route).toContain('requireAuth: true');
    expect(route).toContain('loadFullProfile(supabase, req.user.id, payload.taxYear)');
    expect(route).toContain("factStatus: data.fact_status");
    expect(route).toContain('calculationPermitted: false');
    expect(route).toContain('claim_key: payload.claimKey');
    expect(route).toContain('supersedes_id: payload.supersedesId');
    expect(route).toContain('.insert({');
    expect(route).not.toContain('.upsert({');
    expect(route).not.toContain('calculateFederalCreditAccuracy(');
    expect(route).not.toContain('eligible: true');
  });
});
