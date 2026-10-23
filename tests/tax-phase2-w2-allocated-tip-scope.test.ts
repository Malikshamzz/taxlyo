import { describe, expect, it } from 'vitest';
import { assessFederalW2AllocatedTipScope } from '@/engines/tax/accuracy/federal-w2-allocated-tip-scope';
import { FEDERAL_W2_2025_AUTHORITIES } from '@/engines/tax/accuracy/federal-w2-accuracy';
import { FEDERAL_SCHEDULE_C_2025_AUTHORITIES } from '@/engines/tax/accuracy/federal-schedule-c-accuracy';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

describe('Phase 2 W-2 box 8 allocated-tip scope', () => {
  it('requires an explicit zero when box 8 is blank or zero', () => {
    expect(assessFederalW2AllocatedTipScope([{ box8AllocatedTipsCents: 0 }])).toMatchObject({
      unresolvedRecordCount: 0,
      invalidRecordCount: 0,
      allocatedTipRecordCount: 0,
      blockers: [],
    });
    expect(assessFederalW2AllocatedTipScope([{ box8AllocatedTipsCents: null }]).blockers).toEqual([
      expect.stringContaining('box 8 allocated-tip status is unresolved'),
    ]);
    expect(assessFederalW2AllocatedTipScope([{}]).unresolvedRecordCount).toBe(1);
  });

  it('blocks nonzero box 8 until the supported-year Form 4137 fact contract is complete', () => {
    const assessment = assessFederalW2AllocatedTipScope([
      { box8AllocatedTipsCents: 125_000 },
      { box8AllocatedTipsCents: '0' },
    ]);

    expect(assessment).toMatchObject({
      unresolvedRecordCount: 0,
      invalidRecordCount: 0,
      allocatedTipRecordCount: 1,
    });
    expect(assessment.blockers.join(' ')).toContain('Complete the supported tax-year Form 4137 fact contract');
    expect(assessment.blockers.join(' ')).toContain('adequate-record review before a W-2 result is permitted');
    expect(JSON.stringify(assessment)).not.toContain('125000');
    expect(assessFederalW2AllocatedTipScope([{ box8AllocatedTipsCents: 125_000 }], true).blockers).toEqual([]);
  });

  it('blocks malformed or unsafe persisted amounts without interpreting them as zero', () => {
    const assessment = assessFederalW2AllocatedTipScope([
      { box8AllocatedTipsCents: '-1' },
      { box8AllocatedTipsCents: Number.MAX_SAFE_INTEGER + 1 },
    ]);
    expect(assessment.invalidRecordCount).toBe(2);
    expect(assessment.blockers).toEqual([
      expect.stringContaining('amount is invalid'),
    ]);
  });

  it('uses retained IRS W-2 and Form 4137 source bytes for the 2025 allocated-tip boundary', () => {
    const authorities = [
      ...FEDERAL_W2_2025_AUTHORITIES,
      ...FEDERAL_SCHEDULE_C_2025_AUTHORITIES,
    ];
    for (const id of ['irs.w2-w3-instructions.2025', 'irs.form-4137.2025']) {
      const authority = authorities.find((candidate) => candidate.id === id);
      expect(authority, id).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }
  });
});
