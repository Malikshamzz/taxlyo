import { createHash } from 'node:crypto';
import { z } from 'zod';

export const PHASE3_SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_VERSION = 'schedule-se-optional-method-history-v2' as const;
export const SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR = 1990 as const;

export type OptionalMethodTargetTaxYear = 2024 | 2025 | 2026;
export type ScheduleSEHistoryRecipient = 'primary' | 'spouse' | 'unresolved';
export type ScheduleSEHistoryFormSection = 'short' | 'long' | 'single' | 'not_applicable' | 'unresolved';

export interface ScheduleSEHistoryFormAuthority {
  readonly taxYear: number;
  readonly authorityId: string;
  readonly url: string;
  readonly sha256: string;
  readonly sourceState: 'final';
  readonly formSectionLayout: 'short_and_long' | 'single_long';
  readonly locator: string;
}

function priorForm(taxYear: number, sha256: string, formSectionLayout: ScheduleSEHistoryFormAuthority['formSectionLayout']): ScheduleSEHistoryFormAuthority {
  return {
    taxYear,
    authorityId: `irs.schedule-se-form.${taxYear}`,
    url: `https://www.irs.gov/pub/irs-prior/f1040sse--${taxYear}.pdf`,
    sha256,
    sourceState: 'final',
    formSectionLayout,
    locator: formSectionLayout === 'short_and_long'
      ? 'Short Schedule SE line 4 or Long Schedule SE line 4a for actual earnings; Long Schedule SE line 2 is skipped when the nonfarm optional method is used.'
      : 'Schedule SE line 4a for actual earnings before optional-method amounts; line 2 is skipped when the nonfarm optional method is used.',
  };
}

/** Retained final IRS Schedule SE forms for the 1990–2025 evidence window; earlier lifetime use is not established here. */
export const SCHEDULE_SE_HISTORY_FORM_AUTHORITIES: Readonly<Record<number, ScheduleSEHistoryFormAuthority>> = Object.freeze({
  1990: priorForm(1990, 'd175fcd4c7dc58a199a29a7c5816aaebbd7aa1eea40c0e52bd554eae8bde5cdc', 'short_and_long'),
  1991: priorForm(1991, 'b2b7b1ee8bae286fdd57b4a6a4340cd70ce755f8b4602be8c2496e1d2aa9e9b6', 'short_and_long'),
  1992: priorForm(1992, '9250f40e8747a75ce9f6d8b29bae5e98b7a00d874f5e9792c4c8faf496278fdf', 'short_and_long'),
  1993: priorForm(1993, '3ed2998eeb78b8755c739a4cfd2631f5a6074b3c3b8a68ed3db874f18bacfb64', 'short_and_long'),
  1994: priorForm(1994, 'dc778a20c634db2a7be46a292bc4aabd3107d3a1ddc9ba3df5339cd23b8be6cd', 'short_and_long'),
  1995: priorForm(1995, '51f191e9c5deb2abff966c3b01e343152db124e8b3e61edee2bb5b4b83c8211a', 'short_and_long'),
  1996: priorForm(1996, '2bd22c5c9d0fcd98c77b08678bf9fe6866804921acfb469359049fb30f307c51', 'short_and_long'),
  1997: priorForm(1997, '1d81fb59737b80910f63a9b1cf70fc631bd8154ff65e20b6dec6f9f3009acc51', 'short_and_long'),
  1998: priorForm(1998, 'cb78a92bb0274ce4ef5404efd5af66a747025ad1970425fdd65518e2d709e3d5', 'short_and_long'),
  1999: priorForm(1999, 'e4a0dcff146292b6454742041dda18485209898ce26681db79f6c43efa6ecfda', 'short_and_long'),
  2000: priorForm(2000, '2ff6122f94b68a558fb610c2ee2ab32fdfc5031d8e485120aa0db9f5fc869b9d', 'short_and_long'),
  2001: priorForm(2001, 'f902de4ad13a7c6c6b414b2d9634f0b246e32e879666b35da79d720d8e56868c', 'short_and_long'),
  2002: priorForm(2002, '077b57858097688577efdc09179cb7c38f2463b9217b3538a58a1a53b549bcfc', 'short_and_long'),
  2003: priorForm(2003, 'fabce0c6e2e0df45fb96a8a91a94c9b068a1271554773ebf23cc8782ed2c65a8', 'short_and_long'),
  2004: priorForm(2004, '0a87940182000301dfedd79e371fc911e725ac977152c533492263bf008fbab9', 'short_and_long'),
  2005: priorForm(2005, 'b64f0d15930ac1af1a7525900652f10377d05d918a1cd1baa063e6ce2149ae95', 'short_and_long'),
  2006: priorForm(2006, '266072d5cfddd2e9e199a1bd61b6f1227891fdf2affb7c13a69694c852dab277', 'short_and_long'),
  2007: priorForm(2007, '20aa499803e9444a7f85ed82a7b13d311dff1b4d1eabb289e50a7d1f234e051d', 'short_and_long'),
  2008: priorForm(2008, '94ed7b76529ed8270fc7132aa2c68119c9977b29a76049e8c258c02ebea8a9ed', 'short_and_long'),
  2009: priorForm(2009, '6644ed97cb30866b052ecb11b55701f33736130bc6826ebd32a95230b967edf9', 'short_and_long'),
  2010: priorForm(2010, 'e9984e568e0ade3b2ea4ecd93d01db85c5a0c14ffb3915f8f749d1cd45114a36', 'short_and_long'),
  2011: priorForm(2011, 'f639b7a6b81ea22d386130dac53d5a7cccba84fbf54ae6442568cd17eaa9a16d', 'short_and_long'),
  2012: priorForm(2012, '99ea6d8a7252dd83b070a61fc1668f5b2db3a269bd740437443fab0c1731553f', 'short_and_long'),
  2013: priorForm(2013, '4b412967e1b73d4ff7e0dcd779a4ee577b87eb0f1468e14772d13f8107a97882', 'short_and_long'),
  2014: priorForm(2014, '763f68df5cec68e44742ee693207fd241c335b571f57f87b3096dcc817204d85', 'short_and_long'),
  2015: priorForm(2015, '18d156b748768daa20917a5c8916f704319084c32200c386d95febcbaeb655ce', 'short_and_long'),
  2016: priorForm(2016, 'a37053ca569e98cb2647a836844949bf06171018f797d68e4e60aca5143b4bed', 'short_and_long'),
  2017: priorForm(2017, 'aefe3565f69e47ccea2beaca0822a0c3cbd3b83bc9c48f326c4c54369fe24180', 'short_and_long'),
  2018: priorForm(2018, 'd9252d7f7d8202a341204f79c19a3238cbbf2e917173d1c72133f47f987d7eb7', 'short_and_long'),
  2019: priorForm(2019, '79cf20b576733e8e994e37300b81c217e49f600452bebda989d60ad34ce95b38', 'short_and_long'),
  2020: priorForm(2020, '60a44d23087c4631d27f8114f65297ce11994446fe1e4d97e717554bc5c51186', 'short_and_long'),
  2021: priorForm(2021, '474ef0024350fcc7aa2d2c879b28f362e6fdc11e41ef9ea3fba9e6f51ee01e51', 'single_long'),
  2022: priorForm(2022, '60900671b35f6076b3dd6b24ede232d7e40da1c4dc4eaac49f84257d3a4dc269', 'single_long'),
  2023: priorForm(2023, 'ae11beaaedd525f47155e1692c7f7e5386c912c334912978f5f87507dcdc0b30', 'single_long'),
  2024: priorForm(2024, 'ac8ba97e554b67275d0e888d709e0ecadc9b45634c52cd934fa9bdcfd15179b0', 'single_long'),
  2025: priorForm(2025, '05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347', 'single_long'),
});

const historyFactsSchema = z.object({
  schemaVersion: z.literal(PHASE3_SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_VERSION),
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  recipient: z.enum(['primary', 'spouse', 'unresolved']),
  historyTaxYear: z.number().int().min(SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR).max(2025),
  historyCoverageStartTaxYear: z.literal(SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR),
  formAuthorityId: z.string().regex(/^irs\.schedule-se-form\.(?:19\d{2}|20\d{2})$/),
  formAuthoritySha256: z.string().regex(/^[0-9a-f]{64}$/),
  scheduleSEFiled: z.enum(['filed', 'not_filed', 'unresolved']),
  sourceCoverage: z.enum(['schedule_se', 'complete_return', 'unresolved']),
  scheduleSESection: z.enum(['short', 'long', 'single', 'not_applicable', 'unresolved']),
  actualNetEarningsLine: z.enum(['4', '4a', 'not_applicable', 'unresolved']),
  actualNetEarningsDollars: z.number().int().safe().min(-90_071_992_547_409).max(90_071_992_547_409).nullable(),
  line2Status: z.enum(['reported', 'blank', 'skipped', 'not_applicable', 'unresolved']),
}).strict().superRefine((facts, context) => {
  const authority = SCHEDULE_SE_HISTORY_FORM_AUTHORITIES[facts.historyTaxYear];
  if (!authority || facts.formAuthorityId !== authority.authorityId || facts.formAuthoritySha256 !== authority.sha256) {
    context.addIssue({ code: 'custom', path: ['formAuthoritySha256'], message: 'The history year must bind to the retained exact-year IRS Schedule SE form authority.' });
  }
  if (facts.historyTaxYear >= facts.taxYear) {
    context.addIssue({ code: 'custom', path: ['historyTaxYear'], message: 'A Schedule SE history row must be from a year before the target election year.' });
  }
  if (facts.scheduleSEFiled === 'filed') {
    if (facts.sourceCoverage !== 'schedule_se' && facts.sourceCoverage !== 'complete_return') {
      context.addIssue({ code: 'custom', path: ['sourceCoverage'], message: 'A filed Schedule SE history fact needs the Schedule SE source or the complete filed return.' });
    }
    const sectionExpected = authority?.formSectionLayout === 'short_and_long'
      ? facts.scheduleSESection === 'short' || facts.scheduleSESection === 'long'
      : facts.scheduleSESection === 'single';
    const lineExpected = (facts.scheduleSESection === 'short' && facts.actualNetEarningsLine === '4')
      || ((facts.scheduleSESection === 'long' || facts.scheduleSESection === 'single') && facts.actualNetEarningsLine === '4a');
    if (!sectionExpected || !lineExpected) {
      context.addIssue({ code: 'custom', path: ['scheduleSESection'], message: 'The Schedule SE section and actual-earnings line must match the exact annual form layout.' });
    }
    if (facts.actualNetEarningsDollars === null) {
      context.addIssue({ code: 'custom', path: ['actualNetEarningsDollars'], message: 'Transcribe the actual earnings amount from line 4 or line 4a before optional methods.' });
    }
    if (!['reported', 'blank', 'skipped'].includes(facts.line2Status)) {
      context.addIssue({ code: 'custom', path: ['line2Status'], message: 'Report whether line 2 was reported, blank, or skipped.' });
    }
    if (facts.scheduleSESection === 'short' && facts.line2Status === 'skipped') {
      context.addIssue({ code: 'custom', path: ['line2Status'], message: 'The short Schedule SE does not allow the nonfarm optional method and cannot show line 2 skipped for that method.' });
    }
  } else if (facts.scheduleSEFiled === 'not_filed') {
    if (facts.sourceCoverage !== 'complete_return' || facts.scheduleSESection !== 'not_applicable'
      || facts.actualNetEarningsLine !== 'not_applicable' || facts.actualNetEarningsDollars !== null
      || facts.line2Status !== 'not_applicable') {
      context.addIssue({ code: 'custom', path: ['sourceCoverage'], message: 'No Schedule SE can be confirmed only from a complete filed return; it cannot establish actual self-employment earnings for that year.' });
    }
  }
});

export const scheduleSEOptionalMethodHistoryFactsSchema = historyFactsSchema;
export type ScheduleSEOptionalMethodHistoryFacts = z.infer<typeof historyFactsSchema>;

export function createScheduleSEOptionalMethodHistoryUnresolvedFacts(input: {
  readonly taxYear: OptionalMethodTargetTaxYear;
  readonly historyTaxYear: number;
  readonly recipient: ScheduleSEHistoryRecipient;
}): ScheduleSEOptionalMethodHistoryFacts {
  const authority = SCHEDULE_SE_HISTORY_FORM_AUTHORITIES[input.historyTaxYear];
  return {
    schemaVersion: PHASE3_SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_VERSION,
    taxYear: input.taxYear,
    recipient: input.recipient,
    historyTaxYear: input.historyTaxYear,
    historyCoverageStartTaxYear: SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
    formAuthorityId: authority?.authorityId ?? 'irs.schedule-se-form.1990',
    formAuthoritySha256: authority?.sha256 ?? SCHEDULE_SE_HISTORY_FORM_AUTHORITIES[1990]!.sha256,
    scheduleSEFiled: 'unresolved',
    sourceCoverage: 'unresolved',
    scheduleSESection: 'unresolved',
    actualNetEarningsLine: 'unresolved',
    actualNetEarningsDollars: null,
    line2Status: 'unresolved',
  };
}

export function scheduleSEOptionalMethodHistoryFactsComplete(input: unknown): boolean {
  const parsed = historyFactsSchema.safeParse(input);
  return parsed.success && parsed.data.recipient !== 'unresolved'
    && parsed.data.scheduleSEFiled !== 'unresolved'
    && parsed.data.sourceCoverage !== 'unresolved'
    && (parsed.data.scheduleSEFiled === 'not_filed' || (parsed.data.scheduleSESection !== 'unresolved'
      && parsed.data.actualNetEarningsLine !== 'unresolved' && parsed.data.actualNetEarningsDollars !== null
      && parsed.data.line2Status !== 'unresolved'));
}

/** A skipped line 2 on the long/single Schedule SE is direct form evidence of nonfarm optional-method use. */
export function scheduleSENonfarmOptionalMethodUsed(input: unknown): boolean | null {
  const parsed = historyFactsSchema.safeParse(input);
  if (!parsed.success || parsed.data.scheduleSEFiled === 'unresolved' || parsed.data.sourceCoverage === 'unresolved') return null;
  if (parsed.data.scheduleSEFiled === 'not_filed') return false;
  if (parsed.data.scheduleSESection === 'short') return false;
  if (parsed.data.scheduleSESection !== 'long' && parsed.data.scheduleSESection !== 'single') return null;
  if (parsed.data.line2Status === 'skipped') return true;
  return parsed.data.line2Status === 'reported' || parsed.data.line2Status === 'blank' ? false : null;
}

/** Line 4 or 4a is actual net earnings before optional-method amounts. */
export function scheduleSEActualPriorYearEarningsCents(input: unknown): number | null {
  const parsed = historyFactsSchema.safeParse(input);
  if (!parsed.success || parsed.data.scheduleSEFiled !== 'filed' || parsed.data.actualNetEarningsDollars === null) return null;
  const cents = parsed.data.actualNetEarningsDollars * 100;
  return Number.isSafeInteger(cents) ? cents : null;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const objectValue = value as Record<string, unknown>;
  return `{${Object.keys(objectValue).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(objectValue[key])}`).join(',')}}`;
}

export function scheduleSEOptionalMethodHistoryFactsDigest(input: {
  readonly taxProfileId: string;
  readonly sourceDocumentSha256: string;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly facts: ScheduleSEOptionalMethodHistoryFacts;
}): string {
  return createHash('sha256').update(canonicalJson({
    contract: PHASE3_SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_VERSION,
    taxProfileId: input.taxProfileId,
    sourceDocumentSha256: input.sourceDocumentSha256,
    sourcePageStart: input.sourcePageStart,
    sourcePageEnd: input.sourcePageEnd,
    facts: input.facts,
  })).digest('hex');
}
