type Phase3FactRow = Readonly<Record<string, unknown>>;

/**
 * A boolean stored in `documentation_verified` has no reviewer identity or
 * field-level source reconciliation attached to it. Keep every positive
 * assertion review-only until that evidence model exists.
 */
export function phase3DocumentationVerificationBlockers(
  expenses: readonly Phase3FactRow[],
  vehicles: readonly Phase3FactRow[],
): string[] {
  const assertedCount = [...expenses, ...vehicles]
    .filter((row) => row.documentation_verified === true)
    .length;

  return assertedCount === 0
    ? []
    : [`${assertedCount} Phase 3 expense/vehicle record(s) assert documentation_verified=true, but this boolean does not identify a reviewer or establish field-level source-document reconciliation.`];
}
