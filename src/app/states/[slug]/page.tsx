export default async function StatesPostPage({ params }: { params: Promise<{ slug: string }> }) {
type StatePageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export default async function StatePage({
  params,
}: StatePageProps) {
  const { slug } = await params;

  const formattedSlug = slug
    .split("-")
    .map(
      (word) => word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ");

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <h1 className="text-4xl font-bold tracking-tight">
        {formattedSlug} Freelancer Tax Guide
      </h1>

      <p className="mt-4 text-muted-foreground">
        State-specific freelancer tax intelligence,
        deductions, and residency insights.
      </p>
    </main>
  );
}
