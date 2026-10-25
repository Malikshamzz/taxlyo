import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { assessPersistedSchedule1ATipCandidateReadiness } from '@/services/tax-engine/persisted-phase2-schedule1a-tip-candidate-service';

const repoRoot = path.resolve(__dirname, '..');
const w2Route = readFileSync(path.join(repoRoot, 'src', 'app', 'api', 'tax-accuracy', 'federal-w2', 'route.ts'), 'utf8');
const workspace = readFileSync(path.join(repoRoot, 'src', 'features', 'dashboard', 'components', 'phase2-w2-record-workspace.tsx'), 'utf8');

vi.mock('server-only', () => ({}));

const taxProfileId = '00000000-0000-4000-8000-000000000101';
const w2RecordId = '00000000-0000-4000-8000-000000000201';
const sourceArtifactId = '00000000-0000-4000-8000-000000000301';
const requiredFields = [
  'employer_name',
  'employer_ein',
  'box12_code_tp_tips_cents',
  'box14b_tipped_occupation_codes',
] as const;

function record(input: {
  readonly id?: string;
  readonly ein?: string | null;
  readonly box7Tips?: number | string;
  readonly box12Tips?: number | string | null;
  readonly occupationCodes?: readonly string[] | null;
} = {}) {
  return {
    id: input.id ?? w2RecordId,
    tax_profile_id: taxProfileId,
    employer_id: 'local-employer-1',
    employer_name: 'Harbor House Hotel LLC',
    employer_ein: input.ein === undefined ? '123456789' : input.ein,
    recipient: 'primary' as const,
    reporting_status: 'original' as const,
    corrects_w2_id: null,
    box7_social_security_tips_cents: input.box7Tips ?? 100_000,
    box12_code_tp_tips_cents: input.box12Tips === undefined ? 100_000 : input.box12Tips,
    box14b_tipped_occupation_codes: input.occupationCodes === undefined ? ['101'] : input.occupationCodes,
  };
}

function reviewSnapshot(input: {
  readonly linkedW2Artifacts?: readonly { readonly w2RecordId: string; readonly sourceArtifactId: string }[];
  readonly currentMatchingReviews?: readonly {
    readonly w2RecordId: string;
    readonly sourceArtifactId: string;
    readonly sourceField: string;
    readonly reviewId: string;
  }[];
  readonly loadStatus?: 'loaded' | 'unavailable';
} = {}) {
  return {
    summary: {
      loadStatus: input.loadStatus ?? 'loaded',
      blockers: input.loadStatus === 'unavailable' ? ['W-2 review history could not be loaded.'] : [],
    } as const,
    linkedW2Artifacts: input.linkedW2Artifacts ?? [{ w2RecordId: w2RecordId, sourceArtifactId }],
    currentMatchingReviews: input.currentMatchingReviews ?? requiredFields.map((sourceField, index) => ({
      w2RecordId,
      sourceArtifactId,
      sourceField,
      reviewId: `review-${index + 1}`,
    })),
  };
}

describe('persisted 2026 Schedule 1-A employee-tip candidate readiness', () => {
  it('connects persisted revalidation to the owner-authenticated W-2 endpoint and workspace', () => {
    expect(w2Route).toContain('loadPersistedSchedule1ATipCandidateReadiness');
    expect(w2Route).toContain('payload.taxYear === 2026');
    expect(w2Route).toContain('schedule1ATipCandidateReadiness');
    expect(workspace).toContain('Draft Schedule 1-A employee-tip candidate: needs review');
    expect(workspace).toContain('Current W-2 source comparisons:');
    expect(workspace).toContain('No Schedule 1-A lines or tax outputs are calculated.');
  });

  it('revalidates all four current W-2 source comparisons but keeps the candidate blocked', () => {
    const readiness = assessPersistedSchedule1ATipCandidateReadiness({
      taxProfileId,
      taxYear: 2026,
      w2Records: [record()],
      reviewSnapshot: reviewSnapshot(),
    });

    expect(readiness).toMatchObject({
      taxYear: 2026,
      status: 'needs_review',
      calculationPermitted: false,
      verifiedFactCount: 0,
      candidateLines: [],
      sourceReviewCoverage: {
        status: 'loaded',
        w2RecordCount: 1,
        requiredCurrentMatchCount: 4,
        currentMatchingCount: 4,
      },
    });
    expect(readiness.blockers).toEqual(expect.arrayContaining([
      expect.stringContaining('No 2026 Schedule 1-A Part I MAGI amounts have been reported'),
      expect.stringContaining('All four 2026 Schedule 1-A Part I MAGI fields require current'),
      expect.stringContaining('2026 Form 4137 qualified-tip source comparisons could not be securely loaded'),
      expect.stringContaining('A Form 4137 source match checks the reported qualified subset included in line 1(c)'),
      expect.stringContaining('No independently adjudicated qualified-tip eligibility record'),
      expect.stringContaining('No source-reviewed qualified business-tip worksheet'),
      expect.stringContaining('full Form 1040 reconciliation'),
    ]));
  });

  it('does not use stale, conflict, missing, or differently linked reviews as current matches', () => {
    const readiness = assessPersistedSchedule1ATipCandidateReadiness({
      taxProfileId,
      taxYear: 2026,
      w2Records: [record()],
      reviewSnapshot: reviewSnapshot({
        currentMatchingReviews: [
          { w2RecordId, sourceArtifactId, sourceField: 'employer_name', reviewId: 'name-current' },
          { w2RecordId, sourceArtifactId: 'other-artifact', sourceField: 'employer_ein', reviewId: 'ein-wrong-source' },
          { w2RecordId, sourceArtifactId, sourceField: 'box12_code_tp_tips_cents', reviewId: 'tp-current' },
        ],
      }),
    });

    expect(readiness.sourceReviewCoverage).toMatchObject({
      requiredCurrentMatchCount: 4,
      currentMatchingCount: 2,
      records: [{
        currentFields: ['employer_name', 'box12_code_tp_tips_cents'],
        missingFields: ['employer_ein', 'box14b_tipped_occupation_codes'],
      }],
    });
    expect(readiness.candidateLines).toEqual([]);
  });

  it('keeps complete reported 2026 MAGI facts blocked until independent field review and return reconciliation', () => {
    const readiness = assessPersistedSchedule1ATipCandidateReadiness({
      taxProfileId,
      taxYear: 2026,
      w2Records: [record()],
      reviewSnapshot: reviewSnapshot(),
      schedule1AMagiFacts: {
        status: 'reported_needs_review',
        currentLinkedSourceCount: 1,
        unresolvedFields: [],
        independentFieldComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        completeCurrentMatchSet: false,
      },
    });

    expect(readiness.schedule1AMagiFacts).toMatchObject({
      status: 'reported_needs_review',
      currentLinkedSourceCount: 1,
      unresolvedFields: [],
      independentFieldComparisonCount: 0,
      currentMatchCount: 0,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      staleComparisonCount: 0,
      completeCurrentMatchSet: false,
    });
    expect(readiness.blockers).toEqual(expect.arrayContaining([
      expect.stringContaining('All four 2026 Schedule 1-A Part I MAGI fields require current'),
      expect.stringContaining('full Form 1040 reconciliation'),
    ]));
    expect(readiness.candidateLines).toEqual([]);
    expect(readiness.calculationPermitted).toBe(false);
  });

  it('blocks unresolved box values, duplicate source links, and repeated EIN employer rows', () => {
    const unresolved = assessPersistedSchedule1ATipCandidateReadiness({
      taxProfileId,
      taxYear: 2026,
      w2Records: [record({ box12Tips: null, occupationCodes: null })],
      reviewSnapshot: reviewSnapshot({ linkedW2Artifacts: [] }),
    });
    expect(unresolved.blockers.join(' ')).toContain('box 12 code TP must be an explicitly reported source amount');
    expect(unresolved.blockers.join(' ')).toContain('box 14b must be explicitly source-reviewed');
    expect(unresolved.blockers.join(' ')).toContain('A valid linked private Form W-2 document is required');

    const duplicateEin = assessPersistedSchedule1ATipCandidateReadiness({
      taxProfileId,
      taxYear: 2026,
      w2Records: [record(), record({ id: '00000000-0000-4000-8000-000000000202' })],
      reviewSnapshot: reviewSnapshot(),
    });
    expect(duplicateEin.blockers.join(' ')).toContain('same employer EIN');
    expect(duplicateEin.candidateLines).toEqual([]);
  });

  it('fails closed if review history is unavailable and does not carry 2026 review into 2025', () => {
    const unavailable = assessPersistedSchedule1ATipCandidateReadiness({
      taxProfileId,
      taxYear: 2026,
      w2Records: [record()],
      reviewSnapshot: reviewSnapshot({ loadStatus: 'unavailable' }),
    });
    expect(unavailable.sourceReviewCoverage.status).toBe('unavailable');
    expect(unavailable.candidateLines).toEqual([]);
    expect(unavailable.blockers).toContain('Current owner-, year-, document-, and W-2-bound source comparisons could not be securely revalidated.');

    const priorYear = assessPersistedSchedule1ATipCandidateReadiness({
      taxProfileId,
      taxYear: 2025,
      w2Records: [record()],
      reviewSnapshot: reviewSnapshot(),
    });
    expect(priorYear.taxYear).toBe(2025);
    expect(priorYear.blockers).toContain('The employee-tip candidate review is specific to the separate 2026 draft Schedule 1-A package; 2024 and 2025 support cannot be inferred from it.');
    expect(priorYear.candidateLines).toEqual([]);
  });
});
