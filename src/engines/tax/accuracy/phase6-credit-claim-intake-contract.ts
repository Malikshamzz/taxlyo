import type { Json } from '@/types/database';

const STANDARD_CLAIM_FACTS_MAX_BYTES = 32_000;
const FORM_1095A_CLAIM_FACTS_MAX_BYTES = 1_000_000;
const FORM_1095A_FACTS_KEY = 'form1095AReportedFacts';

function isBoundedJson(value: unknown, depth = 0): value is Json {
  if (depth > 8) return false;
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'string') return value.length <= 1000;
  if (typeof value === 'number') return Number.isSafeInteger(value);
  if (Array.isArray(value)) {
    return value.length <= 100 && value.every((entry) => isBoundedJson(entry, depth + 1));
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value);
    return entries.length <= 100
      && entries.every(([key, entry]) => key.length <= 80 && isBoundedJson(entry, depth + 1));
  }
  return false;
}

/**
 * Bounds general taxpayer-reported claim JSON. The single documented 1095-A
 * payload gets a bounded one-megabyte ceiling to support up to 25 statements,
 * each with up to 24 Part II-only continuation pages; sibling keys remain rejected.
 */
export function isBoundedPhase6CreditClaimFacts(value: unknown): value is Json {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  if (entries.length === 0 || !isBoundedJson(value)) return false;
  const hasForm1095AReport = Object.prototype.hasOwnProperty.call(value, FORM_1095A_FACTS_KEY);
  if (hasForm1095AReport && entries.some(([key]) => key !== FORM_1095A_FACTS_KEY)) return false;
  const maxBytes = hasForm1095AReport
    ? FORM_1095A_CLAIM_FACTS_MAX_BYTES
    : STANDARD_CLAIM_FACTS_MAX_BYTES;
  return new TextEncoder().encode(JSON.stringify(value)).byteLength <= maxBytes;
}
