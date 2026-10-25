import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import eitcTable2025 from '@/engines/tax/accuracy/data/eitc-table-2025.json';
import {
  FEDERAL_CREDIT_AUTHORITIES,
  lookupFederalEitcCreditFrom2025TableCents,
} from '@/engines/tax/accuracy';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

const SOURCE_TABLE_SHA256 = 'bb15d8b31f8dc1c249cbcbb98889e30609ac15cceea1f0e6073d3a12dcb4e8d9';
const PHASEOUT_END_CENTS = [
  { other: 1_910_400, married_jointly: 2_621_400 },
  { other: 5_043_400, married_jointly: 5_755_400 },
  { other: 5_731_000, married_jointly: 6_443_000 },
  { other: 6_155_500, married_jointly: 6_867_500 },
] as const;
const SOURCE_FOOTNOTE_CELL_LOCKS = [
  { incomeBandStartDollars: 19_100, children: 0, filingGroup: 'other', creditDollars: 0, sourceNote: '2025 Instructions p. 52: no qualifying child, $19,100–$19,104 yields $0' },
  { incomeBandStartDollars: 26_200, children: 0, filingGroup: 'married_jointly', creditDollars: 1, sourceNote: '2025 Instructions p. 53: no qualifying child, $26,200–$26,214 yields $1' },
  { incomeBandStartDollars: 50_400, children: 1, filingGroup: 'other', creditDollars: 3, sourceNote: '2025 Instructions p. 57: one qualifying child, $50,400–$50,434 yields $3' },
  { incomeBandStartDollars: 57_300, children: 2, filingGroup: 'other', creditDollars: 1, sourceNote: '2025 Instructions p. 58: two qualifying children, $57,300–$57,310 yields $1' },
  { incomeBandStartDollars: 57_550, children: 1, filingGroup: 'married_jointly', creditDollars: 0, sourceNote: '2025 Instructions p. 58: joint return with one qualifying child, $57,550–$57,554 yields $0' },
  { incomeBandStartDollars: 61_550, children: 3, filingGroup: 'other', creditDollars: 1, sourceNote: '2025 Instructions p. 58: three qualifying children, $61,550–$61,555 yields $1' },
  { incomeBandStartDollars: 64_400, children: 2, filingGroup: 'married_jointly', creditDollars: 3, sourceNote: '2025 Instructions p. 59: joint return with two qualifying children, $64,400–$64,430 yields $3' },
  { incomeBandStartDollars: 68_650, children: 3, filingGroup: 'married_jointly', creditDollars: 3, sourceNote: '2025 Instructions p. 60: joint return with three qualifying children, $68,650–$68,675 yields $3' },
] as const;

describe('2025 EITC table source integrity', () => {
  it('locks normalized lookup data to the retained 2025 IRS instructions snapshot', () => {
    const authority = FEDERAL_CREDIT_AUTHORITIES.find((item) => item.id === eitcTable2025.sourceAuthorityId);
    expect(authority).toBeDefined();
    expect(authority!.sourceSnapshotSha256).toBe(eitcTable2025.sourceSha256);
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: authority!.id,
      sourceEvidenceStatus: authority!.sourceSnapshotSha256 ? 'verified_snapshot' : 'unverified',
      contentSha256: authority!.sourceSnapshotSha256,
      immutableSnapshotRef: authority!.immutableSnapshotRef,
    });

    const tablePath = resolve(process.cwd(), 'src/engines/tax/accuracy/data/eitc-table-2025.json');
    const digest = createHash('sha256').update(readFileSync(tablePath)).digest('hex');
    expect(digest).toBe(SOURCE_TABLE_SHA256);
    expect(eitcTable2025).toMatchObject({
      taxYear: 2025,
      pdfPages: [49, 60],
      incomeBandWidthDollars: 50,
      specialCellFootnotesResolved: 8,
    });
    expect(eitcTable2025.creditsDollars).toHaveLength(1_374);
    expect(eitcTable2025.creditsDollars.every((row) => row.length === 8
      && row.every((amount) => Number.isSafeInteger(amount) && amount >= 0))).toBe(true);
  });

  it('matches every published EIC table band and all eight filing/child columns', () => {
    for (let rowIndex = 0; rowIndex < eitcTable2025.creditsDollars.length; rowIndex += 1) {
      const lowerDollars = rowIndex === 0 ? 1 : rowIndex * 50;
      const amountCents = lowerDollars * 100;
      for (let column = 0; column < 8; column += 1) {
        const children = (column % 4) as 0 | 1 | 2 | 3;
        const filingGroup = column < 4 ? 'other' : 'married_jointly';
        const endpointCents = PHASEOUT_END_CENTS[children][filingGroup];
        const publishedDollars = eitcTable2025.creditsDollars[rowIndex][column];
        const expectedCents = amountCents >= endpointCents ? 0 : publishedDollars * 100;
        expect(lookupFederalEitcCreditFrom2025TableCents(amountCents, children, filingGroup))
          .toBe(expectedCents);

        if (rowIndex < eitcTable2025.creditsDollars.length - 1) {
          const nextBandStartCents = (rowIndex + 1) * 5_000;
          const oneCentBelowRoundedBand = nextBandStartCents - 51;
          expect(lookupFederalEitcCreditFrom2025TableCents(oneCentBelowRoundedBand, children, filingGroup))
            .toBe(oneCentBelowRoundedBand >= endpointCents ? 0 : publishedDollars * 100);
          expect(lookupFederalEitcCreditFrom2025TableCents(nextBandStartCents - 50, children, filingGroup))
            .toBe(nextBandStartCents - 50 >= endpointCents
              ? 0
              : eitcTable2025.creditsDollars[rowIndex + 1][column] * 100);
        }
      }
    }
  }, 15_000);

  it('rounds to whole dollars before selecting the $50 table band', () => {
    const belowBand = eitcTable2025.creditsDollars[0][1] * 100;
    const atBand = eitcTable2025.creditsDollars[1][1] * 100;
    expect(lookupFederalEitcCreditFrom2025TableCents(4_949, 1, 'other')).toBe(belowBand);
    expect(lookupFederalEitcCreditFrom2025TableCents(4_950, 1, 'other')).toBe(atBand);
    expect(lookupFederalEitcCreditFrom2025TableCents(5_000, 1, 'other')).toBe(atBand);
  });

  it.each(SOURCE_FOOTNOTE_CELL_LOCKS)('matches the published EITC footnote amount: $sourceNote', ({
    incomeBandStartDollars,
    children,
    filingGroup,
    creditDollars,
  }) => {
    const rowIndex = incomeBandStartDollars / 50;
    const columnIndex = filingGroup === 'married_jointly' ? children + 4 : children;

    expect(eitcTable2025.creditsDollars[rowIndex]?.[columnIndex]).toBe(creditDollars);
    expect(lookupFederalEitcCreditFrom2025TableCents(incomeBandStartDollars * 100, children, filingGroup))
      .toBe(creditDollars * 100);
  });

  it('does not extend source footnote amounts past the exact phaseout endpoint', () => {
    const finalMfjThreeChildBand = lookupFederalEitcCreditFrom2025TableCents(6_867_449, 3, 'married_jointly');
    const atMfjThreeChildEndpoint = lookupFederalEitcCreditFrom2025TableCents(6_867_450, 3, 'married_jointly');
    expect(finalMfjThreeChildBand).toBe(300);
    expect(atMfjThreeChildEndpoint).toBe(0);
  });
});
