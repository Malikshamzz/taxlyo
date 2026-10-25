import { SUPPORTED_FEDERAL_TAX_YEARS } from '@/data/tax';
import { createDeterministicFingerprint, deepFreeze } from './integrity';
import type {
  TaxAccuracyAuthority,
  TaxRuleDefinition,
  TaxRuleRegistryQuery,
} from './types';

const FEDERAL_JURISDICTION = { country: 'US' } as const;

const INFLATION_AUTHORITIES: Record<number, Omit<TaxAccuracyAuthority, 'id'>> = {
  2024: {
    kind: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2023-34, 2024 inflation adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/irb/2023-48_IRB',
    locator: 'Section 3, tax rate tables and standard deduction amounts',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Rev. Proc. 2023-34',
    publishedAt: '2023-11-09',
    retrievedAt: '2026-08-08',
  },
  2025: {
    kind: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2024-40, 2025 inflation adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/irb/2024-45_IRB',
    locator: 'Section 3, tax rate tables and standard deduction amounts',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Rev. Proc. 2024-40',
    publishedAt: '2024-10-22',
    retrievedAt: '2026-08-08',
  },
  2026: {
    kind: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2025-32, 2026 inflation adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/irb/2025-45_IRB',
    locator: 'Section 3, tax rate tables and standard deduction amounts',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Rev. Proc. 2025-32',
    publishedAt: '2025-10-09',
    retrievedAt: '2026-08-08',
  },
};

const STATUTORY_AUTHORITIES: readonly TaxAccuracyAuthority[] = [
  {
    id: 'usc.26.61.gross-income',
    kind: 'statute',
    title: '26 U.S.C. § 61, Gross income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section61&num=0&edition=prelim',
    locator: '26 U.S.C. § 61(a)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.62.adjusted-gross-income',
    kind: 'statute',
    title: '26 U.S.C. § 62, Adjusted gross income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section62&num=0&edition=prelim',
    locator: '26 U.S.C. § 62(a)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.63.taxable-income',
    kind: 'statute',
    title: '26 U.S.C. § 63, Taxable income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section63&num=0&edition=prelim',
    locator: '26 U.S.C. § 63(a) and § 63(c)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.7703.marital-status',
    kind: 'statute',
    title: '26 U.S.C. § 7703, Determination of marital status',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section7703&num=0&edition=prelim',
    locator: '26 U.S.C. § 7703(a)–(b)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.2.filing-status-special-rules',
    kind: 'statute',
    title: '26 U.S.C. § 2, Definitions and special rules',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section2&num=0&edition=prelim',
    locator: '26 U.S.C. § 2(a)–(b)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'usc.26.152.dependents',
    kind: 'statute',
    title: '26 U.S.C. § 152, Dependent defined',
    canonicalUrl: 'https://uscode.house.gov/us/usc/119-121/t26/s152/',
    locator: '26 U.S.C. § 152(a), (c), (d), and (e); § 152(c)(1)(B) and (f)(6)(A)–(D) missing-child residence and comparable qualifying-relative treatment, including duration limits; § 152(c)(3)(A)–(B) qualifying-child age requirements',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: '26 U.S.C. § 152, U.S. Code current through Public Law 119-121 (October 9, 2026)',
    publishedAt: '2026-10-09',
    retrievedAt: '2026-10-23',
    sourceSnapshotSha256: '55a996355da7269d4a8792d139e1461fa758d268910669067144621322c8282a',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-152-119-121.html',
  },
  {
    id: 'usc.26.63.additional-standard-deduction',
    kind: 'statute',
    title: '26 U.S.C. § 63, Taxable income defined',
    canonicalUrl: 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section63&num=0&edition=prelim',
    locator: '26 U.S.C. § 63(f)',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'U.S. Code current codification',
    retrievedAt: '2026-08-08',
  },
  {
    id: 'irs.pub.501.filing-status-dependents',
    kind: 'irs_publication',
    title: 'Publication 501, Dependents, Standard Deduction, and Filing Information',
    canonicalUrl: 'https://www.irs.gov/publications/p501',
    locator: 'Dependents: qualifying-child age test, including January 1 birthday age convention; January 1 birthday examples for ages 19 and 24; filing status; age 65 standard deduction',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Publication 501 (2025)',
    publishedAt: '2025-12-31',
    retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.pub.554.enhanced-senior-deduction',
    kind: 'irs_publication',
    title: 'Publication 554, Tax Guide for Seniors',
    canonicalUrl: 'https://www.irs.gov/publications/p554',
    locator: 'Enhanced Deduction for Seniors',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Publication 554 (2025)',
    retrievedAt: '2026-08-09',
  },
  {
    id: 'irs.schedule-1-a.2025.enhanced-senior-deduction',
    kind: 'irs_instruction',
    title: 'Schedule 1-A (Form 1040), Additional Deductions',
    canonicalUrl: 'https://www.irs.gov/pub/irs-pdf/f1040s1a.pdf',
    locator: 'Part V, lines 31 through 37',
    jurisdiction: FEDERAL_JURISDICTION,
    sourceVersion: 'Schedule 1-A (Form 1040) 2025',
    retrievedAt: '2026-08-09',
  },
] as const;

const FILING_STATUS_SOURCE_SNAPSHOTS: readonly TaxAccuracyAuthority[] = deepFreeze([
  {
    id: 'usc.26.2.filing-status-special-rules-2026', kind: 'statute', title: '26 U.S.C. § 2, Definitions and special rules, 2026 codification',
    canonicalUrl: 'https://uscode.house.gov/us/usc/119-121/t26/s2/', locator: '26 U.S.C. § 2(a)–(b), surviving-spouse and head-of-household relationship, residency, marital-status, and household-cost requirements',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '26 U.S.C. § 2, U.S. Code current through Public Law 119-121 (October 9, 2026)', publishedAt: '2026-10-09', retrievedAt: '2026-10-23',
    sourceSnapshotSha256: '60634bdfbb11974312259f66b53c576746e413fd3e095cf5d2005991837f864d', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-2-119-121.html',
  },
  {
    id: 'usc.26.7703.marital-status-2026', kind: 'statute', title: '26 U.S.C. § 7703, Determination of marital status, 2026 codification',
    canonicalUrl: 'https://uscode.house.gov/us/usc/119-121/t26/s7703/', locator: '26 U.S.C. § 7703(a)–(b), marital status at year-end and certain married individuals living apart',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: '26 U.S.C. § 7703, U.S. Code current through Public Law 119-121 (October 9, 2026)', publishedAt: '2026-10-09', retrievedAt: '2026-10-23',
    sourceSnapshotSha256: '3516483ea5d17663dc8d2e685bb54ba87e14d60e3a73f024a14d63c85f33444b', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/uscode-26-7703-119-121.html',
  },
  {
    id: 'irs.reg-137604-07.proposed-qualifying-child-rules', kind: 'proposed_regulation', title: 'REG-137604-07, Definition of Dependent (proposed regulations)',
    canonicalUrl: 'https://www.irs.gov/irb/2017-07_IRB', locator: 'Proposed 26 C.F.R. §§ 1.152-2(c), 1.152-4(c)(1)–(3), (d)(1)–(2), and (e)(1)–(4); qualifying-child abode, infant hospital stay, temporary absences, birth/death and adoption/placement periods, including the qualifying-child post-placement window, and kidnapped-child rules. The proposal states that taxpayers may choose to apply these proposed regulations in any open taxable year; it is not a final regulation.',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'REG-137604-07, proposed 26 C.F.R. §§ 1.152-2 and 1.152-4, 82 FR 6370 (January 19, 2017); not finalized', publishedAt: '2017-01-19', retrievedAt: '2026-10-24',
    sourceSnapshotSha256: '7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/irb17-07.pdf',
  },
  {
    id: 'irs.form-1040-instructions.2024', kind: 'irs_instruction', title: '2024 Instructions for Form 1040, filing status and tax computation',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040gi--2024.pdf', locator: 'Line 16 Tax Table: mandatory below $100,000; Tax Computation Worksheet at $100,000 or more; filing status and standard deduction',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Form 1040 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '0ae53ed5020d69e6571d40cd7955b7735f44a28df483626d128628d2810e93d4', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i1040gi--2024.pdf',
  },
  {
    id: 'irs.schedule-d-instructions.2024', kind: 'irs_instruction', title: 'Instructions for Schedule D (Form 1040), tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sd--2024.pdf', locator: 'Schedule D Tax Worksheet lines 1 through 47; 2024 preferential-income thresholds and line 18/19 treatment',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Schedule D (Form 1040) (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-23',
    sourceSnapshotSha256: '430790bd2be8c79cacdc8e27828f41f7c2d63609cf286f4161a379473d512f06', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i1040sd--2024.pdf',
  },
  {
    id: 'irs.pub-501.2024.filing-status-age-blind', kind: 'irs_publication', title: 'Publication 501, Dependents, Standard Deduction, and Filing Information, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2024.pdf', locator: 'Qualifying-child age test, including January 1 birthday age convention; qualifying surviving spouse; age 65 or blindness standard deduction',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  {
    id: 'irs.pub-501.2024.qualifying-child-residency', kind: 'irs_publication', title: 'Publication 501, Qualifying Child Residency Test, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2024.pdf', locator: 'Qualifying Child, Residency Test: listed temporary absences and kidnapped children; children born or died during the year; more than half of the time alive; required hospital stay after birth',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  {
    id: 'irs.pub-501.2024.qualifying-relative-kidnapping', kind: 'irs_publication', title: 'Publication 501, Qualifying Relative, Kidnapped Child, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2024.pdf', locator: 'Qualifying Relative, Kidnapped child: law-enforcement nonfamily presumption, qualifying-relative tests before kidnapping and after return, and age/death duration limits',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  {
    id: 'irs.pub-501.2024.kidnapped-child-filing-status', kind: 'irs_publication', title: 'Publication 501, Kidnapped Child for HOH and QSS, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2024.pdf', locator: 'Head of Household and Qualifying Surviving Spouse, Kidnapped child: law-enforcement nonfamily presumption, event-year and return-year part-year residence tests, would-have-qualified filing-status test, and earlier-of-death-or-age-18 duration',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  {
    id: 'irs.pub-501.2024.qualifying-child-placement-residency', kind: 'irs_publication', title: 'Publication 501, Adopted or Foster Child Residency Test, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2024.pdf', locator: 'Qualifying Child, Residency Test and Head of Household home test: lawful adoption or eligible foster placement during the year; main-home period since placement, separately measured from birth or required post-birth hospital period',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  {
    id: 'irs.pub-501.2024.qualifying-child-tiebreaker', kind: 'irs_publication', title: 'Publication 501, Qualifying Child of More Than One Person, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2024.pdf', locator: 'Qualifying Child of More Than One Person: claimant priority, parent priority, custody nights, AGI, and the nonparent AGI threshold',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  {
    id: 'irs.pub-501.2024.qualifying-child-section152e', kind: 'irs_publication', title: 'Publication 501, Divorced or Separated Parents, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2024.pdf', locator: 'Children of divorced or separated parents: four § 152(e) conditions, custodial parent, support, custody nights, releases, revocation, and benefit-specific scope',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: 'e94ffe4312d220792b11a7dfe092f9daf782b797a6591f90b521b2a9aa9eb352', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p501--2024.pdf',
  },
  {
    id: 'irs.form-8959-instructions.2024', kind: 'irs_instruction', title: 'Instructions for Form 8959, Additional Medicare Tax, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8959--2024.pdf', locator: 'Threshold Amounts for Additional Medicare Tax; qualifying surviving spouse',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Form 8959 (2024)', publishedAt: '2024-11-12', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '0dae91b288e9f3bc59e21758fd80c96440ee5f3baa133d3ee9dbbebebf81c6f8', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i8959--2024.pdf',
  },
  {
    id: 'irs.form-8960-instructions.2024', kind: 'irs_instruction', title: 'Instructions for Form 8960, Net Investment Income Tax, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8960--2024.pdf', locator: 'Line 14 threshold; qualifying surviving spouse',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Form 8960 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'b2befeae2ec440ab3475e8ebad50df87a308a26512c989c8f9301938a14cb9a9', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i8960--2024.pdf',
  },
  {
    id: 'irs.form-8880.2024', kind: 'irs_instruction', title: 'Form 8880, Credit for Qualified Retirement Savings Contributions, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8880--2024.pdf', locator: 'Saver’s Credit AGI bands; single, married filing separately, or qualifying surviving spouse',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Form 8880 (2024)', publishedAt: '2024-11-04', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'd09e2b78605b4910876f156c4910a5f2e145ea72cc63fc4f9a0b43a6cce61022', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/f8880--2024.pdf',
  },
  {
    id: 'irs.form-6251-instructions.2024', kind: 'irs_instruction', title: 'Instructions for Form 6251, Alternative Minimum Tax—Individuals, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i6251--2024.pdf', locator: 'Alternative minimum tax exemption and filing-status worksheet',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Form 6251 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '5dc1083ef813964fb00ed49fefada2b562b95feaacf9807a91164090a2327ea8', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i6251--2024.pdf',
  },
  {
    id: 'irs.schedule-8812-instructions.2024', kind: 'irs_instruction', title: 'Instructions for Schedule 8812, Credits for Qualifying Children and Other Dependents, 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040s8--2024.pdf', locator: 'Child Tax Credit phaseout threshold and calculation',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Schedule 8812 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '90a5507b485f6e8c5ebb7aaaca0d9f999a0ad709269ac22c48320992d25f8d60', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i1040s8--2024.pdf',
  },
  {
    id: 'irs.pub-596.2024.eitc', kind: 'irs_publication', title: 'Publication 596, Earned Income Credit (EIC), 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p596--2024.pdf', locator: 'Table and phaseout rules by filing status; QSS uses the non-joint filing-status column',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 596 (2024)', publishedAt: '2024-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'e422d1fa90fe8b6eef48b6b2b474dc7081f7d092f932bec0b93e5cfb77ba00e6', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p596--2024.pdf',
  },
  {
    id: 'irs.pub-501.2025.filing-status-age-blind', kind: 'irs_publication', title: 'Publication 501, Dependents, Standard Deduction, and Filing Information, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf', locator: 'Qualifying-child age test, including January 1 birthday examples for ages 19 and 24; qualifying surviving spouse; age 65 or blindness standard deduction',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2025)', publishedAt: '2026-02-04', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.pub-501.2025.qualifying-child-residency', kind: 'irs_publication', title: 'Publication 501, Qualifying Child Residency Test, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf', locator: 'Qualifying Child, Residency Test: listed temporary absences and kidnapped children; children born or died during the year; more than half of the time alive; required hospital stay after birth',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2025)', publishedAt: '2026-02-04', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.pub-501.2025.qualifying-relative-kidnapping', kind: 'irs_publication', title: 'Publication 501, Qualifying Relative, Kidnapped Child, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf', locator: 'Qualifying Relative, Kidnapped child: law-enforcement nonfamily presumption, qualifying-relative tests before kidnapping and after return, and age/death duration limits',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2025)', publishedAt: '2026-02-04', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.pub-501.2025.kidnapped-child-filing-status', kind: 'irs_publication', title: 'Publication 501, Kidnapped Child for HOH and QSS, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf', locator: 'Head of Household and Qualifying Surviving Spouse, Kidnapped child: law-enforcement nonfamily presumption, event-year and return-year part-year residence tests, would-have-qualified filing-status test, and earlier-of-death-or-age-18 duration',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2025)', publishedAt: '2026-02-04', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.pub-501.2025.qualifying-child-placement-residency', kind: 'irs_publication', title: 'Publication 501, Adopted or Foster Child Residency Test, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf', locator: 'Qualifying Child, Residency Test and Head of Household home test: lawful adoption or eligible foster placement during the year; main-home period since placement, separately measured from birth or required post-birth hospital period',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2025)', publishedAt: '2026-02-04', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.pub-501.2025.qualifying-child-tiebreaker', kind: 'irs_publication', title: 'Publication 501, Qualifying Child of More Than One Person, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf', locator: 'Qualifying Child of More Than One Person: five tax-benefit scope; claimant priority, parent priority, custody nights, AGI, and the nonparent AGI threshold',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2025)', publishedAt: '2026-02-04', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.pub-501.2025.qualifying-child-section152e', kind: 'irs_publication', title: 'Publication 501, Divorced or Separated Parents, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p501--2025.pdf', locator: 'Children of divorced or separated parents: four § 152(e) conditions, custodial parent, support, custody nights, releases, revocation, and benefit-specific scope',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 501 (2025)', publishedAt: '2026-02-04', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '288b62a4917f3bc3df0bade7a22c23a8ae648ba9eb5086df5b8b50e881148ff6', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p501--2025.pdf',
  },
  {
    id: 'irs.form-8332.2018.section152e-release', kind: 'irs_instruction', title: 'Form 8332, Release/Revocation of Release of Claim to Exemption for Child by Custodial Parent',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8332--2018.pdf', locator: 'Form 8332 (Rev. October 2018), applicable retained form revision for 2024: release years, signature, annual attachment, legacy decree alternatives, and revocation timing',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Form 8332 (Rev. October 2018)', publishedAt: '2018-10-16', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '61a06e5e6482c816fdd3f20736c3d48fc56aa981652b498b24d244c0758a81e2', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/f8332--2018.pdf',
  },
  {
    id: 'irs.form-8332.2025.section152e-release', kind: 'irs_instruction', title: 'Form 8332, Release/Revocation of Release of Claim to Exemption for Child by Custodial Parent',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8332--2025.pdf', locator: 'Form 8332 and instructions: conditions, child-credit-only scope, signature, years released, attachment, legacy decree alternatives, and revocation timing',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Form 8332 (Rev. December 2025)', publishedAt: '2026-01-22', retrievedAt: '2026-10-08',
    sourceSnapshotSha256: '527e99ce5812bfcb61cde80dcac3858f7dde5cfcbd74f894f6deb1a7472089f7', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/shared/f8332--2025.pdf',
  },
  {
    id: 'irs.form-1040-instructions.2025', kind: 'irs_instruction', title: '2025 Instructions for Form 1040, filing status and tax computation',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf', locator: 'Line 16 Tax Table: mandatory below $100,000; Tax Computation Worksheet at $100,000 or more; filing status and standard deduction',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Form 1040 (2025)', publishedAt: '2025-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf',
  },
  {
    id: 'irs.schedule-d-instructions.2025', kind: 'irs_instruction', title: 'Instructions for Schedule D (Form 1040), tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sd--2025.pdf', locator: 'Schedule D Tax Worksheet lines 1 through 47; 2025 preferential-income thresholds and line 18/19 treatment',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Schedule D (Form 1040) (2025)', publishedAt: '2025-12-01', retrievedAt: '2026-10-23',
    sourceSnapshotSha256: '650643a686378b7573e4f4476ee4e7c9f9bab1384314dca32dc336f7b2276002', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sd--2025.pdf',
  },
  {
    id: 'irs.form-8959-instructions.2025', kind: 'irs_instruction', title: 'Instructions for Form 8959, Additional Medicare Tax, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8959--2025.pdf', locator: 'Threshold Amounts for Additional Medicare Tax; qualifying surviving spouse',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Form 8959 (2025)', publishedAt: '2025-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '1d223be73b4bac959a00e9b55784297bafa73a986567987c083671abf687b68f', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8959--2025.pdf',
  },
  {
    id: 'irs.form-8960-instructions.2025', kind: 'irs_instruction', title: 'Instructions for Form 8960, Net Investment Income Tax, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8960--2025.pdf', locator: 'Line 14 threshold; qualifying surviving spouse',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Form 8960 (2025)', publishedAt: '2025-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'b10fbb23ff4a053db197285497a00914c558e3ae0cdf5c956b7c0c7867376428', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8960--2025.pdf',
  },
  {
    id: 'irs.form-8880.2025', kind: 'irs_instruction', title: 'Form 8880, Credit for Qualified Retirement Savings Contributions, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8880--2025.pdf', locator: 'Saver’s Credit AGI bands; single, married filing separately, or qualifying surviving spouse',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Form 8880 (2025)', publishedAt: '2025-11-04', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'ba2b28770bc82d318ab0b884e56a572771030ce1a3ec80d85bafd2eea3a2778e', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f8880--2025.pdf',
  },
  {
    id: 'irs.form-6251-instructions.2025', kind: 'irs_instruction', title: 'Instructions for Form 6251, Alternative Minimum Tax—Individuals, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i6251--2025.pdf', locator: 'Alternative minimum tax exemption and filing-status worksheet',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Form 6251 (2025)', publishedAt: '2025-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'b130e87362006177794ac29affd2637652cc4c8c03e54227891e2d1b9c976753', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i6251--2025.pdf',
  },
  {
    id: 'irs.schedule-8812-instructions.2025', kind: 'irs_instruction', title: 'Instructions for Schedule 8812, Credits for Qualifying Children and Other Dependents, 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040s8--2025.pdf', locator: 'Child Tax Credit phaseout threshold and calculation',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Instructions for Schedule 8812 (2025)', publishedAt: '2025-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: 'bb9788cdf068f9d3a666b2fc351b6bd963e1e848f295d0d01df63848628e1794', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040s8--2025.pdf',
  },
  {
    id: 'irs.pub-596.2025.eitc', kind: 'irs_publication', title: 'Publication 596, Earned Income Credit (EIC), 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p596--2025.pdf', locator: 'Table and phaseout rules by filing status; QSS uses the non-joint filing-status column',
    jurisdiction: FEDERAL_JURISDICTION, sourceVersion: 'Publication 596 (2025)', publishedAt: '2025-12-01', retrievedAt: '2026-10-06',
    sourceSnapshotSha256: '29e8c6695912318253743210fcd68aaa10ad874c76edcab4aa7dc4b23ff51dbf', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p596--2025.pdf',
  },
]);

function createInflationAuthority(taxYear: number): TaxAccuracyAuthority {
  const authority = INFLATION_AUTHORITIES[taxYear];

  if (!authority) {
    throw new Error(`No primary inflation-adjustment authority is registered for tax year ${taxYear}.`);
  }

  return {
    id: `irs.rev-proc.${taxYear}.inflation-adjustments`,
    ...authority,
  };
}

export const TAX_ACCURACY_AUTHORITIES: readonly TaxAccuracyAuthority[] = deepFreeze([
  ...STATUTORY_AUTHORITIES,
  ...FILING_STATUS_SOURCE_SNAPSHOTS,
  ...SUPPORTED_FEDERAL_TAX_YEARS.map((taxYear) => createInflationAuthority(taxYear)),
]);

function ruleId(taxYear: number, suffix: string): string {
  return `federal.${taxYear}.${suffix}`;
}

function federalRule(
  taxYear: number,
  suffix: string,
  authorityIds: readonly string[],
  dependencies: readonly string[],
  formulaId: string,
  implementationModule = '@/features/tax-engine/calculators/federal/calculate-comprehensive-federal-tax',
  version = `${taxYear}.1.0`,
  precisionPolicy = 'integer-cents at validation boundary; whole-dollar form rounding only when requested',
): TaxRuleDefinition {
  return {
    id: ruleId(taxYear, suffix),
    taxYear,
    jurisdiction: FEDERAL_JURISDICTION,
    effectiveStart: `${taxYear}-01-01`,
    expirationDate: `${taxYear}-12-31`,
    version,
    status: 'active',
    authorityIds,
    dependencies,
    implementation: {
      module: implementationModule,
      formulaId,
      precisionPolicy,
    },
  };
}

export function getFederalCoreRuleIds(taxYear: number): readonly string[] {
  return [
    ruleId(taxYear, 'income.wages'),
    ruleId(taxYear, 'income.gross'),
    ruleId(taxYear, 'income.adjusted-gross-income'),
    ruleId(taxYear, 'deductions.standard'),
    ruleId(taxYear, 'deductions.selection'),
    ruleId(taxYear, 'income.taxable'),
    ruleId(taxYear, 'tax.form-1040-tax-computation'),
  ];
}

/**
 * Phase 1 facts are rules in their own right.  Keeping their IDs alongside the
 * money rules makes every downstream filing-status decision replayable by year.
 */
export function getFederalFamilyRuleIds(taxYear: number): readonly string[] {
  const ruleIds = [
    ruleId(taxYear, 'identity.age-65'),
    ruleId(taxYear, 'filing.marital-status'),
    ruleId(taxYear, 'filing.joint-return-election'),
    ruleId(taxYear, 'dependents.qualifying-child'),
    ruleId(taxYear, 'dependents.qualifying-relative'),
    ruleId(taxYear, 'filing.head-of-household'),
    ruleId(taxYear, 'filing.qualifying-surviving-spouse'),
    ruleId(taxYear, 'deductions.additional-age-blind'),
    ruleId(taxYear, 'filing.status-propagation'),
  ];
  const yearRules = taxYear >= 2025
    ? [...ruleIds, ruleId(taxYear, 'deductions.enhanced-senior')]
    : ruleIds;
  return [
    ...yearRules,
    ruleId(taxYear, 'dependents.qualifying-child-tests'),
    ruleId(taxYear, 'dependents.qualifying-child-tiebreaker'),
  ];
}

function createFederalCoreRules(taxYear: number): TaxRuleDefinition[] {
  const [
    wageIncome,
    grossIncome,
    adjustedGrossIncome,
    standardDeduction,
    deductionSelection,
    taxableIncome,
  ] = getFederalCoreRuleIds(taxYear);
  const inflationAuthority = `irs.rev-proc.${taxYear}.inflation-adjustments`;

  return [
    federalRule(taxYear, 'income.wages', ['usc.26.61.gross-income'], [], 'gross-wages-v1'),
    federalRule(
      taxYear,
      'income.gross',
      ['usc.26.61.gross-income'],
      [wageIncome],
      'gross-income-sum-v1',
    ),
    federalRule(
      taxYear,
      'income.adjusted-gross-income',
      ['usc.26.62.adjusted-gross-income'],
      [grossIncome],
      'adjusted-gross-income-v1',
    ),
    federalRule(
      taxYear,
      'deductions.standard',
      ['usc.26.63.taxable-income', inflationAuthority],
      [adjustedGrossIncome],
      'standard-deduction-v1',
    ),
    federalRule(
      taxYear,
      'deductions.selection',
      ['usc.26.63.taxable-income'],
      [standardDeduction],
      'greater-of-standard-or-itemized-v1',
    ),
    federalRule(
      taxYear,
      'income.taxable',
      ['usc.26.63.taxable-income'],
      [adjustedGrossIncome, deductionSelection],
      'taxable-income-v1',
    ),
    federalRule(
      taxYear,
      'tax.form-1040-tax-computation',
      [
        inflationAuthority,
        ...(taxYear === 2024 || taxYear === 2025
          ? [`irs.form-1040-instructions.${taxYear}`]
          : []),
      ],
      [taxableIncome],
      'form-1040-source-tax-table-under-100000-tax-computation-worksheet-at-or-above-v2',
      '@/engines/tax/accuracy/federal-ordinary-income-engine',
      taxYear === 2024 ? '2024.2.0' : taxYear === 2025 ? '2025.2.0' : `${taxYear}.1.0`,
      'Exact IRS tax-table whole-dollar amount below $100,000; worksheet tax preserves cents in cents mode at or above $100,000',
    ),
  ];
}

function createFederalFamilyRules(taxYear: number): TaxRuleDefinition[] {
  const familyRuleIds = getFederalFamilyRuleIds(taxYear);
  const taxpayerAge = familyRuleIds[0]!;
  const maritalStatus = familyRuleIds[1]!;
  const jointReturnElection = familyRuleIds[2]!;
  const qualifyingChild = familyRuleIds[3]!;
  const qualifyingRelative = familyRuleIds[4]!;
  const headOfHousehold = familyRuleIds[5]!;
  const qualifyingSurvivingSpouse = familyRuleIds[6]!;
  const additionalAgeBlind = familyRuleIds[7]!;
  const enhancedSenior = familyRuleIds.find((id) => id.endsWith('.deductions.enhanced-senior'));
  const qualifyingChildTests = familyRuleIds.find((id) => id.endsWith('.dependents.qualifying-child-tests'))!;
  const qualifyingChildTiebreaker = familyRuleIds.find((id) => id.endsWith('.dependents.qualifying-child-tiebreaker'))!;
  const inflationAuthority = `irs.rev-proc.${taxYear}.inflation-adjustments`;
  const publication501Authority = 'irs.pub.501.filing-status-dependents';
  const publication501YearAuthority = taxYear === 2024
    ? 'irs.pub-501.2024.filing-status-age-blind'
    : taxYear === 2025
      ? 'irs.pub-501.2025.filing-status-age-blind'
      : undefined;
  const publication501ResidencyAuthority = taxYear === 2024
    ? 'irs.pub-501.2024.qualifying-child-residency'
    : taxYear === 2025
      ? 'irs.pub-501.2025.qualifying-child-residency'
      : undefined;
  const publication501PlacementResidencyAuthority = taxYear === 2024
    ? 'irs.pub-501.2024.qualifying-child-placement-residency'
    : taxYear === 2025
      ? 'irs.pub-501.2025.qualifying-child-placement-residency'
      : undefined;
  const kidnappedChildQualifyingChildEventYearAuthorities = taxYear === 2026
    ? [
      'irs.pub-501.2024.qualifying-child-residency',
      'irs.pub-501.2025.qualifying-child-residency',
    ]
    : [];
  const kidnappedChildQualifyingRelativeAuthorities = taxYear === 2024
    ? ['irs.pub-501.2024.qualifying-relative-kidnapping']
    : taxYear === 2025
      ? ['irs.pub-501.2025.qualifying-relative-kidnapping']
      : taxYear === 2026
        ? [
          'irs.pub-501.2024.qualifying-relative-kidnapping',
          'irs.pub-501.2025.qualifying-relative-kidnapping',
        ]
        : [];
  const kidnappedChildFilingStatusAuthorities = taxYear === 2024
    ? ['irs.pub-501.2024.kidnapped-child-filing-status']
    : taxYear === 2025
      ? ['irs.pub-501.2025.kidnapped-child-filing-status']
      : taxYear === 2026
        ? [
          'usc.26.2.filing-status-special-rules-2026',
          'usc.26.7703.marital-status-2026',
          'usc.26.152.dependents',
          'irs.reg-137604-07.proposed-qualifying-child-rules',
        ]
        : [];
  const maritalStatusAuthorities = taxYear === 2026
    ? ['usc.26.7703.marital-status', 'usc.26.7703.marital-status-2026']
    : ['usc.26.7703.marital-status'];
  const filingStatusStatuteAuthorities = taxYear === 2026
    ? [
      'usc.26.2.filing-status-special-rules',
      'usc.26.2.filing-status-special-rules-2026',
      'usc.26.152.dependents',
    ]
    : ['usc.26.2.filing-status-special-rules'];
  const qualifyingChildResidencyRegulationAuthority = 'irs.reg-137604-07.proposed-qualifying-child-rules';
  const qualifyingChildFormulaGeneration = taxYear === 2026 ? 17 : 15;
  const qualifyingChildFormulaHistory = taxYear === 2026
    ? 'reviewed-partial-life-temporary-absence-kidnapping-carryover-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-event-year-death-placement-intersection-death-determination-cutoff'
    : 'reviewed-partial-life-temporary-absence-placement-temporary-absence-hospital-temporary-absence-death-death-placement-intersection-kidnapping-death-determination-cutoff';
  const qualifyingChildFormulaId = `qualifying-child-entitlement-v${qualifyingChildFormulaGeneration}-${qualifyingChildFormulaHistory}`;
  const qualifyingChildTestsFormulaId = `qualifying-child-tests-v${qualifyingChildFormulaGeneration}-${qualifyingChildFormulaHistory}`;
  const qualifyingChildFormulaVersion = `${taxYear}.${taxYear === 2026 ? '13.0' : '10.0'}`;
  const qualifyingRelativeFormulaId = taxYear === 2026
    ? 'qualifying-relative-tests-v5-reviewed-kidnapping-carryover-event-year-death-determination-cutoff'
    : 'qualifying-relative-tests-v3-reviewed-kidnapping-exception-death-determination-cutoff';
  const qualifyingRelativeFormulaVersion = `${taxYear}.${taxYear === 2026 ? '5.0' : '3.0'}`;
  const filingStatusFormulaGeneration = taxYear === 2026 ? 12 : 10;
  const filingStatusFormulaVersion = `${taxYear}.${filingStatusFormulaGeneration}.0`;
  const filingStatusFormulaHistory = taxYear === 2026
    ? 'reviewed-partial-life-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-event-year-current-status-statutes-death-determination-cutoff'
    : 'reviewed-partial-life-placement-temporary-absence-hospital-temporary-absence-death-kidnapping-death-determination-cutoff';
  const publication501Authorities = [
    publication501Authority,
    ...(publication501YearAuthority ? [publication501YearAuthority] : []),
    ...(publication501ResidencyAuthority ? [publication501ResidencyAuthority] : []),
    ...(publication501PlacementResidencyAuthority ? [publication501PlacementResidencyAuthority] : []),
  ];
  const filingStatusSourceAuthorityIds = taxYear === 2024
      ? [
        'irs.form-1040-instructions.2024', ...publication501Authorities,
        ...kidnappedChildFilingStatusAuthorities,
        'irs.form-8959-instructions.2024', 'irs.form-8960-instructions.2024',
        'irs.form-8880.2024', 'irs.form-6251-instructions.2024',
        'irs.schedule-8812-instructions.2024', 'irs.pub-596.2024.eitc',
    ]
    : taxYear === 2025
      ? [
        'irs.form-1040-instructions.2025', ...publication501Authorities,
        ...kidnappedChildFilingStatusAuthorities,
        'irs.form-8959-instructions.2025', 'irs.form-8960-instructions.2025',
        'irs.form-8880.2025', 'irs.form-6251-instructions.2025',
        'irs.schedule-8812-instructions.2025', 'irs.pub-596.2025.eitc',
      ]
      : [...publication501Authorities, ...kidnappedChildFilingStatusAuthorities];
  const implementationModule = '@/engines/tax/accuracy/family-status';

  const rules: TaxRuleDefinition[] = [
    federalRule(
      taxYear,
      'identity.age-65',
      ['usc.26.63.additional-standard-deduction', ...publication501Authorities],
      [],
      'tax-year-end-age-and-age-65-birthday-conventions-v2',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'filing.marital-status',
      [...maritalStatusAuthorities, ...publication501Authorities],
      [],
      'marital-status-at-tax-year-end-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'filing.joint-return-election',
      [...maritalStatusAuthorities, ...publication501Authorities],
      [maritalStatus],
      'joint-versus-separate-return-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'dependents.qualifying-child',
      ['usc.26.152.dependents', qualifyingChildResidencyRegulationAuthority, ...publication501Authorities,
        ...kidnappedChildQualifyingChildEventYearAuthorities],
      [qualifyingChildTests, qualifyingChildTiebreaker],
      qualifyingChildFormulaId,
      implementationModule,
      qualifyingChildFormulaVersion,
    ),
    federalRule(
      taxYear,
      'dependents.qualifying-relative',
      ['usc.26.152.dependents', qualifyingChildResidencyRegulationAuthority,
        ...publication501Authorities, ...kidnappedChildQualifyingRelativeAuthorities, inflationAuthority],
      [qualifyingChild],
      qualifyingRelativeFormulaId,
      implementationModule,
      qualifyingRelativeFormulaVersion,
    ),
    federalRule(
      taxYear,
      'filing.head-of-household',
        [...filingStatusStatuteAuthorities, ...maritalStatusAuthorities, qualifyingChildResidencyRegulationAuthority, ...publication501Authorities,
          ...kidnappedChildFilingStatusAuthorities],
      [maritalStatus, qualifyingChild, qualifyingRelative],
        `head-of-household-tests-v${filingStatusFormulaGeneration}-${filingStatusFormulaHistory}`,
      implementationModule,
        filingStatusFormulaVersion,
    ),
    federalRule(
      taxYear,
      'filing.qualifying-surviving-spouse',
        [...filingStatusStatuteAuthorities, ...maritalStatusAuthorities, qualifyingChildResidencyRegulationAuthority, ...publication501Authorities,
          ...kidnappedChildFilingStatusAuthorities],
      [maritalStatus, qualifyingChild],
        `qualifying-surviving-spouse-tests-v${filingStatusFormulaGeneration}-${filingStatusFormulaHistory}`,
      implementationModule,
        filingStatusFormulaVersion,
    ),
    federalRule(
      taxYear,
      'deductions.additional-age-blind',
      ['usc.26.63.additional-standard-deduction', inflationAuthority, ...publication501Authorities],
      [taxpayerAge, maritalStatus],
      'additional-standard-deduction-age-blind-v1',
      implementationModule,
    ),
    federalRule(
      taxYear,
      'filing.status-propagation',
      ['usc.26.2.filing-status-special-rules', inflationAuthority, ...filingStatusSourceAuthorityIds],
      [jointReturnElection, headOfHousehold, qualifyingSurvivingSpouse, additionalAgeBlind],
      'filing-status-downstream-rule-selection-v1',
      implementationModule,
    ),
  ];

  rules.push(federalRule(
    taxYear,
    'dependents.qualifying-child-tests',
    ['usc.26.152.dependents', qualifyingChildResidencyRegulationAuthority, ...publication501Authorities,
      ...kidnappedChildQualifyingChildEventYearAuthorities],
    [taxpayerAge],
    qualifyingChildTestsFormulaId,
    implementationModule,
    qualifyingChildFormulaVersion,
  ));

  const tiebreakerPublicationAuthority = taxYear === 2024
    ? 'irs.pub-501.2024.qualifying-child-tiebreaker'
    : taxYear === 2025
      ? 'irs.pub-501.2025.qualifying-child-tiebreaker'
      : undefined;
  rules.push(federalRule(
    taxYear,
    'dependents.qualifying-child-tiebreaker',
    ['usc.26.152.dependents', ...(tiebreakerPublicationAuthority ? [tiebreakerPublicationAuthority] : [])],
    [qualifyingChildTests],
    'qualifying-child-multiple-taxpayer-tiebreaker-v3-special-residency-night-reconciliation',
    implementationModule,
    `${taxYear}.3.0`,
  ));

  const section152ePublicationAuthority = taxYear === 2024
    ? 'irs.pub-501.2024.qualifying-child-section152e'
    : taxYear === 2025
      ? 'irs.pub-501.2025.qualifying-child-section152e'
      : undefined;
  const section152eFormAuthority = taxYear === 2024
    ? 'irs.form-8332.2018.section152e-release'
    : taxYear === 2025
      ? 'irs.form-8332.2025.section152e-release'
      : undefined;
  rules.push(federalRule(
    taxYear,
    'dependents.qualifying-child-section152e',
    [
      'usc.26.152.dependents',
      ...(section152ePublicationAuthority ? [section152ePublicationAuthority] : []),
      ...(section152eFormAuthority ? [section152eFormAuthority] : []),
    ],
    [qualifyingChildTests],
    'divorced-separated-parent-special-claim-rule-v1',
    '@/engines/tax/accuracy/qualifying-child-section152e',
  ));

  if (enhancedSenior) {
    rules.push(federalRule(
      taxYear,
      'deductions.enhanced-senior',
      ['irs.pub.554.enhanced-senior-deduction', 'irs.schedule-1-a.2025.enhanced-senior-deduction'],
      [taxpayerAge, maritalStatus, jointReturnElection],
      'schedule-1-a-enhanced-senior-deduction-v1',
      implementationModule,
    ));
  }

  return rules;
}

export const TAX_ACCURACY_RULE_REGISTRY: readonly TaxRuleDefinition[] = deepFreeze(
  SUPPORTED_FEDERAL_TAX_YEARS.flatMap((taxYear) => [
    ...createFederalCoreRules(taxYear),
    ...createFederalFamilyRules(taxYear),
  ]),
);

function sameJurisdiction(left: TaxRuleDefinition['jurisdiction'], right: TaxRuleRegistryQuery['jurisdiction']): boolean {
  return (
    left.country === right.country &&
    left.stateCode?.toUpperCase() === right.stateCode?.toUpperCase() &&
    left.locality === right.locality
  );
}

function isWithinEffectiveDates(rule: TaxRuleDefinition, asOf: string): boolean {
  return asOf >= rule.effectiveStart && (!rule.expirationDate || asOf <= rule.expirationDate);
}

export function getTaxAccuracyAuthority(id: string): TaxAccuracyAuthority | undefined {
  return TAX_ACCURACY_AUTHORITIES.find((authority) => authority.id === id);
}

export function getTaxAccuracyRule(id: string): TaxRuleDefinition | undefined {
  return TAX_ACCURACY_RULE_REGISTRY.find((rule) => rule.id === id);
}

export function resolveTaxAccuracyRules(query: TaxRuleRegistryQuery): readonly TaxRuleDefinition[] {
  const asOf = query.asOf ?? `${query.taxYear}-12-31`;

  return TAX_ACCURACY_RULE_REGISTRY.filter(
    (rule) =>
      rule.taxYear === query.taxYear &&
      rule.status === 'active' &&
      sameJurisdiction(rule.jurisdiction, query.jurisdiction) &&
      isWithinEffectiveDates(rule, asOf),
  );
}

export function createTaxRuleSetFingerprint(rules: readonly TaxRuleDefinition[]): string {
  return createDeterministicFingerprint(
    rules.map((rule) => ({
      id: rule.id,
      version: rule.version,
      effectiveStart: rule.effectiveStart,
      expirationDate: rule.expirationDate,
      authorityIds: rule.authorityIds,
      dependencies: rule.dependencies,
    })),
  );
}

/** Validates registry referential integrity before a scenario suite uses it. */
export function validateTaxAccuracyRuleRegistry(): readonly string[] {
  const errors: string[] = [];
  const ruleIds = new Set<string>();
  const authorityIds = new Set(TAX_ACCURACY_AUTHORITIES.map((authority) => authority.id));

  for (const rule of TAX_ACCURACY_RULE_REGISTRY) {
    if (ruleIds.has(rule.id)) {
      errors.push(`Duplicate tax rule ID: ${rule.id}.`);
    }
    ruleIds.add(rule.id);

    if (rule.expirationDate && rule.expirationDate < rule.effectiveStart) {
      errors.push(`Rule ${rule.id} expires before it takes effect.`);
    }

    for (const authorityId of rule.authorityIds) {
      if (!authorityIds.has(authorityId)) {
        errors.push(`Rule ${rule.id} references missing authority ${authorityId}.`);
      }
    }
  }

  for (const rule of TAX_ACCURACY_RULE_REGISTRY) {
    for (const dependency of rule.dependencies) {
      if (!ruleIds.has(dependency)) {
        errors.push(`Rule ${rule.id} references missing dependency ${dependency}.`);
      }
    }
  }

  return errors;
}
