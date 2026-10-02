/**
 * A deterministic serialization/fingerprint pair for fixture and trace
 * integrity. This intentionally does not claim to be a legal-source content
 * hash; source snapshots are tracked separately in the authority registry.
 *
 * Non-finite numbers are never valid tax-money facts, but callers can still
 * provide them at a public calculation boundary. They receive explicit,
 * deterministic tags here so an engine can record and block the malformed
 * input instead of throwing while attempting to create its audit trace.
 */
export function stableSerialize(value: unknown): string {
  if (value === null) {
    return 'null';
  }

  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (Number.isNaN(value)) return 'number:NaN';
      if (value === Number.POSITIVE_INFINITY) return 'number:+Infinity';
      if (value === Number.NEGATIVE_INFINITY) return 'number:-Infinity';
      return Object.is(value, -0) ? '-0' : String(value);
    case 'string':
      return JSON.stringify(value);
    case 'undefined':
      return 'undefined';
    case 'bigint':
      return `${value.toString()}n`;
    case 'object': {
      if (Array.isArray(value)) {
        return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
      }

      const record = value as Record<string, unknown>;
      const entries = Object.keys(record)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`);

      return `{${entries.join(',')}}`;
    }
    default:
      throw new Error(`Cannot fingerprint value of type ${typeof value}.`);
  }
}

function fnv1a32(value: string): string {
  let hash = 0x811c9dc5;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createDeterministicFingerprint(value: unknown): string {
  return `fnv1a-32:${fnv1a32(stableSerialize(value))}`;
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}
