#!/usr/bin/env node

/**
 * Rebuilds the compact Form 1040 Tax Table data files from the retained IRS
 * instruction PDFs. Requires Poppler's `pdftotext` on PATH. The PDFs are the
 * immutable source artifacts referenced in each generated JSON file.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const sources = [
  {
    taxYear: 2024,
    firstPage: 64,
    lastPage: 75,
    authorityId: 'irs.form-1040-instructions.2024',
    pdf: 'docs/accuracy-samples/source-snapshots/2024/i1040gi--2024.pdf',
    sourceSha256: '0ae53ed5020d69e6571d40cd7955b7735f44a28df483626d128628d2810e93d4',
    output: 'src/engines/tax/accuracy/data/form-1040-tax-table-2024.json',
  },
  {
    taxYear: 2025,
    firstPage: 68,
    lastPage: 79,
    authorityId: 'irs.form-1040-instructions.2025',
    pdf: 'docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf',
    sourceSha256: '482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a',
    output: 'src/engines/tax/accuracy/data/form-1040-tax-table-2025.json',
  },
];

const amount = String.raw`\d{1,3}(?:,\d{3})*`;
const rowPattern = new RegExp(
  String.raw`(${amount})[ \t]+(${amount})[ \t]+(${amount})[ \t]+(${amount})[ \t]+(${amount})[ \t]+(${amount})`,
  'g',
);

for (const source of sources) {
  const pdfPath = resolve(root, source.pdf);
  const actualSourceSha256 = createHash('sha256').update(readFileSync(pdfPath)).digest('hex');
  if (actualSourceSha256 !== source.sourceSha256) {
    throw new Error(`${source.pdf} SHA-256 does not match its verified authority record.`);
  }

  const extracted = execFileSync('pdftotext', [
    '-layout', '-f', String(source.firstPage), '-l', String(source.lastPage), pdfPath, '-',
  ], { encoding: 'utf8' });
  const rowsByRange = new Map();
  for (const line of extracted.split(/\r?\n/)) {
    for (const match of line.matchAll(rowPattern)) {
      const [atLeast, lessThan, single, joint, separate, head] = match.slice(1).map((value) => Number(value.replaceAll(',', '')));
      if (atLeast >= 100_000 || lessThan > 100_000 || atLeast >= lessThan) continue;
      rowsByRange.set(`${atLeast}:${lessThan}`, [atLeast, lessThan, single, joint, separate, head]);
    }
  }

  // In both retained PDFs, Poppler positions the first two tax-value columns
  // for the $5-$15 and $15-$25 rows on separate vertical lines. Lock these
  // visible source values explicitly, then validate every interval is present.
  rowsByRange.set('5:15', [5, 15, 1, 1, 1, 1]);
  rowsByRange.set('15:25', [15, 25, 2, 2, 2, 2]);

  const rows = [...rowsByRange.values()].sort((left, right) => left[0] - right[0]);
  if (rows.length !== 2_062) {
    throw new Error(`Expected 2,062 ${source.taxYear} tax-table rows but extracted ${rows.length}.`);
  }
  for (let index = 1; index < rows.length; index += 1) {
    if (rows[index - 1][1] !== rows[index][0]) {
      throw new Error(`${source.taxYear} tax-table gap or overlap at row ${index}.`);
    }
  }
  if (rows[0][0] !== 0 || rows.at(-1)[1] !== 100_000) {
    throw new Error(`${source.taxYear} tax table does not cover $0 through $100,000.`);
  }

  const artifact = {
    schemaVersion: '1.0',
    taxYear: source.taxYear,
    authorityId: source.authorityId,
    sourceSnapshot: source.pdf,
    sourceSha256: source.sourceSha256,
    columns: ['single', 'married_jointly', 'married_separately', 'head_of_household'],
    qualifyingSurvivingSpouseColumn: 'married_jointly',
    rows,
  };
  writeFileSync(resolve(root, source.output), `${JSON.stringify(artifact)}\n`);
  process.stdout.write(`${source.taxYear}: wrote ${rows.length} rows to ${source.output}\n`);
}
