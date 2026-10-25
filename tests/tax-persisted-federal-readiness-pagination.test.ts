import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assessFederalReturnReadiness: vi.fn(),
  buildCanonicalFederalReturnFacts: vi.fn(),
  adaptPersistedFederalInputFacts: vi.fn(),
  adaptTaxIntelligenceProfileToFederalFamilyFacts: vi.fn(),
  resolveFederalFamilyStatusFromProfile: vi.fn(),
  loadPersistedPhase1KidnappingStatusReviewFlags: vi.fn(),
  loadFullProfile: vi.fn(),
  loadPersistedPhase345FactSnapshot: vi.fn(),
  loadPersistedReturnSourceArtifacts: vi.fn(),
  loadPersistedPhase1IndependentReviewSummary: vi.fn(),
  loadPersistedPhase2W2IndependentReviewSummary: vi.fn(),
  loadPersistedPhase2Form8919IndependentReviewSummary: vi.fn(),
  loadPersistedPhase3ReceiptIndependentReviewSummary: vi.fn(),
  loadPersistedPhase3ScheduleFIndependentReviewSummary: vi.fn(),
  loadPersistedPhase6IndependentReviewSummary: vi.fn(),
  loadPersistedPhase6PtcAdjudicationReadiness: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/engines/tax/accuracy/federal-return-readiness', () => ({
  assessFederalReturnReadiness: mocks.assessFederalReturnReadiness,
}));
vi.mock('@/engines/tax/accuracy/canonical-federal-return-facts', () => ({
  buildCanonicalFederalReturnFacts: mocks.buildCanonicalFederalReturnFacts,
}));
vi.mock('@/engines/tax/accuracy/family-profile-adapter', () => ({
  adaptTaxIntelligenceProfileToFederalFamilyFacts: mocks.adaptTaxIntelligenceProfileToFederalFamilyFacts,
  resolveFederalFamilyStatusFromProfile: mocks.resolveFederalFamilyStatusFromProfile,
}));
vi.mock('@/services/tax-engine/persisted-federal-input-adapter', () => ({
  adaptPersistedFederalInputFacts: mocks.adaptPersistedFederalInputFacts,
}));
vi.mock('@/services/profile/profile.service', () => ({ loadFullProfile: mocks.loadFullProfile }));
vi.mock('@/services/tax-engine/persisted-phase345-review-service', () => ({
  loadPersistedPhase345FactSnapshot: mocks.loadPersistedPhase345FactSnapshot,
}));
vi.mock('@/services/tax-engine/persisted-return-source-artifact-service', () => ({
  loadPersistedReturnSourceArtifacts: mocks.loadPersistedReturnSourceArtifacts,
}));
vi.mock('@/services/tax-engine/persisted-phase1-independent-review-service', () => ({
  loadPersistedPhase1IndependentReviewSummary: mocks.loadPersistedPhase1IndependentReviewSummary,
}));
vi.mock('@/services/tax-engine/persisted-phase1-kidnapping-status-review-service', () => ({
  loadPersistedPhase1KidnappingStatusReviewFlags: mocks.loadPersistedPhase1KidnappingStatusReviewFlags,
}));
vi.mock('@/services/tax-engine/persisted-phase2-w2-independent-review-service', () => ({
  loadPersistedPhase2W2IndependentReviewSummary: mocks.loadPersistedPhase2W2IndependentReviewSummary,
}));
vi.mock('@/services/tax-engine/persisted-phase2-form8919-independent-review-service', () => ({
  loadPersistedPhase2Form8919IndependentReviewSummary: mocks.loadPersistedPhase2Form8919IndependentReviewSummary,
}));
vi.mock('@/services/tax-engine/persisted-phase3-receipts-independent-review-service', () => ({
  loadPersistedPhase3ReceiptIndependentReviewSummary: mocks.loadPersistedPhase3ReceiptIndependentReviewSummary,
}));
vi.mock('@/services/tax-engine/persisted-phase3-schedule-f-review-service', () => ({
  loadPersistedPhase3ScheduleFIndependentReviewSummary: mocks.loadPersistedPhase3ScheduleFIndependentReviewSummary,
}));
vi.mock('@/services/tax-engine/persisted-phase6-source-review-service', () => ({
  loadPersistedPhase6IndependentReviewSummary: mocks.loadPersistedPhase6IndependentReviewSummary,
}));
vi.mock('@/services/tax-engine/persisted-phase6-ptc-adjudication-service', () => ({
  loadPersistedPhase6PtcAdjudicationReadiness: mocks.loadPersistedPhase6PtcAdjudicationReadiness,
}));

import { loadPersistedFederalReturnReadiness } from '@/services/tax-engine/persisted-federal-return-readiness-service';
import { phase45ReportedValueDigest } from '@/engines/tax/accuracy/phase45-independent-review-contract';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';
import { PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN } from './fixtures/phase3-5-independent-golden-locks';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

const profileId = 'profile-1';
const ownerUserId = 'user-1';
const taxYear = 2025;

describe('persisted federal return preflight pagination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId, household: { members: [] } });
    mocks.resolveFederalFamilyStatusFromProfile.mockReturnValue({
      resolution: { status: 'resolved', filingStatus: 'single', dependents: [], blockers: [] },
      propagation: { status: 'supported', blockers: [] },
      facts: { taxYear, dependents: [] },
    });
    mocks.adaptTaxIntelligenceProfileToFederalFamilyFacts.mockReturnValue({ taxYear, dependents: [] });
    mocks.loadPersistedPhase1KidnappingStatusReviewFlags.mockResolvedValue(new Map());
    mocks.adaptPersistedFederalInputFacts.mockReturnValue({ facts: {}, dataQualityBlockers: [] });
    mocks.loadPersistedPhase345FactSnapshot.mockResolvedValue({
      review: { loadStatus: 'loaded' },
      recordsByTable: {},
    });
    mocks.loadPersistedReturnSourceArtifacts.mockResolvedValue({
      loadStatus: 'loaded', records: [], blockers: [],
    });
    mocks.loadPersistedPhase1IndependentReviewSummary.mockResolvedValue({
      summary: {
        loadStatus: 'loaded',
        currentHouseholdMemberCount: 0,
        linkedHouseholdSourceCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [],
      },
    });
    mocks.loadPersistedPhase2W2IndependentReviewSummary.mockResolvedValue({
      summary: {
        loadStatus: 'loaded',
        linkedW2SourceCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [],
      },
    });
    mocks.loadPersistedPhase2Form8919IndependentReviewSummary.mockResolvedValue({
      summary: {
        loadStatus: 'loaded',
        linkedSourceCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [],
      },
    });
    mocks.loadPersistedPhase3ReceiptIndependentReviewSummary.mockResolvedValue({
      summary: {
        loadStatus: 'loaded',
        linkedReceiptSourceCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        cogsWorkpaperReportedRecordCount: 0,
        cogsWorkpaperCompleteRecordCount: 0,
        cogsWorkpaperIncompleteRecordCount: 0,
        cogsWorkpaperCurrentComparisonCount: 0,
        cogsWorkpaperCurrentMatchCount: 0,
        cogsWorkpaperCurrentConflictCount: 0,
        cogsWorkpaperCurrentUnreconciledCount: 0,
        cogsWorkpaperStaleComparisonCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [],
      },
      currentCogsSourceFieldMatches: [],
    });
    mocks.loadPersistedPhase3ScheduleFIndependentReviewSummary.mockResolvedValue({
      taxYear,
      sourceState: 'final_form',
      loadStatus: 'loaded',
      latestStatementCount: 0,
      currentStatementCount: 0,
      currentReviewCount: 0,
      currentMatchCount: 0,
      currentConflictCount: 0,
      currentUnableToReconcileCount: 0,
      pendingReviewCount: 0,
      staleStatementCount: 0,
      arithmeticEvaluationCount: 0,
      line9ArithmeticMatchCount: 0,
      line9ArithmeticMismatchCount: 0,
      line9ArithmeticBlockedCount: 0,
      line33ArithmeticMatchCount: 0,
      line33ArithmeticMismatchCount: 0,
      line33ArithmeticBlockedCount: 0,
      rawLine34ArithmeticMatchCount: 0,
      rawLine34ArithmeticDifferenceCount: 0,
      rawLine34ArithmeticBlockedCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: [],
    });
    mocks.loadPersistedPhase6IndependentReviewSummary.mockResolvedValue({
      summary: {
        loadStatus: 'loaded',
        currentStructuredClaimCount: 0,
        requiredComparisonCount: 0,
        currentComparisonCount: 0,
        pendingComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [],
      },
      sourceReviewDigest: null,
      sourceArtifactIds: [],
    });
    mocks.loadPersistedPhase6PtcAdjudicationReadiness.mockImplementation(async (input: { readonly owner: { readonly tax_year: number } }) => ({
      taxYear: 2025,
      loadStatus: input.owner.tax_year === 2025 ? 'unavailable' : 'loaded',
      reviewStatus: input.owner.tax_year === 2025 ? 'unavailable' : 'not_applicable',
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: input.owner.tax_year === 2025 ? ['The 2025 PTC review ledger is unavailable.'] : [],
    }));
    mocks.buildCanonicalFederalReturnFacts.mockReturnValue({
      blockers: [], diagnostics: { linkedSourceArtifactCount: 0 },
    });
    mocks.assessFederalReturnReadiness.mockReturnValue({ status: 'unsupported' });
  });

  it('loads every W-2 and Phase 6 claim page and bounds year-scoped income-source lookups', async () => {
    const w2Rows = Array.from({ length: 501 }, (_, index) => ({
      id: `w2-${String(index + 1).padStart(4, '0')}`,
      tax_profile_id: profileId,
      income_source_id: `income-${String(index + 1).padStart(4, '0')}`,
    }));
    const claims = Array.from({ length: 501 }, (_, index) => ({
      id: `claim-${String(index + 1).padStart(4, '0')}`,
      tax_profile_id: profileId,
      tax_year: taxYear,
      claim_key: `claim-key-${index + 1}`,
    }));
    const incomeSources = w2Rows.map((row) => ({
      id: row.income_source_id,
      tax_profile_id: profileId,
      tax_year_earned: taxYear,
    }));
    const { client, queries } = createPaginatedSupabaseDouble({
      tax_w2_records: w2Rows,
      tax_federal_credit_claim_inventory: claims,
      income_sources: incomeSources,
      tax_form_4137_recipient_facts: [{
        id: 'form4137-primary',
        tax_profile_id: profileId,
        tax_year: taxYear,
        recipient: 'primary',
        rrta_compensation_cents: 0,
        employers: [],
        data_source: 'user_entered',
      }],
      tax_form_8919_recipient_facts: [{
        id: 'form8919-primary',
        tax_profile_id: profileId,
        tax_year: taxYear,
        recipient: 'primary',
        filing_status: 'not_filed',
        employers: [],
        data_source: 'user_entered',
      }],
      tax_phase2_schedule1a_magi_facts: [{
        id: 'magi-1',
        tax_profile_id: profileId,
        tax_year: taxYear,
        puerto_rico_excluded_income_cents: 8_100_000,
        form2555_line45_cents: 0,
        form2555_line50_cents: 0,
        form4563_line15_cents: 0,
      }],
    });

    await loadPersistedFederalReturnReadiness(client, ownerUserId, taxYear);

    const canonicalInput = mocks.buildCanonicalFederalReturnFacts.mock.calls[0]?.[0] as {
      readonly w2Records: readonly unknown[];
      readonly w2IncomeSources: readonly unknown[];
      readonly form4137Records: readonly unknown[];
      readonly form8919Records: readonly unknown[];
      readonly schedule1AMagiFacts: readonly unknown[];
      readonly phase6Claims: readonly unknown[];
    };
    expect(canonicalInput.w2Records).toHaveLength(501);
    expect(canonicalInput.w2IncomeSources).toHaveLength(501);
    expect(canonicalInput.form4137Records).toEqual([expect.objectContaining({
      id: 'form4137-primary',
      tax_profile_id: profileId,
      tax_year: taxYear,
      recipient: 'primary',
      rrta_compensation_cents: 0,
    })]);
    expect(canonicalInput.form8919Records).toEqual([expect.objectContaining({
      id: 'form8919-primary',
      tax_profile_id: profileId,
      tax_year: taxYear,
      recipient: 'primary',
    })]);
    expect(canonicalInput.schedule1AMagiFacts).toEqual([expect.objectContaining({
      id: 'magi-1',
      tax_profile_id: profileId,
      tax_year: taxYear,
      puerto_rico_excluded_income_cents: 8_100_000,
    })]);
    expect(canonicalInput.phase6Claims).toHaveLength(501);
    expect(mocks.assessFederalReturnReadiness).toHaveBeenCalledWith(expect.objectContaining({
      taxYear,
      w2RecordCount: 501,
      phase6DependentFactsReadiness: expect.objectContaining({
        reportedDependentCount: 0,
        resolverResultCount: 0,
        calculationPermitted: false,
      }),
      w2AllocatedTipsBlockers: [
        expect.stringContaining('box 8 allocated-tip status is unresolved for 501 record(s)'),
      ],
    }));
    expect(mocks.loadPersistedPhase6IndependentReviewSummary).toHaveBeenCalledWith(expect.objectContaining({
      taxProfileId: profileId,
      taxYear,
      ownerUserId,
      claims: expect.arrayContaining([expect.objectContaining({ id: 'claim-0001' })]),
      sourceArtifacts: expect.objectContaining({ loadStatus: 'loaded' }),
    }));
    expect(mocks.loadPersistedPhase6PtcAdjudicationReadiness).toHaveBeenCalledWith(expect.objectContaining({
      owner: { id: profileId, user_id: ownerUserId, tax_year: taxYear },
      claims: expect.arrayContaining([expect.objectContaining({ id: 'claim-0001' })]),
      sourceReview: expect.objectContaining({
        summary: expect.objectContaining({ loadStatus: 'loaded' }),
        sourceReviewDigest: null,
      }),
    }));
    expect(mocks.loadPersistedPhase3ScheduleFIndependentReviewSummary).toHaveBeenCalledWith(expect.objectContaining({
      taxProfileId: profileId,
      ownerUserId,
      taxYear,
      supabase: client,
      admin: null,
    }));
    expect(mocks.loadPersistedPhase1IndependentReviewSummary).toHaveBeenCalledWith(expect.objectContaining({
      taxProfileId: profileId,
      taxYear,
      ownerUserId,
      householdMemberCount: 0,
      sourceArtifacts: expect.objectContaining({ loadStatus: 'loaded' }),
    }));
    expect(mocks.loadPersistedPhase2W2IndependentReviewSummary).toHaveBeenCalledWith(expect.objectContaining({
      taxProfileId: profileId,
      taxYear,
      ownerUserId,
      w2Records: expect.arrayContaining([expect.objectContaining({ id: 'w2-0001' })]),
      sourceArtifacts: expect.objectContaining({ loadStatus: 'loaded' }),
    }));
    expect(mocks.loadPersistedPhase2Form8919IndependentReviewSummary).toHaveBeenCalledWith(expect.objectContaining({
      taxProfileId: profileId,
      taxYear,
      ownerUserId,
      recipientFacts: expect.arrayContaining([expect.objectContaining({ id: 'form8919-primary' })]),
      sourceArtifacts: expect.objectContaining({ loadStatus: 'loaded' }),
    }));

    const w2Queries = queries.filter((query) => query.table === 'tax_w2_records');
    const claimQueries = queries.filter((query) => query.table === 'tax_federal_credit_claim_inventory');
    const incomeQueries = queries.filter((query) => query.table === 'income_sources');
    const schedule1AMagiQueries = queries.filter((query) => query.table === 'tax_phase2_schedule1a_magi_facts');
    const form4137Queries = queries.filter((query) => query.table === 'tax_form_4137_recipient_facts');
    expect(w2Queries).toHaveLength(2);
    expect(claimQueries).toHaveLength(2);
    expect(incomeQueries).toHaveLength(6);
    expect(schedule1AMagiQueries).toHaveLength(1);
    expect(form4137Queries).toHaveLength(1);
    expect(form4137Queries[0]?.columns.split(',')).toEqual(expect.arrayContaining(['id', 'tax_year']));
    for (const query of [...w2Queries, ...claimQueries, ...incomeQueries, ...schedule1AMagiQueries, ...form4137Queries]) {
      expect(query.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    }
    for (const query of claimQueries) {
      expect(query.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: taxYear });
    }
    expect(form4137Queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: taxYear });
    for (const query of incomeQueries) {
      expect(query.filters).toContainEqual({ operator: 'eq', column: 'tax_year_earned', value: taxYear });
      const idsFilter = query.filters.find((filter) => filter.operator === 'in');
      expect(idsFilter?.operator === 'in' ? idsFilter.values.length : 0).toBeLessThanOrEqual(100);
    }
  });

  it.each([2024, 2025, 2026])('loads only the selected %s Form 4137 recipient facts into return readiness', async (selectedYear) => {
    const selectedProfileId = `profile-${selectedYear}`;
    mocks.loadFullProfile.mockResolvedValue({
      taxProfileId: selectedProfileId,
      household: { members: [] },
    });
    const rows = [2024, 2025, 2026].map((year) => ({
      id: `form4137-primary-${year}`,
      tax_profile_id: `profile-${year}`,
      tax_year: year,
      recipient: 'primary',
      rrta_compensation_cents: 0,
      employers: [],
      data_source: 'user_entered',
    }));
    const phase3StatementTables = [
      'tax_phase3_schedule_f_reported_facts',
      'tax_phase3_schedule_se_reported_facts',
      'tax_phase3_schedule1_part_i_reported_facts',
      'tax_phase3_schedule_se_optional_method_history',
    ] as const;
    const phase3StatementRows = Object.fromEntries(phase3StatementTables.map((table) => [
      table,
      [2024, 2025, 2026].map((year) => ({
        id: `${table}-${year}`,
        statement_sequence: year,
        tax_profile_id: `profile-${year}`,
        tax_year: year,
        history_tax_year: year - 1,
        farm_activity_id: `farm-${year}`,
        recipient: 'primary',
        source_document_id: `document-${table}-${year}`,
        source_document_sha256: 'e'.repeat(64),
        source_page_start: 1,
        source_page_end: 1,
        reported_facts: { taxYear: year, recipient: 'primary', reportedLineAmounts: {} },
        reported_facts_sha256: 'f'.repeat(64),
        created_by: ownerUserId,
        created_at: `${year}-12-31T00:00:00.000Z`,
      })),
    ]));
    const { client, queries } = createPaginatedSupabaseDouble({
      tax_form_4137_recipient_facts: rows,
      ...phase3StatementRows,
    });

    await loadPersistedFederalReturnReadiness(client, ownerUserId, selectedYear);

    const form4137Query = queries.find((query) => query.table === 'tax_form_4137_recipient_facts');
    expect(form4137Query?.filters).toContainEqual({
      operator: 'eq',
      column: 'tax_year',
      value: selectedYear,
    });
    expect(form4137Query?.filters).toContainEqual({
      operator: 'eq',
      column: 'tax_profile_id',
      value: selectedProfileId,
    });
    expect(mocks.buildCanonicalFederalReturnFacts).toHaveBeenCalledWith(expect.objectContaining({
      taxYear: selectedYear,
      taxProfileId: selectedProfileId,
      form4137Records: [expect.objectContaining({
        id: `form4137-primary-${selectedYear}`,
        tax_profile_id: selectedProfileId,
        tax_year: selectedYear,
      })],
      phase3ReportedStatements: expect.objectContaining(Object.fromEntries(phase3StatementTables.map((table) => [
        table,
        [expect.objectContaining({
          id: `${table}-${selectedYear}`,
          tax_profile_id: selectedProfileId,
          tax_year: selectedYear,
        })],
      ]))),
    }));
    for (const table of phase3StatementTables) {
      const sourceQuery = queries.find((query) => query.table === table);
      expect(sourceQuery?.filters).toContainEqual({
        operator: 'eq',
        column: 'tax_profile_id',
        value: selectedProfileId,
      });
      expect(sourceQuery?.filters).toContainEqual({
        operator: 'eq',
        column: 'tax_year',
        value: selectedYear,
      });
    }
  });

  it('loads 2026 Schedule 1-A draft MAGI facts from their isolated year table into readiness only', async () => {
    const draftYear = 2026;
    const magiFact = {
      id: 'magi-2026-1',
      tax_profile_id: profileId,
      tax_year: draftYear,
      puerto_rico_excluded_income_cents: 0,
      form2555_line45_cents: null,
      form2555_line50_cents: null,
      form4563_line15_cents: null,
    };
    const { client, queries } = createPaginatedSupabaseDouble({
      tax_phase2_schedule1a_2026_magi_facts: [magiFact],
    });

    await loadPersistedFederalReturnReadiness(client, ownerUserId, draftYear);

    const magiQueries = queries.filter((query) => query.table === 'tax_phase2_schedule1a_2026_magi_facts');
    expect(magiQueries).toHaveLength(1);
    expect(magiQueries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(magiQueries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: draftYear });
    expect(mocks.buildCanonicalFederalReturnFacts).toHaveBeenCalledWith(expect.objectContaining({
      taxYear: draftYear,
      schedule1AMagiFacts: [expect.objectContaining({ id: 'magi-2026-1', tax_year: draftYear })],
    }));
    expect(mocks.assessFederalReturnReadiness).toHaveBeenCalledWith(expect.objectContaining({
      taxYear: draftYear,
    }));
  });

  it('invokes the persisted COGS worksheet on the shared readiness path and returns only reconciliation counts', async () => {
    const golden = PHASE3_2025_SCHEDULE_C_PART_III_COGS_WORKSHEET_GOLDEN;
    const receipt = {
      id: 'receipt-1',
      tax_profile_id: profileId,
      business_id: 'business-1',
      cogs_workpaper_reported: true,
      cost_of_goods_sold_cents: golden.expected.candidateLine42Cents,
      ...Object.fromEntries(PHASE3_COGS_WORKPAPER_FIELDS.map((field) => [field.column, golden.input[field.key]])),
    };
    const sourceFields = [
      'cost_of_goods_sold_cents',
      ...PHASE3_COGS_WORKPAPER_FIELDS.map((field) => field.column),
    ];
    mocks.loadPersistedPhase345FactSnapshot.mockResolvedValue({
      review: { loadStatus: 'loaded' },
      recordsByTable: {
        tax_businesses: [{ id: 'business-1', tax_profile_id: profileId, tax_year: 2025 }],
        tax_business_receipts: [receipt],
      },
    });
    mocks.loadPersistedPhase3ReceiptIndependentReviewSummary.mockResolvedValue({
      summary: {
        loadStatus: 'loaded',
        linkedReceiptSourceCount: 1,
        currentComparisonCount: sourceFields.length,
        currentMatchCount: sourceFields.length,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        cogsWorkpaperReportedRecordCount: 1,
        cogsWorkpaperCompleteRecordCount: 1,
        cogsWorkpaperIncompleteRecordCount: 0,
        cogsWorkpaperCurrentComparisonCount: PHASE3_COGS_WORKPAPER_FIELDS.length,
        cogsWorkpaperCurrentMatchCount: PHASE3_COGS_WORKPAPER_FIELDS.length,
        cogsWorkpaperCurrentConflictCount: 0,
        cogsWorkpaperCurrentUnreconciledCount: 0,
        cogsWorkpaperStaleComparisonCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [],
      },
      currentCogsSourceFieldMatches: sourceFields.map((sourceField) => ({
        receiptRecordId: 'receipt-1',
        sourceArtifactId: 'schedule-c-source-1',
        sourceField,
      })),
    });
    const { client } = createPaginatedSupabaseDouble({});

    await loadPersistedFederalReturnReadiness(client, ownerUserId, 2025);

    const readinessInput = mocks.assessFederalReturnReadiness.mock.calls.at(-1)?.[0] as {
      readonly phase3ReceiptIndependentSourceReview: Record<string, unknown>;
    };
    expect(readinessInput.phase3ReceiptIndependentSourceReview).toMatchObject({
      cogsArithmeticReviewStatus: 'loaded',
      cogsArithmeticInvocationCount: 1,
      cogsLine42CandidateCount: 1,
      cogsLine42MatchCount: 1,
      cogsLine42MismatchCount: 0,
      cogsArithmeticBlockedCount: 0,
      calculationPermitted: false,
    });
    expect(JSON.stringify(readinessInput.phase3ReceiptIndependentSourceReview)).not.toContain(
      String(golden.expected.candidateLine42Cents),
    );
    expect(JSON.stringify(readinessInput.phase3ReceiptIndependentSourceReview)).not.toContain('lineValues');
  });

  it('loads 2025 Form 1095-A comparison evidence separately from a 2026 return assessment', async () => {
    const claim2025 = {
      id: 'claim-2025-ptc',
      tax_profile_id: profileId,
      tax_year: 2025,
      credit_family: 'premium_tax_credit',
      claim_key: 'ptc-claim-2025',
      reported_facts: { form1095AReportedFacts: 'test-fixture' },
    };
    const claim2026 = {
      id: 'claim-2026-eitc',
      tax_profile_id: profileId,
      tax_year: 2026,
      credit_family: 'earned_income_credit',
      claim_key: 'eitc-claim-2026',
    };
    const ptcClaim2026 = {
      id: 'claim-2026-ptc',
      tax_profile_id: profileId,
      tax_year: 2026,
      credit_family: 'premium_tax_credit',
      claim_key: 'ptc-claim-2026',
      reported_facts: { form1095AReportedFacts: 'unsupported-year-fixture' },
    };
    const currentYearPtcBlocker = 'A persisted PTC claim exists for tax year 2026, but independent Form 1095-A source comparisons are supported only for 2025; keep the claim review-only.';
    mocks.loadPersistedPhase6IndependentReviewSummary.mockImplementation(async (input: { taxYear: number }) => ({
      summary: {
        loadStatus: 'loaded',
        currentStructuredClaimCount: input.taxYear === 2026 ? 0 : 1,
        requiredComparisonCount: 0,
        currentComparisonCount: 0,
        pendingComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: input.taxYear === 2026 ? [currentYearPtcBlocker] : [],
      },
    }));
    const { client, queries } = createPaginatedSupabaseDouble({
      tax_w2_records: [],
      tax_federal_credit_claim_inventory: [claim2025, claim2026, ptcClaim2026],
      income_sources: [],
    });

    await loadPersistedFederalReturnReadiness(client, ownerUserId, 2026);

    const canonicalInput = mocks.buildCanonicalFederalReturnFacts.mock.calls[0]?.[0] as {
      readonly phase6Claims: readonly Record<string, unknown>[];
    };
    expect(canonicalInput.phase6Claims).toEqual([
      expect.objectContaining({ id: claim2026.id }),
      expect.objectContaining({ id: ptcClaim2026.id }),
    ]);
    expect(mocks.loadPersistedPhase6IndependentReviewSummary).toHaveBeenCalledWith(expect.objectContaining({
      taxProfileId: profileId,
      taxYear: 2025,
      ownerUserId,
      claims: [expect.objectContaining({ id: claim2025.id })],
    }));
    expect(mocks.loadPersistedPhase6IndependentReviewSummary).toHaveBeenCalledWith(expect.objectContaining({
      taxProfileId: profileId,
      taxYear: 2026,
      ownerUserId,
      claims: expect.arrayContaining([expect.objectContaining({ id: ptcClaim2026.id })]),
      sourceArtifacts: expect.objectContaining({ loadStatus: 'loaded' }),
    }));
    const readinessInput = mocks.assessFederalReturnReadiness.mock.calls[0]?.[0] as {
      readonly phase6IndependentSourceReview: { readonly blockers: readonly string[] };
      readonly phase6CurrentYearSourceReview: { readonly blockers: readonly string[] };
    };
    expect(readinessInput.phase6IndependentSourceReview.blockers).toEqual([]);
    expect(readinessInput.phase6CurrentYearSourceReview.blockers).toContain(currentYearPtcBlocker);
    expect(mocks.loadPersistedReturnSourceArtifacts).toHaveBeenNthCalledWith(1, client, profileId, 2026, ownerUserId);
    expect(mocks.loadPersistedReturnSourceArtifacts).toHaveBeenNthCalledWith(2, client, profileId, 2025, ownerUserId);
    expect(queries.some((query) => query.table === 'tax_federal_credit_claim_inventory'
      && query.filters.some((filter) => filter.operator === 'eq' && filter.column === 'tax_year' && filter.value === 2025)
      && query.filters.some((filter) => filter.operator === 'eq' && filter.column === 'credit_family' && filter.value === 'premium_tax_credit'))).toBe(true);
  });

  it('carries an independently matched Phase 3 business recipient through shared return readiness', async () => {
    const businessId = 'business-recipient-1';
    const artifactId = 'business-recipient-artifact-1';
    const documentDigest = 'a'.repeat(64);
    const business = {
      id: businessId,
      tax_profile_id: profileId,
      tax_year: 2025,
      recipient: 'spouse',
    };
    const reportedDigest = phase45ReportedValueDigest({
      taxProfileId: profileId,
      taxYear,
      sourceRecordTable: 'tax_businesses',
      sourceRecordId: businessId,
      sourceField: 'recipient',
      value: business.recipient,
    });
    expect(reportedDigest).not.toBeNull();

    mocks.loadPersistedPhase345FactSnapshot.mockResolvedValue({
      review: { loadStatus: 'loaded' },
      recordsByTable: { tax_businesses: [business] },
    });
    mocks.loadPersistedReturnSourceArtifacts.mockResolvedValue({
      loadStatus: 'loaded',
      records: [{
        id: artifactId,
        tax_profile_id: profileId,
        tax_year: 2025,
        source_record_table: 'tax_businesses',
        source_record_id: businessId,
        source_kind: 'schedule_c',
        evidence_status: 'uploaded_needs_review',
        created_by: ownerUserId,
        sha256_at_link: documentDigest,
        document_owner_user_id: ownerUserId,
        document_checksum_sha256: documentDigest,
      }],
      blockers: [],
    });

    const { client } = createPaginatedSupabaseDouble({
      tax_w2_records: [],
      tax_federal_credit_claim_inventory: [],
      income_sources: [],
      tax_phase45_independent_reviews: [{
        id: 'business-recipient-review-1',
        review_sequence: 1,
        tax_profile_id: profileId,
        tax_year: 2025,
        source_record_table: 'tax_businesses',
        source_record_id: businessId,
        source_artifact_id: artifactId,
        source_field: 'recipient',
        reported_value_sha256: reportedDigest,
        observed_value_sha256: reportedDigest,
        source_document_sha256: documentDigest,
        review_outcome: 'reviewer_matches_source',
        reviewer_role: 'tax-reviewer',
        reviewed_by: 'reviewer-user-1',
      }],
    });

    await loadPersistedFederalReturnReadiness(client, ownerUserId, taxYear);

    expect(mocks.assessFederalReturnReadiness).toHaveBeenCalledWith(expect.objectContaining({
      phase45IndependentSourceReview: expect.objectContaining({
        loadStatus: 'loaded',
        linkedSourceCount: 1,
        currentComparisonCount: 1,
        currentMatchCount: 1,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }),
    }));
    const canonicalInput = mocks.buildCanonicalFederalReturnFacts.mock.calls[0]?.[0] as {
      readonly phase345: { readonly recordsByTable: Readonly<Record<string, readonly Record<string, unknown>[]>> };
    };
    expect(canonicalInput.phase345.recordsByTable.tax_businesses).toEqual([business]);
  });

  it('loads 2024 readiness under the exact 2024 profile and does not borrow later Schedule 1-A facts', async () => {
    mocks.resolveFederalFamilyStatusFromProfile.mockReturnValue({
      resolution: { status: 'resolved', filingStatus: 'single', dependents: [], blockers: [] },
      propagation: { status: 'supported', blockers: [] },
      facts: { taxYear: 2024, dependents: [] },
    });
    mocks.adaptTaxIntelligenceProfileToFederalFamilyFacts.mockReturnValue({ taxYear: 2024, dependents: [] });
    const { client, queries } = createPaginatedSupabaseDouble({});

    await loadPersistedFederalReturnReadiness(client, ownerUserId, 2024);

    expect(mocks.loadFullProfile).toHaveBeenCalledWith(client, ownerUserId, 2024);
    expect(mocks.loadPersistedPhase345FactSnapshot).toHaveBeenCalledWith(client, profileId, 2024);
    expect(mocks.loadPersistedReturnSourceArtifacts).toHaveBeenNthCalledWith(1, client, profileId, 2024, ownerUserId);
    expect(mocks.assessFederalReturnReadiness).toHaveBeenCalledWith(expect.objectContaining({ taxYear: 2024 }));
    expect(queries.some((query) => query.table === 'tax_form_8919_recipient_facts'
      && query.filters.some((filter) => filter.operator === 'eq' && filter.column === 'tax_year' && filter.value === 2024))).toBe(true);
    expect(queries.some((query) => query.table === 'tax_phase2_schedule1a_magi_facts'
      || query.table === 'tax_phase2_schedule1a_2026_magi_facts')).toBe(false);
  });
});
