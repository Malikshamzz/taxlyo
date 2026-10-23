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
  'irs.notice.2025-69': {
    contentSha256: 'e405c12d18c8a23524fbc822b61ec32e7885ace7caf01c433d6dbd9a42c8caef',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/n-25-69.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-8959.2025': {
    contentSha256: '13e64004948331d2b708c80b1b664bf69675028edd0b84f2de6e3ca9afaa996d',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f8959--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-1099-misc-nec-instructions.2025': {
    contentSha256: '372a0f683aa10650889d4ddcbe96b33bc0998ab31fdbf6e36d2262e3f1542dce',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1099mec--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.general-information-return-instructions.2025': {
    contentSha256: '2d7a099cc478c328bed26aa2fcd36854da4c4e8c8d869d0f01ab99def274af42',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1099gi--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-c-instructions.2025': {
    contentSha256: 'b5536db91498a450572e37078d7d5ee8fdc400e385d4fee3a26c230a33e399b6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sc--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-c-form.2025': {
    contentSha256: 'ddf401dbe060467d39f90ad2abf645df1de31512821a150dc68a3882bbf19716',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040sc--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-f-instructions.2025': {
    contentSha256: '857bfefc9895a944b2f0094f229a59ab49e8a7395b9fad18ce85387a2e65ece2',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sf--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-f-form.2025': {
    contentSha256: 'c6f7f19e1a4f5729515b2ac4604a06e0c2215043fdf94ad0f914f76396d7ec09',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040sf--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-1099-misc.2025': {
    contentSha256: 'a56d3bc3b224eb38ab4b85c793beed7eeafa4efa278a4833ac53918f746340be',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1099msc--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-4562-instructions.2025': {
    contentSha256: '5c1c95b78d557130f2afa0bd192bef352ef65e42ae6210fbc457f1c7ff086020',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i4562--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-se-instructions.2025': {
    contentSha256: 'ea9e3120706f9d5e21ce1c6cbec256b5e2e2bf02c44759773d9236462cf4d800',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sse--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.schedule-se-form.2025': {
    contentSha256: '05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040sse--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-4137.2025': {
    contentSha256: 'f2f7a8220e10c98e1aa0fee4bdb83a8ece8c2c97449208b2a8f9be0189bcb438',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f4137--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-8919.2025': {
    contentSha256: '84102b12172602529533516ffe3b557794fb1b7453e97f9427a4d3e557f4003e',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f8919--2025.pdf',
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
  'irs.schedule-d-instructions.2025': {
    contentSha256: '650643a686378b7573e4f4476ee4e7c9f9bab1384314dca32dc336f7b2276002',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sd--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.w2-w3-instructions.2025': {
    contentSha256: 'bfecbc99720cc8fbedb50f6e698ac1f6fa758dbfa5df775715446b7cc30bae2b',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/iw2w3--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.form-8889-instructions.2025': {
    contentSha256: 'da6f2f588b06f3f44cc7177883ce6496dc1bb247d84bc068a79277822410cb0f',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8889--2025.pdf',
    sourceEvidenceStatus: 'verified_snapshot',
  },
  'irs.rev-proc.2024-40.2025-adjustments': {
    contentSha256: 'fdf2fd0c5cdc2ac067bb3cf2de99c7f637e10e6db7c84f157479b02ceac4f304',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/irb24-45.pdf',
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
  'irs.pub-501.2025.qualifying-child-residency': {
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

const RETAINED_SOURCE_RETRIEVAL_DATES: Readonly<Record<string, string>> = {
  'irs.notice.2025-69': '2026-10-08',
  'irs.form-8959.2025': '2026-10-08',
  'irs.pub-501.2025.qualifying-child-residency': '2026-10-08',
  'irs.schedule-f-form.2025': '2026-10-08',
  'irs.schedule-f-instructions.2025': '2026-10-08',
  'irs.form-4137.2025': '2026-10-08',
  'irs.form-8919.2025': '2026-10-08',
  'irs.schedule-se-form.2025': '2026-10-08',
  'irs.w2-w3-instructions.2025': '2026-10-08',
  'irs.form-1099-misc-nec-instructions.2025': '2026-10-06',
  'irs.general-information-return-instructions.2025': '2026-10-06',
};

export function attachRetainedFederal2025SourceSnapshot(
  authority: TaxAuthorityCitation,
): TaxAuthorityCitation {
  const retained = RETAINED_2025_IRS_SOURCES[authority.id];
  if (!retained) return authority;

  return {
    ...authority,
    ...retained,
    retrievedAt: RETAINED_SOURCE_RETRIEVAL_DATES[authority.id] ?? '2026-10-05',
  };
}
