export function SimulationSkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-[420px_1fr]">
      <div className="h-96 animate-pulse rounded-lg bg-muted" />
      <div className="h-96 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
