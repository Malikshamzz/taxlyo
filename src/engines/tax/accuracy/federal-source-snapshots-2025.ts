import type { TaxAuthorityCitation } from './types';

type RetainedSourceEvidence = Pick<
  TaxAuthorityCitation,
  'contentSha256' | 'immutableSnapshotRef' | 'sourceEvidenceStatus'
>;

/**
 * SHA-256 digests for retained IRS source files in
 * docs/accuracy-samples/source-snapshots/2025. These snapshots establish what
 * bytes were reviewed; they do not make a source sufficient authority or
 * approve any calculation rule.
 */
const RETAINED_2025_IRS_SOURCES: Readonly<Record<string, RetainedSourceEvidence>> = {
  'irs.schedule-c-instructions.2025': {
    contentSha256: 'b5536db91498a450572e37078d7d5ee8fdc400e385d4fee3a26c230a33e399b6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sc--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-se-instructions.2025': {
    contentSha256: 'ea9e3120706f9d5e21ce1c6cbec256b5e2e2bf02c44759773d9236462cf4d800',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sse--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-8959-instructions.2025': {
    contentSha256: '1d223be73b4bac959a00e9b55784297bafa73a986567987c083671abf687b68f',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8959--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-1040-instructions.2025': {
    contentSha256: '482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-8889-instructions.2025': {
    contentSha256: 'da6f2f588b06f3f44cc7177883ce6496dc1bb247d84bc068a79277822410cb0f',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8889--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.publication.560.2025': {
    contentSha256: '1f1f7abe9ba6ade003036a47b2baa6bddbeac82f81d2220abf9f704778d6809f',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p560--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-a-instructions.2025': {
    contentSha256: 'b0999b12d9dc4b13868501a9c1879011c00d2fc035f13a1391251d355a6242c8',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sca--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.pub.502.medical-expenses.2025': {
    contentSha256: '11801353ab959ee04dcadc1f799b6c0b87e1879680fe6f8511af3fa113690d25',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p502--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.pub.936.mortgage-interest.2025': {
    contentSha256: 'a4ef802b92ddd40ce2d00331b5012834dd274fd6ce74624586a1ea7dc31c32de',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p936--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.pub.501.standard-deduction.2025': {
    contentSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.pub.526.charitable-contributions.2025': {
    contentSha256: '607011d9065a39b2fa3e08eda90c6313c581c2d4515f00fc23b0ae0a145435ae',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p526--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.pub.547.casualty-losses.2025': {
    contentSha256: '1389cd83618e75eb8294190fef200af688d876e6bcd850409e274dba00bd73d8',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p547--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form.4952.investment-interest.2025': {
    contentSha256: '5113c1669c7ca4ab49b3e6322c675e14f53d6053b49e59fea27677dbc210df03',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f4952--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.pub.550.investment-income.2025': {
    contentSha256: '83552968a07e63d1c81e5b4f311fc0e54728b5ff9654b5a0d2ba6292c5574317',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p550--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-1-a.additional-deductions.2025': {
    contentSha256: '64f97b38ff4218e2f188fd55a8aab7043556687487c82bbefe0b6dd1a956ecd4',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040s1a--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
};

export function attachRetainedFederal2025SourceSnapshot(
  authority: TaxAuthorityCitation,
): TaxAuthorityCitation {
  const retained = RETAINED_2025_IRS_SOURCES[authority.id];
  if (!retained) return authority;

  return {
    ...authority,
    ...retained,
    retrievedAt: '2026-10-05',
  };
}
