/**
 * The 2026 Treasury Tipped Occupation Codes published by the IRS for
 * occupations that customarily and regularly received tips on or before
 * December 31, 2024. These are source transcription codes only; recognizing
 * a code does not establish that a worker or any particular tip qualifies.
 *
 * Authority snapshot:
 * docs/accuracy-samples/source-snapshots/2026/tipped-occupations--2026.html
 * SHA-256: 2a7b0dc101a0fd38e82119f635769cef0459aa3972c6ce9dc165e9ff42bdd388
 */
export const IRS_2026_TIPPED_OCCUPATION_CODES = [
  '101', '102', '103', '104', '105', '106', '107', '108', '109', '110',
  '201', '202', '203', '204', '205', '206', '207', '208', '209', '210', '211',
  '301', '302', '303', '304',
  '401', '402', '403', '404', '405', '406', '407', '408', '409',
  '501', '502', '503', '504', '505', '506', '507', '508', '509', '510',
  '601', '602', '603', '604', '605', '606', '607', '608', '609', '610', '611',
  '701', '702', '703', '704', '705', '706',
  '801', '802', '803', '804', '805', '806', '807', '808', '809', '810',
] as const;

const IRS_2026_TIPPED_OCCUPATION_CODE_SET: ReadonlySet<string> = new Set([
  ...IRS_2026_TIPPED_OCCUPATION_CODES,
  // The 2026 W-2/W-3 instructions require code 000 when any reported tips
  // came from a nonqualifying occupation. It is a reporting sentinel, not a
  // qualifying tipped occupation.
  '000',
]);

export function isRecognized2026TippedOccupationCode(value: unknown): value is string {
  return typeof value === 'string' && IRS_2026_TIPPED_OCCUPATION_CODE_SET.has(value);
}

export function isRecognized2026TippedOccupationCodeList(value: unknown): value is readonly string[] {
  return Array.isArray(value)
    && value.length <= 2
    && value.every(isRecognized2026TippedOccupationCode)
    && new Set(value).size === value.length;
}
