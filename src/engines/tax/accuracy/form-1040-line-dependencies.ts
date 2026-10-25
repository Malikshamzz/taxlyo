/**
 * Same-form line relationships transcribed from the annual Form 1040 layout.
 * These edges describe order and value dependencies only. They are not an
 * executable tax rule set and do not replace schedules, worksheets, elections,
 * source facts, or annual instructions.
 */
const FORM_1040_2025_DEPENDENCIES: Readonly<Record<string, readonly string[]>> = {
  '1a': [], '1b': [], '1c': [], '1d': [], '1e': [], '1f': [], '1g': [], '1h': [], '1i': [],
  '1z': ['1a', '1b', '1c', '1d', '1e', '1f', '1g', '1h'],
  '2a': [], '2b': [], '3a': [], '3b': [], '4a': [], '4b': [], '5a': [], '5b': [],
  '6a': [], '6b': [], '7a': [], '8': [],
  '9': ['1z', '2b', '3b', '4b', '5b', '6b', '7a', '8'],
  '10': [],
  '11a': ['9', '10'],
  '11b': ['11a'],
  '12e': ['11b'],
  '13a': ['11b', '12e', '13b'],
  '13b': ['11b'],
  '14': ['12e', '13a', '13b'],
  '15': ['11b', '14'],
  '16': ['15', '3a', '7a'],
  '17': ['15', '11b'],
  '18': ['16', '17'],
  '19': ['18', '11b'],
  '20': ['18', '19'],
  '21': ['19', '20'],
  '22': ['18', '21'],
  '23': [],
  '24': ['22', '23'],
  '25a': [], '25b': [], '25c': [],
  '25d': ['25a', '25b', '25c'],
  '26': [],
  '27a': ['1z', '1i', '11b'],
  '28': ['1z', '11b', '19'],
  '29': ['11b'],
  '30': ['11b'],
  '31': ['11b'],
  '32': ['27a', '28', '29', '30', '31'],
  '33': ['25d', '26', '32'],
  '34': ['33', '24'],
  '35a': ['34', '36'],
  '36': ['34'],
  '37': ['24', '33'],
  '38': ['24', '33'],
};

const FORM_1040_2024_ID_MAP: Readonly<Record<string, string | null>> = {
  '7a': '7',
  '11a': '11',
  '11b': '11',
  '12e': '12',
  '13a': '13',
  '13b': null,
  '27a': '27',
  '30': null,
};

function map2024LineId(lineId: string): string | null {
  return Object.prototype.hasOwnProperty.call(FORM_1040_2024_ID_MAP, lineId)
    ? FORM_1040_2024_ID_MAP[lineId]
    : lineId;
}

/** Returns `null` only when this registered line has no explicit mapping. */
export function getFederalReturnLineDependencies(
  taxYear: number,
  lineId: string,
): readonly string[] | null {
  if (taxYear === 2024) {
    const canonical2025Id = Object.entries(FORM_1040_2024_ID_MAP)
      .find(([, annualId]) => annualId === lineId)?.[0] ?? lineId;
    const dependencies = FORM_1040_2025_DEPENDENCIES[canonical2025Id];
    return dependencies?.map(map2024LineId).filter((dependency): dependency is string => dependency !== null) ?? null;
  }

  if (taxYear === 2025) {
    return FORM_1040_2025_DEPENDENCIES[lineId] ?? null;
  }

  if (taxYear !== 2026) return null;

  switch (lineId) {
    case '12f': return ['11b'];
    case '13a': return ['11b'];
    case '13b': return ['11b', '12e', '12f', '13a'];
    case '14': return ['12e', '12f', '13a', '13b'];
    case '24a': return ['22', '23'];
    case '24b': return [];
    case '24c': return ['24a', '24b'];
    case '32a': return ['27a', '28', '29', '30', '31'];
    case '32b': return [];
    case '32c': return ['32a', '32b'];
    case '33': return ['25d', '26', '32c'];
    case '34': return ['33', '24c'];
    case '37': return ['24c', '33'];
    case '38': return ['24c', '33'];
    default: {
      const dependencies = FORM_1040_2025_DEPENDENCIES[lineId];
      if (!dependencies) return null;
      return dependencies.map((dependency) => {
        if (dependency === '24') return '24c';
        if (dependency === '32') return '32c';
        if (dependency === '13a') return '13b';
        if (dependency === '13b') return '13a';
        return dependency;
      });
    }
  }
}
