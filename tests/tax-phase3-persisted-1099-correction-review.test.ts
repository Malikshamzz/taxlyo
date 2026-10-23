import { describe, expect, it } from 'vitest';
import {
  validatePersisted1099BusinessRecipientConsistency,
  validatePersisted1099CorrectionGraph,
} from '@/services/tax-engine/persisted-1099-correction-review';

function persistedForm(overrides: Record<string, unknown> = {}) {
  return {
    id: 'form-original',
    business_id: 'business-1',
    tax_profile_id: 'profile-1',
    form_type: '1099_nec',
    recipient: 'primary',
    reporting_status: 'original',
    corrects_form_id: null,
    ...overrides,
  };
}

function correction(id: string, targetId: string, overrides: Record<string, unknown> = {}) {
  return persistedForm({
    id,
    reporting_status: 'corrected_replacement',
    corrects_form_id: targetId,
    ...overrides,
  });
}

describe('Persisted Phase 3 Form 1099 correction review', () => {
  it('accepts a valid same-business, same-type, same-recipient correction chain', () => {
    const issues = validatePersisted1099CorrectionGraph([
      persistedForm(),
      correction('form-correction-1', 'form-original'),
      correction('form-correction-2', 'form-correction-1'),
    ]);

    expect(issues).toEqual([]);
  });

  it('blocks links to missing forms and forms under a different business or type', () => {
    const missing = validatePersisted1099CorrectionGraph([
      correction('form-correction', 'missing-form'),
    ]);
    expect(missing.some((issue) => issue.includes('absent from this business and form-type record set'))).toBe(true);

    const differentBusiness = validatePersisted1099CorrectionGraph([
      persistedForm(),
      correction('form-correction', 'form-original', { business_id: 'business-2' }),
    ]);
    expect(differentBusiness.some((issue) => issue.includes('absent from this business and form-type record set'))).toBe(true);

    const differentType = validatePersisted1099CorrectionGraph([
      persistedForm(),
      correction('form-correction', 'form-original', { form_type: '1099_k' }),
    ]);
    expect(differentType.some((issue) => issue.includes('absent from this business and form-type record set'))).toBe(true);
  });

  it('blocks cross-recipient, disputed-target, forked, cyclic, and malformed reporting facts', () => {
    const crossRecipient = validatePersisted1099CorrectionGraph([
      persistedForm(),
      correction('form-correction', 'form-original', { recipient: 'spouse' }),
    ]);
    expect(crossRecipient.some((issue) => issue.includes('different return recipients'))).toBe(true);

    const disputedTarget = validatePersisted1099CorrectionGraph([
      persistedForm({ reporting_status: 'duplicate_disputed' }),
      correction('form-correction', 'form-original'),
    ]);
    expect(disputedTarget.some((issue) => issue.includes('marked duplicate/disputed'))).toBe(true);

    const forked = validatePersisted1099CorrectionGraph([
      persistedForm(),
      correction('form-correction-1', 'form-original'),
      correction('form-correction-2', 'form-original'),
    ]);
    expect(forked.some((issue) => issue.includes('multiple corrected replacements'))).toBe(true);

    const cyclic = validatePersisted1099CorrectionGraph([
      correction('form-a', 'form-b'),
      correction('form-b', 'form-a'),
    ]);
    expect(cyclic.some((issue) => issue.includes('correction records contain a cycle'))).toBe(true);

    const malformedOriginal = validatePersisted1099CorrectionGraph([
      persistedForm({ corrects_form_id: 'another-form' }),
    ]);
    expect(malformedOriginal.some((issue) => issue.includes('not a corrected replacement'))).toBe(true);
  });

  it('rejects unknown form types and recipient enums without returning form amounts', () => {
    const issues = validatePersisted1099CorrectionGraph([
      persistedForm({ form_type: '1099_other' }),
      persistedForm({ id: 'invalid-recipient', recipient: 'third-party' }),
    ]);

    expect(issues.some((issue) => issue.includes('unsupported form type'))).toBe(true);
    expect(issues.some((issue) => issue.includes('invalid return recipient'))).toBe(true);
    expect(JSON.stringify(issues)).not.toMatch(/\$\s*\d/);
  });

  it('blocks active Form 1099 records whose recipient differs from the related business claim', () => {
    const businessRows = [{ id: 'business-1', recipient: 'primary' }];

    expect(validatePersisted1099BusinessRecipientConsistency(
      businessRows,
      [persistedForm({ recipient: 'primary' })],
    )).toEqual([]);
    expect(validatePersisted1099BusinessRecipientConsistency(
      businessRows,
      [persistedForm({ recipient: 'spouse' })],
    )).toEqual([
      'One or more active Form 1099 records report a different recipient than the related business claim; reconcile the recipient and any nominee, qualified-joint-venture, or community-property allocation.',
    ]);
    expect(validatePersisted1099BusinessRecipientConsistency(
      [{ id: 'business-1', recipient: null }],
      [persistedForm({ recipient: 'primary' })],
    )).toEqual([]);
    expect(validatePersisted1099BusinessRecipientConsistency(
      businessRows,
      [persistedForm({ recipient: 'spouse', reporting_status: 'duplicate_disputed' })],
    )).toEqual([]);
  });
});
