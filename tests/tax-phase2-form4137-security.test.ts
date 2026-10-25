import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { saveFederalForm4137FactsSchema } from '@/schemas/federal-form-4137.schemas';
import {
  PHASE2_W2_INDEPENDENT_REVIEW_FIELDS,
  phase2W2ReportedValueDigest,
} from '@/engines/tax/accuracy/phase2-w2-independent-review-contract';

const repoRoot = path.resolve(__dirname, '..');
const route = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'form-4137', 'route.ts'),
  'utf8',
);
const workspace = readFileSync(
  path.join(repoRoot, 'src', 'features', 'dashboard', 'components', 'phase2-form4137-workspace.tsx'),
  'utf8',
);
const w2Route = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts'),
  'utf8',
);
const w2Workspace = readFileSync(
  path.join(repoRoot, 'src', 'features', 'dashboard', 'components', 'phase2-w2-record-workspace.tsx'),
  'utf8',
);
const migration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261014013854_phase2_form4137_tip_fact_contract.sql'),
  'utf8',
);
const crossYearMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261024080000_phase2_form4137_2024_cross_year_tips.sql'),
  'utf8',
);
const draftYearMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261024120000_phase2_form4137_2026_draft_year_support.sql'),
  'utf8',
);
const serviceRoleRevokeMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261024130000_phase2_form4137_revoke_service_role_execute.sql'),
  'utf8',
);
const w2ReviewRoute = readFileSync(
  path.join(repoRoot, 'src', 'app', 'api', 'ms-admin', 'tax-reviews', 'phase2-w2', 'route.ts'),
  'utf8',
);
const w2ReviewWorkspace = readFileSync(
  path.join(repoRoot, 'src', 'features', 'admin', 'components', 'phase2-w2-independent-review.tsx'),
  'utf8',
);
const w2SourceLinks = readFileSync(
  path.join(repoRoot, 'src', 'features', 'dashboard', 'components', 'phase2-w2-source-links.tsx'),
  'utf8',
);
const w2ReviewMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20261014030831_phase2_w2_independent_source_review.sql'),
  'utf8',
);

describe('Phase 2 Form 4137 intake security and input contract', () => {
  it('requires the authenticated owner profile and exact employer coverage', () => {
    expect(route).toContain('requireAuth: true');
    expect(route).toContain('loadFullProfile(supabase, req.user.id, payload.taxYear)');
    expect(route).toContain(".eq('tax_profile_id', profile.taxProfileId)");
    expect(route).toContain('employerCoverageBlockers(activeW2Rows(w2Data ?? []), payload.records)');
    expect(route).toContain('activeW2EmployerCoverage(w2Result.data ?? [])');
    expect(route).toContain('const supersededIds = new Set(rows.flatMap');
    expect(route).toContain('factRecordIds: Object.fromEntries');
    expect(route).toContain('employers: activeW2EmployerCoverage(w2Result.data ?? [])');
    expect(route).toContain('value === 2024 || value === 2025');
    expect(route).toContain('value === 2026');
    expect(route).toContain("supabase.rpc('save_tax_form_4137_recipient_facts'");
    expect(route).toContain('p_tax_profile_id: profile.taxProfileId');
    expect(route).toContain("status: 'needs_review'");
    expect(route).not.toContain('service_role');
  });

  it('keeps the user intake taxpayer-reported, explicit, and calculation-disabled', () => {
    expect(workspace).toContain('saveFederalForm4137FactsSchema.safeParse');
    expect(workspace).toContain('I entered or reviewed every displayed amount and answer against my records.');
    expect(workspace).toContain('Calculation permitted: no · Verified facts: 0');
    expect(workspace).toContain('This text does not link or verify an uploaded document.');
    expect(workspace).toContain('tipsReportedFromPriorYearDecemberByDeadlineDollars');
    expect(workspace).toContain('included in both this year&apos;s received and reported totals');
    expect(workspace).toContain('do not include those in this year&apos;s Form 4137');
  });

  it('offers owner-scoped W-2 box intake with explicit box 8 and replacement linking', () => {
    expect(w2Route).toContain('w2Records: w2Rows.map(mapStoredW2RecordForIntake)');
    expect(w2Route).toContain('const activeW2Rows = activeStoredW2Rows(w2Rows);');
    expect(w2Route).toContain('kind: z.enum(W2_COMPENSATION_KINDS)');
    expect(w2Route).toContain('row.compensation_lines.length > 0');
    expect(w2Workspace).toContain('Box 8 · allocated tips status');
    expect(w2Workspace).toContain('Not determined (save as unresolved)');
    expect(w2Workspace).toContain('Source shows blank or $0');
    expect(w2Workspace).toContain('Corrected replacement W-2');
    expect(w2Workspace).toContain('Save W-2 changes');
    expect(w2Workspace).toContain('Add compensation line');
    expect(w2Workspace).toContain('qualifiedOvertimePremiumDollars');
    expect(w2Workspace).toContain('tippedOccupationIsListed');
    expect(w2Workspace).toContain('The ledger must reconcile to boxes 1, 3, 5, and 7');
    expect(w2Workspace).toContain('I checked each displayed amount against the source W-2.');
    expect(w2Workspace).toContain("window.dispatchEvent(new Event('taxlayer:w2-records-updated'))");
  });

  it('links uploaded W-2 documents and records separate, review-only box comparisons', () => {
    expect(w2SourceLinks).toContain("useState<'w2' | 'w2_qualified_tip'>('w2')");
    expect(w2SourceLinks).toContain("const effectiveSourceKind = taxYear >= 2025 ? selectedSourceKind : 'w2';");
    expect(w2SourceLinks).toContain('sourceKind: effectiveSourceKind');
    expect(w2SourceLinks).toContain("artifact.source_kind === 'w2_qualified_tip'");
    expect(w2SourceLinks).toContain('A tip-support source is already linked to this W-2.');
    expect(w2SourceLinks).toContain("sourceRecordTable: 'tax_w2_records'");
    expect(w2ReviewRoute).toContain("requireAdminRole(['tax-reviewer'])");
    expect(w2ReviewRoute).toContain('owner.user_id === actor.actorId');
    expect(w2ReviewRoute).toContain('verifyLinkedBytes');
    expect(w2ReviewRoute).toContain("createSignedUrl(linked.document.storage_path, 300)");
    expect(w2ReviewRoute).toContain("from('tax_phase2_w2_independent_reviews')");
    expect(w2ReviewRoute).toContain('calculationPermitted: false');
    expect(w2ReviewRoute).toContain('verifiedFactCount: 0');
    expect(w2ReviewWorkspace).toContain('A match does not verify tax treatment, compensation classifications, or calculation readiness.');
    expect(w2ReviewWorkspace).toContain('Open private source');
    expect(w2ReviewMigration).toContain('ENABLE ROW LEVEL SECURITY');
    expect(w2ReviewMigration).toContain('REVOKE ALL ON TABLE public.tax_phase2_w2_independent_reviews FROM PUBLIC, anon, authenticated, service_role;');
    expect(w2ReviewMigration).toContain('GRANT SELECT ON TABLE public.tax_phase2_w2_independent_reviews TO authenticated;');
    expect(w2ReviewMigration).toContain('(SELECT app_private.can_access_tax_profile(tax_profile_id))');
    expect(w2ReviewMigration).toContain('GRANT SELECT, INSERT ON TABLE public.tax_phase2_w2_independent_reviews TO service_role;');
    expect(w2ReviewMigration).toContain('CREATE TRIGGER tr_tax_phase2_w2_reviews_validate');
    expect(w2ReviewMigration).toContain('Independent W-2 review requires a different reviewer');
    expect(w2ReviewMigration).toContain('Independent W-2 source reviews are append-only.');
    expect(w2ReviewMigration).not.toMatch(/GRANT\s+.*\bUPDATE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(w2ReviewMigration).not.toMatch(/GRANT\s+.*\bDELETE\b.*\bTO\s+(authenticated|service_role)/i);
    expect(w2ReviewMigration).not.toContain('SECURITY DEFINER');
  });

  it('binds W-2 review digests to the record, box, and nullable source facts', () => {
    expect(PHASE2_W2_INDEPENDENT_REVIEW_FIELDS).toHaveLength(14);
    const amount = phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1',
      sourceField: 'box1_federal_taxable_wages_cents',
      valueCents: 123456,
    });
    expect(amount).toMatch(/^[0-9a-f]{64}$/);
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box1_federal_taxable_wages_cents', valueCents: 123457,
    })).not.toBe(amount);
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box2_federal_income_tax_withheld_cents', valueCents: 123456,
    })).not.toBe(amount);
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-2', sourceField: 'box1_federal_taxable_wages_cents', valueCents: 123456,
    })).not.toBe(amount);
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box8_allocated_tips_cents', valueCents: null,
    })).not.toBe(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box8_allocated_tips_cents', valueCents: 0,
    }));
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14_rrta_compensation_cents', valueCents: null,
    })).not.toBe(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14_rrta_compensation_cents', valueCents: 0,
    }));
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14_additional_medicare_tax_withheld_cents', valueCents: null,
    })).not.toBe(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14_additional_medicare_tax_withheld_cents', valueCents: 0,
    }));
    const unresolvedCodes = phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14b_tipped_occupation_codes', valueCodes: null,
    });
    const blankCodes = phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14b_tipped_occupation_codes', valueCodes: [],
    });
    expect(unresolvedCodes).toMatch(/^[0-9a-f]{64}$/);
    expect(blankCodes).toMatch(/^[0-9a-f]{64}$/);
    expect(unresolvedCodes).not.toBe(blankCodes);
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14b_tipped_occupation_codes', valueCodes: ['001', '002'],
    })).toBe(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14b_tipped_occupation_codes', valueCodes: ['002', '001'],
    }));
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14b_tipped_occupation_codes', valueCodes: ['000'],
    })).not.toBe(blankCodes);
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'box14b_tipped_occupation_codes', valueCodes: ['001', '001'],
    })).toBeNull();
    expect(PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find(({ field }) => field === 'box12_code_tp_tips_cents')?.taxYear).toBe(2026);
    const employerName = phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'employer_name', valueText: '  Willow   Grove Dining LLC  ',
    });
    expect(employerName).toBe(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'employer_name', valueText: 'willow grove dining llc',
    }));
    expect(employerName).not.toBe(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'employer_name', valueText: null,
    }));
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'employer_ein', valueText: '12-3456789',
    })).toBe(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'employer_ein', valueText: '123456789',
    }));
    expect(phase2W2ReportedValueDigest({
      w2RecordId: 'w2-record-1', sourceField: 'employer_ein', valueText: '12345678',
    })).toBeNull();
    expect(PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find(({ field }) => field === 'employer_ein')?.taxYear).toBeUndefined();
  });

  it('rejects unsafe and missing JSON values at the SQL boundary', () => {
    expect(migration).toContain("WHEN p_values IS NULL OR jsonb_typeof(p_values) IS DISTINCT FROM 'array' THEN false");
    expect(migration).toContain("jsonb_typeof(v_item) IS DISTINCT FROM 'object'");
    expect(migration).toContain("v_recipient IS NULL OR v_recipient NOT IN ('primary', 'spouse')");
    expect(migration).toContain("IS DISTINCT FROM 'boolean'");
    expect(migration).toContain("IS DISTINCT FROM 'true'::jsonb");
    expect(migration).toContain("v_employer->'tipsReportedTimelyByFollowingTaxYearDeadlineCents'");
    expect(migration).toContain('Form 4137 2025 reported tips cannot exceed 2025 tips after timely following-year reports.');
    expect(migration).toContain('Form 4137 recipient facts must cover every active Form W-2 employer.');
    expect(migration).toContain('Form W-2 box 8 allocated tips must be explicitly resolved before Form 4137 facts can be saved.');
    expect(migration).toContain('REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_form_4137_recipient_facts FROM authenticated;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) FROM PUBLIC;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) FROM anon;');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) TO authenticated;');
    expect(crossYearMigration).toContain("v_employer->'tipsReportedFromPriorYearDecemberByDeadlineCents'");
    expect(crossYearMigration).toContain('This Form 4137 fact contract is limited to tax years 2024 and 2025.');
    expect(crossYearMigration).toContain('Form 4137 cross-year totals exceed safe integer cents.');
    expect(crossYearMigration).toContain('Tax year 2024 does not have a Schedule 1-A qualified-tip deduction.');
    expect(draftYearMigration).toContain('v_tax_year NOT IN (2024, 2025, 2026)');
    expect(draftYearMigration).toContain('2024, 2025, and provisional 2026');
    expect(draftYearMigration).toContain('2026 is based on an early-release IRS draft');
    expect(draftYearMigration).toContain('GRANT EXECUTE ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) TO authenticated;');
    expect(serviceRoleRevokeMigration).toContain('REVOKE ALL ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) FROM service_role;');
  });

  it('accepts 2024, 2025, and 2026 facts with explicit cross-year amounts, twelve-month records, and unique recipients', () => {
    const employer = {
      employerId: 'employer-1',
      tipsReceivedByMonthCents: Array(12).fill(0),
      tipsReportedByMonthCents: Array(12).fill(0),
      tipsReportedFromPriorYearDecemberByDeadlineCents: 0,
      tipsReportedTimelyByFollowingTaxYearDeadlineCents: 0,
      qualifiedUnreportedTipsCents: 0,
      tippedOccupationIsListed: false,
      tradeOrBusinessIsNotSpecifiedServiceBusiness: false,
      supportingStatementAvailable: false,
      medicareOnlyGovernmentTipsCents: 0,
      adequateRecordsSupportAllocatedTipsBelowBox8: false,
    };
    const validRecord = {
      recipient: 'primary' as const,
      rrtaCompensationCents: 0,
      employers: [employer],
      dataSource: 'user_entered' as const,
    };

    expect(saveFederalForm4137FactsSchema.safeParse({ taxYear: 2025, records: [validRecord] }).success).toBe(true);
    expect(saveFederalForm4137FactsSchema.safeParse({ taxYear: 2024, records: [validRecord] }).success).toBe(true);
    expect(saveFederalForm4137FactsSchema.safeParse({ taxYear: 2026, records: [validRecord] }).success).toBe(true);
    expect(saveFederalForm4137FactsSchema.safeParse({
      taxYear: 2025,
      records: [validRecord, validRecord],
    }).success).toBe(false);
    expect(saveFederalForm4137FactsSchema.safeParse({
      taxYear: 2025,
      records: [{ ...validRecord, employers: [{ ...employer, tipsReceivedByMonthCents: [0] }] }],
    }).success).toBe(false);
    expect(saveFederalForm4137FactsSchema.safeParse({
      taxYear: 2024,
      records: [{ ...validRecord, employers: [{ ...employer, qualifiedUnreportedTipsCents: 1 }] }],
    }).success).toBe(false);
  });
});
