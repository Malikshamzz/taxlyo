import {
  createFederalReturnLineInventory,
  type FederalReturnLineInventoryEntry,
} from './form-1040-line-inventory';

export type FederalReturnDependencyNode =
  | {
    readonly id: string;
    readonly kind: 'form_1040_line';
    readonly line: string;
    readonly label: string;
    readonly status: 'not_reconciled';
  }
  | {
    readonly id: string;
    readonly kind: 'declared_input_reference';
    readonly line: string;
    readonly label: string;
    readonly status: 'unresolved';
  };

export interface FederalReturnDependencyEdge {
  /** Dependency node ID. */
  readonly from: string;
  /** Dependent Form 1040 line node ID. */
  readonly to: string;
  readonly kind: 'form_1040_line' | 'declared_input_reference';
}

export interface FederalReturnDependencyGraph {
  readonly contractVersion: 'form-1040-dependency-graph-v1';
  readonly taxYear: number;
  readonly status: 'not_released' | 'draft_only' | 'unsupported_year' | 'invalid_graph';
  readonly scope: 'form_1040_line_dependencies_and_declared_input_references';
  readonly calculationPermitted: false;
  readonly authority: ReturnType<typeof createFederalReturnLineInventory>['authority'];
  readonly nodes: readonly FederalReturnDependencyNode[];
  readonly edges: readonly FederalReturnDependencyEdge[];
  /** Stable topological order for the Form 1040 lines, excluding unresolved input nodes. */
  readonly topologicalLineOrder: readonly string[];
  readonly formLineDependencyEdgeCount: number;
  readonly declaredInputReferenceCount: number;
  readonly missingLineDependencyReferences: readonly { readonly line: string; readonly dependency: string }[];
  readonly duplicateLineDependencyCount: number;
  readonly cyclicLineIds: readonly string[];
  readonly blockers: readonly string[];
}

function lineNodeId(line: string): string {
  return `form1040:${line}`;
}

function inputNodeId(line: string, inputIndex: number): string {
  return `input:${line}:${inputIndex}`;
}

function topologicalOrder(lines: readonly FederalReturnLineInventoryEntry[]): {
  order: readonly string[];
  cyclicLineIds: readonly string[];
} {
  const lineIds = new Set(lines.map(({ line }) => line));
  const orderIndex = new Map(lines.map(({ line }, index) => [line, index]));
  const indegree = new Map(lines.map(({ line }) => [line, 0]));
  const dependents = new Map(lines.map(({ line }) => [line, new Set<string>()]));

  for (const line of lines) {
    for (const dependency of new Set(line.form1040LineDependencies)) {
      if (!lineIds.has(dependency)) continue;
      dependents.get(dependency)?.add(line.line);
      indegree.set(line.line, (indegree.get(line.line) ?? 0) + 1);
    }
  }

  const ready = lines
    .map(({ line }) => line)
    .filter((line) => indegree.get(line) === 0);
  const order: string[] = [];

  while (ready.length > 0) {
    ready.sort((left, right) => (orderIndex.get(left) ?? 0) - (orderIndex.get(right) ?? 0));
    const line = ready.shift();
    if (line === undefined) break;
    order.push(line);
    for (const dependent of dependents.get(line) ?? []) {
      const nextIndegree = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, nextIndegree);
      if (nextIndegree === 0) ready.push(dependent);
    }
  }

  const cyclicLineIds = lines
    .map(({ line }) => line)
    .filter((line) => (indegree.get(line) ?? 0) > 0);
  return { order, cyclicLineIds };
}

/**
 * Builds a deterministic Form 1040 line-order graph. Declared supporting-form
 * references remain unresolved labels: this graph does not establish source
 * completeness or model the required schedule/worksheet calculation rules.
 */
export function createFederalReturnDependencyGraph(taxYear: number): FederalReturnDependencyGraph {
  const inventory = createFederalReturnLineInventory(taxYear);
  if (inventory.status === 'unsupported_year') {
    return {
      contractVersion: 'form-1040-dependency-graph-v1',
      taxYear,
      status: 'unsupported_year',
      scope: 'form_1040_line_dependencies_and_declared_input_references',
      calculationPermitted: false,
      authority: null,
      nodes: [],
      edges: [],
      topologicalLineOrder: [],
      formLineDependencyEdgeCount: 0,
      declaredInputReferenceCount: 0,
      missingLineDependencyReferences: [],
      duplicateLineDependencyCount: 0,
      cyclicLineIds: [],
      blockers: inventory.blockers,
    };
  }

  const lineIdSet = new Set(inventory.lines.map(({ line }) => line));
  const nodes: FederalReturnDependencyNode[] = inventory.lines.map((line) => ({
    id: lineNodeId(line.line),
    kind: 'form_1040_line',
    line: line.line,
    label: line.label,
    status: line.status,
  }));
  const edges: FederalReturnDependencyEdge[] = [];
  const missingLineDependencyReferences: Array<{ line: string; dependency: string }> = [];
  let duplicateLineDependencyCount = 0;

  for (const line of inventory.lines) {
    const seenDependencies = new Set<string>();
    for (const dependency of line.form1040LineDependencies) {
      if (seenDependencies.has(dependency)) duplicateLineDependencyCount += 1;
      seenDependencies.add(dependency);
      if (!lineIdSet.has(dependency)) {
        missingLineDependencyReferences.push({ line: line.line, dependency });
        continue;
      }
      edges.push({
        from: lineNodeId(dependency),
        to: lineNodeId(line.line),
        kind: 'form_1040_line',
      });
    }

    line.inputs.forEach((label, inputIndex) => {
      const id = inputNodeId(line.line, inputIndex);
      nodes.push({
        id,
        kind: 'declared_input_reference',
        line: line.line,
        label,
        status: 'unresolved',
      });
      edges.push({ from: id, to: lineNodeId(line.line), kind: 'declared_input_reference' });
    });
  }

  const { order, cyclicLineIds } = topologicalOrder(inventory.lines);
  const invalid = inventory.lines.some((line) => line.dependencyMappingStatus !== 'mapped')
    || missingLineDependencyReferences.length > 0
    || duplicateLineDependencyCount > 0
    || cyclicLineIds.length > 0;

  return {
    contractVersion: 'form-1040-dependency-graph-v1',
    taxYear,
    status: invalid ? 'invalid_graph' : inventory.status,
    scope: 'form_1040_line_dependencies_and_declared_input_references',
    calculationPermitted: false,
    authority: inventory.authority,
    nodes,
    edges,
    topologicalLineOrder: order,
    formLineDependencyEdgeCount: edges.filter(({ kind }) => kind === 'form_1040_line').length,
    declaredInputReferenceCount: edges.filter(({ kind }) => kind === 'declared_input_reference').length,
    missingLineDependencyReferences,
    duplicateLineDependencyCount,
    cyclicLineIds,
    blockers: [
      ...(invalid ? ['The registered Form 1040 line graph has a missing mapping, invalid reference, duplicate edge, or cycle.'] : []),
      ...(inventory.status === 'draft_only'
        ? ['The 2026 Form 1040 graph is based on an early-release draft and is not for filing.']
        : []),
      'Declared source and worksheet references are unresolved labels; required schedules, worksheet rules, elections, and source coverage are not fully represented or validated by this graph.',
      'Every Form 1040 line remains unreconciled. This graph provides ordering evidence only and cannot calculate or permit a return amount.',
    ],
  };
}
