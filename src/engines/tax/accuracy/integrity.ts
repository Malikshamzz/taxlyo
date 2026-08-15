/**
 * A deterministic serialization/fingerprint pair for fixture and trace
 * integrity.  This intentionally does not claim to be a legal-source content
 * hash; source snapshots are tracked separately in the authority registry.
 */
export function stableSerialize(value: unknown): string {
  if (value === null) {
    return 'null';
  }

  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) {
        throw new Error('Cannot fingerprint a non-finite number.');
      }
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
