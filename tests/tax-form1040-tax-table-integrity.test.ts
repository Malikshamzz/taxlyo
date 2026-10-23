import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import taxTable2024 from '@/engines/tax/accuracy/data/form-1040-tax-table-2024.json';
import taxTable2025 from '@/engines/tax/accuracy/data/form-1040-tax-table-2025.json';
import {
  FEDERAL_W2_2024_AUTHORITIES,
  FEDERAL_W2_2025_AUTHORITIES,
} from '@/engines/tax/accuracy/federal-w2-accuracy';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

const FORM_1040_TAX_TABLES = [taxTable2024, taxTable2025] as const;

describe('Form 1040 Tax Table source data integrity', () => {
  it.each([
    {
      taxYear: 2024,
      data: taxTable2024,
      authorities: FEDERAL_W2_2024_AUTHORITIES,
      dataPath: 'src/engines/tax/accuracy/data/form-1040-tax-table-2024.json',
      dataSha256: 'a9f331c6f2ace3672a970d05a611664055ad84d71504cd0bd321db19a241695d',
      authorityId: 'irs.form-1040-instructions.2024',
      knownRows: [
        [85_400, 85_450, 13_847, 9_787, 13_847, 12_153],
      ],
    },
    {
      taxYear: 2025,
      data: taxTable2025,
      authorities: FEDERAL_W2_2025_AUTHORITIES,
      dataPath: 'src/engines/tax/accuracy/data/form-1040-tax-table-2025.json',
      dataSha256: '11687637f52fbf88d7c13c21dcdcce0a8d223dfa4d41333a6fa2cb14c52ef02c',
      authorityId: 'irs.form-1040-instructions.2025',
      knownRows: [
        [84_250, 84_300, 13_455, 9_636, 13_455, 11_716],
      ],
    },
  ])('locks the full table and source snapshot for $taxYear', ({ data, authorities, dataPath, dataSha256, authorityId, knownRows }) => {
    const authority = authorities.find(({ id }) => id === authorityId);
    expect(authority, authorityId).toBeDefined();
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: authorityId,
      sourceEvidenceStatus: authority!.sourceEvidenceStatus,
      contentSha256: authority!.contentSha256,
      immutableSnapshotRef: authority!.immutableSnapshotRef,
    });

    const tablePath = resolve(process.cwd(), dataPath);
    expect(createHash('sha256').update(readFileSync(tablePath)).digest('hex')).toBe(dataSha256);
    expect(data.sourceSha256).toBe(authority!.contentSha256);
    expect(data.authorityId).toBe(authorityId);
    expect(data.rows).toHaveLength(2_062);
    expect(data.rows[0]).toEqual([0, 5, 0, 0, 0, 0]);
    expect(data.rows[1]).toEqual([5, 15, 1, 1, 1, 1]);
    expect(data.rows[2]).toEqual([15, 25, 2, 2, 2, 2]);
    expect(data.rows.at(-1)?.slice(0, 2)).toEqual([99_950, 100_000]);

    for (let index = 1; index < data.rows.length; index += 1) {
      expect(data.rows[index - 1]?.[1], `${data.taxYear} row ${index}`).toBe(data.rows[index]?.[0]);
    }
    for (const expectedRow of knownRows) {
      expect(data.rows).toContainEqual(expectedRow);
    }
  });

  it('keeps both qualifying-surviving-spouse tables bound to the IRS MFJ column', () => {
    for (const table of FORM_1040_TAX_TABLES) {
      expect(table.qualifyingSurvivingSpouseColumn).toBe('married_jointly');
      expect(table.columns).toEqual(['single', 'married_jointly', 'married_separately', 'head_of_household']);
    }
  });
});
