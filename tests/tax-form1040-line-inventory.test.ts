import { describe, expect, it } from 'vitest';
import {
  createFederalReturnLineInventory,
  FORM_1040_2024_AMOUNT_LINE_IDS,
  FORM_1040_2024_SOURCE,
  FORM_1040_2024_NON_AMOUNT_LINE_SLOTS,
  FORM_1040_2025_AMOUNT_LINE_IDS,
  FORM_1040_2025_SOURCE,
  FORM_1040_2026_DRAFT_AMOUNT_LINE_IDS,
  FORM_1040_2026_DRAFT_SOURCE,
} from '@/engines/tax/accuracy/form-1040-line-inventory';
import { createFederalReturnDependencyGraph } from '@/engines/tax/accuracy/form-1040-dependency-graph';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

const independentlyRecorded2024AmountLines = [
  '1a', '1b', '1c', '1d', '1e', '1f', '1g', '1h', '1i', '1z',
  '2a', '2b', '3a', '3b', '4a', '4b', '5a', '5b', '6a', '6b', '7',
  '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18',
  '19', '20', '21', '22', '23', '24', '25a', '25b', '25c', '25d',
  '26', '27', '28', '29', '31', '32', '33', '34', '35a', '36', '37', '38',
] as const;

const independentlyRecorded2025AmountLines = [
  '1a', '1b', '1c', '1d', '1e', '1f', '1g', '1h', '1i', '1z',
  '2a', '2b', '3a', '3b', '4a', '4b', '5a', '5b', '6a', '6b', '7a',
  '8', '9', '10', '11a', '11b', '12e', '13a', '13b', '14', '15',
  '16', '17', '18', '19', '20', '21', '22', '23', '24',
  '25a', '25b', '25c', '25d', '26', '27a', '28', '29', '30', '31',
  '32', '33', '34', '35a', '36', '37', '38',
] as const;

const independentlyRecorded2026DraftAmountLines = [
  '1a', '1b', '1c', '1d', '1e', '1f', '1g', '1h', '1i', '1z',
  '2a', '2b', '3a', '3b', '4a', '4b', '5a', '5b', '6a', '6b', '7a',
  '8', '9', '10', '11a', '11b', '12e', '12f', '13a', '13b', '14', '15',
  '16', '17', '18', '19', '20', '21', '22', '23', '24a', '24b', '24c',
  '25a', '25b', '25c', '25d', '26', '27a', '28', '29', '30', '31',
  '32a', '32b', '32c', '33', '34', '35a', '36', '37', '38',
] as const;

describe('Form 1040 line inventory', () => {
  it.each([
    { year: 2024, source: FORM_1040_2024_SOURCE, expectedLines: independentlyRecorded2024AmountLines, exportedLines: FORM_1040_2024_AMOUNT_LINE_IDS, count: 54 },
    { year: 2025, source: FORM_1040_2025_SOURCE, expectedLines: independentlyRecorded2025AmountLines, exportedLines: FORM_1040_2025_AMOUNT_LINE_IDS, count: 57 },
    { year: 2026, source: FORM_1040_2026_DRAFT_SOURCE, expectedLines: independentlyRecorded2026DraftAmountLines, exportedLines: FORM_1040_2026_DRAFT_AMOUNT_LINE_IDS, count: 62 },
  ])('maps every $year Form 1040 amount line to its exact-year IRS source', ({ year, source, expectedLines, exportedLines, count }) => {
    const inventory = createFederalReturnLineInventory(year);
    const lineIds = inventory.lines.map(({ line }) => line);

    expect(inventory.authority).toBe(source);
    expect(inventory.authority?.url).toBe(source.url);
    expect(lineIds).toEqual(expectedLines);
    expect(exportedLines).toEqual(expectedLines);
    expect(new Set(lineIds).size).toBe(lineIds.length);
    expect(inventory.lineCount).toBe(count);
    expect(inventory.unreconciledLineCount).toBe(count);
    for (const authority of [FORM_1040_2024_SOURCE, FORM_1040_2025_SOURCE, FORM_1040_2026_DRAFT_SOURCE]) {
      expectRetainedTaxAuthorityMatchesSnapshot(authority);
    }
  });

  it.each([2024, 2025])('keeps all $year final-form lines unreconciled and calculation disabled', (year) => {
    const inventory = createFederalReturnLineInventory(year);

    expect(inventory.status).toBe('not_released');
    expect(inventory.calculationPermitted).toBe(false);
    expect(inventory.unreconciledLineCount).toBe(inventory.lineCount);
    expect(inventory.lines.every((line) => line.status === 'not_reconciled')).toBe(true);
    expect(inventory.blockers.join(' ')).toMatch(/no released calculation graph/i);
  });

  it('documents the reserved 2024 line 30 separately from monetary amount lines', () => {
    const inventory = createFederalReturnLineInventory(2024);

    expect(inventory.lineCount).toBe(54);
    expect(inventory.lines.map(({ line }) => line)).not.toContain('30');
    expect(inventory.excludedNonAmountLineSlots).toEqual(FORM_1040_2024_NON_AMOUNT_LINE_SLOTS);
    expect(inventory.excludedNonAmountLineSlots).toEqual([
      { line: '30', label: 'Reserved for future use' },
    ]);
  });

  it('keeps the 2026 draft inventory visibly draft-only and unreconciled', () => {
    const inventory = createFederalReturnLineInventory(2026);

    expect(inventory.status).toBe('draft_only');
    expect(inventory.authority?.sourceStatus).toBe('early_release_draft');
    expect(inventory.calculationPermitted).toBe(false);
    expect(inventory.unreconciledLineCount).toBe(62);
    expect(inventory.lines.every((line) => line.status === 'not_reconciled')).toBe(true);
    expect(inventory.blockers.join(' ')).toMatch(/draft and must not be filed/i);
    expect(inventory.lines.find(({ line }) => line === '24b')).toMatchObject({
      inputs: ['Form 1062, line 15; qualified farmland sale election'],
      existingEvidence: 'no_released_line_path',
    });
    expect(inventory.lines.find(({ line }) => line === '32b')).toMatchObject({
      inputs: ['Schedule 3-A, line 6; federal public-benefit eligibility determination'],
      existingEvidence: 'no_released_line_path',
    });
  });

  it.each([2023, 2027])('returns no inventory for unsupported tax year %s', (taxYear) => {
    const inventory = createFederalReturnLineInventory(taxYear);

    expect(inventory.status).toBe('unsupported_year');
    expect(inventory.authority).toBeNull();
    expect(inventory.lines).toEqual([]);
    expect(inventory.calculationPermitted).toBe(false);
  });

  it.each([2024, 2025, 2026])('builds a complete, ordered, non-executable Form 1040 line graph for %s', (taxYear) => {
    const inventory = createFederalReturnLineInventory(taxYear);
    const graph = createFederalReturnDependencyGraph(taxYear);
    const lineIds = new Set(inventory.lines.map(({ line }) => line));
    const orderIndex = new Map(graph.topologicalLineOrder.map((line, index) => [line, index]));
    const lineEdges = graph.edges.filter(({ kind }) => kind === 'form_1040_line');

    expect(graph).toMatchObject({
      contractVersion: 'form-1040-dependency-graph-v1',
      taxYear,
      status: taxYear === 2026 ? 'draft_only' : 'not_released',
      calculationPermitted: false,
      missingLineDependencyReferences: [],
      duplicateLineDependencyCount: 0,
      cyclicLineIds: [],
    });
    expect(inventory.lines.every((line) => line.dependencyMappingStatus === 'mapped')).toBe(true);
    expect(graph.topologicalLineOrder).toHaveLength(inventory.lineCount);
    expect(new Set(graph.topologicalLineOrder)).toEqual(lineIds);
    expect(lineEdges.every((edge) => {
      const dependency = edge.from.replace('form1040:', '');
      const dependent = edge.to.replace('form1040:', '');
      return lineIds.has(dependency)
        && lineIds.has(dependent)
        && (orderIndex.get(dependency) ?? -1) < (orderIndex.get(dependent) ?? -1);
    })).toBe(true);
    expect(graph.nodes.filter(({ kind }) => kind === 'form_1040_line')).toHaveLength(inventory.lineCount);
    expect(graph.nodes.filter(({ kind }) => kind === 'declared_input_reference').every(({ status }) => status === 'unresolved')).toBe(true);
    expect(graph.blockers.join(' ')).toMatch(/required schedules, worksheet rules, elections, and source coverage are not fully represented/i);
  });

  it('preserves year-specific line numbering and dependencies for the 2024 form', () => {
    const inventory = createFederalReturnLineInventory(2024);
    const lineById = new Map(inventory.lines.map((line) => [line.line, line]));

    expect(lineById.get('13')?.form1040LineDependencies).toEqual(['11', '12']);
    expect(lineById.get('32')?.form1040LineDependencies).toEqual(['27', '28', '29', '31']);
    expect(lineById.has('30')).toBe(false);
  });

  it('preserves the 2025 QBI/additional-deduction relationship and the 2026 draft line splits', () => {
    const year2025 = new Map(createFederalReturnLineInventory(2025).lines.map((line) => [line.line, line]));
    const year2026 = new Map(createFederalReturnLineInventory(2026).lines.map((line) => [line.line, line]));

    expect(year2025.get('13a')?.form1040LineDependencies).toEqual(['11b', '12e', '13b']);
    expect(year2025.get('13b')?.form1040LineDependencies).toEqual(['11b']);
    expect(year2026.get('13a')?.form1040LineDependencies).toEqual(['11b']);
    expect(year2026.get('13b')?.form1040LineDependencies).toEqual(['11b', '12e', '12f', '13a']);
    expect(year2026.get('24c')?.form1040LineDependencies).toEqual(['24a', '24b']);
    expect(year2026.get('32c')?.form1040LineDependencies).toEqual(['32a', '32b']);
    expect(year2026.get('33')?.form1040LineDependencies).toEqual(['25d', '26', '32c']);
  });

  it('returns an empty unsupported graph outside the registered years', () => {
    const graph = createFederalReturnDependencyGraph(2027);

    expect(graph.status).toBe('unsupported_year');
    expect(graph.nodes).toEqual([]);
    expect(graph.edges).toEqual([]);
    expect(graph.topologicalLineOrder).toEqual([]);
    expect(graph.calculationPermitted).toBe(false);
  });
});
