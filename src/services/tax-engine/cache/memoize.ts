import { deterministicHash } from "./deterministic-hash";

export function memoizeDeterministic<Input, Output>(
  calculate: (input: Input) => Output,
  maxEntries = 100
): (input: Input) => Output {
  const cache = new Map<string, Output>();

  return (input: Input) => {
    const key = deterministicHash(input);
    const cached = cache.get(key);
    if (cached) {
      return cached;
    }

    const output = calculate(input);
    cache.set(key, output);

    if (cache.size > maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) {
        cache.delete(oldestKey);
      }
    }

    return output;
  };
}
