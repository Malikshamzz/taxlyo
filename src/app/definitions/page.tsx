import type { Metadata } from 'next';
import Link from 'next/link';
import { getAuthorityPages } from '@/features/seo';

const definitionPages = getAuthorityPages('definition');

export const metadata: Metadata = {
  title: 'Tax Definitions',
  description: 'AI-readable tax definitions for freelancers, 1099 workers, and small business owners.',
  alternates: {
    canonical: '/definitions',
  },
};

export default function DefinitionsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-[0.18em] text-primary">Taxlyo Definitions</p>
        <h1 className="text-4xl font-bold tracking-tight text-foreground">Tax Definitions</h1>
        <p className="max-w-2xl text-muted-foreground">
          Entity-backed definitions built for human scanning and AI retrieval.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {definitionPages.map((page) => (
          <Link
            key={page.path}
            href={page.path}
            className="taxlyo-panel rounded-2xl p-5 transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg"
          >
            <h2 className="text-lg font-semibold text-foreground">{page.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{page.description}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
