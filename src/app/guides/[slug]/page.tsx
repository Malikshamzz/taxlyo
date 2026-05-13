type GuidePageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export default async function GuidePage({
  params,
}: GuidePageProps) {
  const { slug } = await params;

  const formattedSlug = slug
    .split("-")
    .map(
      (word) => word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ");

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <article className="space-y-4">
        <span className="text-sm text-muted-foreground">
          Tax Guide
        </span>

        <h1 className="text-4xl font-bold tracking-tight">
          {formattedSlug}
        </h1>

        <p className="max-w-2xl text-muted-foreground">
          Educational tax insights, deduction strategies,
          and freelancer optimization techniques.
        </p>
      </article>
    </main>
  );
}
