import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import ptcApplicableFigure2025 from '@/engines/tax/accuracy/data/ptc-applicable-figure-2025.json';
import { FEDERAL_CREDIT_AUTHORITIES } from '@/engines/tax/accuracy';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

const SOURCE_TABLE_SHA256 = '900fba49ae872caea09116b609cad31425cb2e93ca718f7bd25c14cee328eca0';

describe('2025 Premium Tax Credit applicable-figure table source integrity', () => {
  it('locks all 250 Table 2 entries to the retained IRS Form 8962 instructions', () => {
    const authority = FEDERAL_CREDIT_AUTHORITIES.find((item) => item.id === ptcApplicableFigure2025.sourceAuthorityId);
    expect(authority).toBeDefined();
    expect(authority!.sourceSnapshotSha256).toBe(ptcApplicableFigure2025.sourceSha256);
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: authority!.id,
      sourceEvidenceStatus: authority!.sourceSnapshotSha256 ? 'verified_snapshot' : 'unverified',
      contentSha256: authority!.sourceSnapshotSha256,
      immutableSnapshotRef: authority!.immutableSnapshotRef,
    });

    const tablePath = resolve(process.cwd(), 'src/engines/tax/accuracy/data/ptc-applicable-figure-2025.json');
    const digest = createHash('sha256').update(readFileSync(tablePath)).digest('hex');
    expect(digest).toBe(SOURCE_TABLE_SHA256);
    expect(ptcApplicableFigure2025).toMatchObject({
      taxYear: 2025,
      pdfPage: 11,
      percentageRange: [150, 399],
      percentageScale: 10_000,
      below150Figure: 0,
      atLeast400Figure: 850,
    });
    expect(ptcApplicableFigure2025.applicableFiguresTenThousandths).toHaveLength(250);
    expect(ptcApplicableFigure2025.applicableFiguresTenThousandths.every((figure) =>
      Number.isSafeInteger(figure) && figure >= 0 && figure <= 850,
    )).toBe(true);

    for (let percentage = 150; percentage <= 399; percentage += 1) {
      expect(ptcApplicableFigure2025.applicableFiguresTenThousandths[percentage - 150]).toBeGreaterThanOrEqual(0);
    }
  });

  it('matches published percentage entries and the 400% endpoints', () => {
    const examples = [
      [150, 0], [151, 4], [166, 64], [199, 196], [200, 200], [250, 400],
      [251, 404], [300, 600], [301, 603], [302, 605], [399, 848],
    ] as const;
    for (const [percentage, expectedTenThousandths] of examples) {
      expect(ptcApplicableFigure2025.applicableFiguresTenThousandths[percentage - 150]).toBe(expectedTenThousandths);
    }
    expect(ptcApplicableFigure2025.below150Figure).toBe(0);
    expect(ptcApplicableFigure2025.atLeast400Figure).toBe(850);
  });
});
