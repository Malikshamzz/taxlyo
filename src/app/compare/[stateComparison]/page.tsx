type ComparePageProps = {
  params: Promise<{
    stateComparison: string;
  }>;
};

export default async function ComparePage({
  params,
}: ComparePageProps) {
  const resolvedParams = await params;

  const slug = resolvedParams.stateComparison;

  const formattedSlug = slug
    .split("-")
    .map(
      (word) => word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ");

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="space-y-4">
        <span className="text-sm text-muted-foreground">
          State Comparison
        </span>

        <h1 className="text-4xl font-bold tracking-tight">
          {formattedSlug}
        </h1>

        <p className="max-w-2xl text-muted-foreground">
          Analyze tax impact, deductions, residency rules,
          and freelancer obligations between states.
        </p>
      </div>
    </main>
  );
}