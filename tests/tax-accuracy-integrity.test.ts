import { describe, expect, it } from 'vitest';

import {
  createDeterministicFingerprint,
  stableSerialize,
} from '@/engines/tax/accuracy/integrity';

describe('tax accuracy integrity serialization', () => {
  it('tags non-finite values deterministically so validation can return an unsupported trace', () => {
    expect(stableSerialize(Number.NaN)).toBe('number:NaN');
    expect(stableSerialize(Number.POSITIVE_INFINITY)).toBe('number:+Infinity');
    expect(stableSerialize(Number.NEGATIVE_INFINITY)).toBe('number:-Infinity');

    expect(createDeterministicFingerprint({ amountCents: Number.NaN }))
      .toBe(createDeterministicFingerprint({ amountCents: Number.NaN }));
    expect(createDeterministicFingerprint({ amountCents: Number.NaN }))
      .not.toBe(createDeterministicFingerprint({ amountCents: Number.POSITIVE_INFINITY }));
  });
});
