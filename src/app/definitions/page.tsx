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
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="space-y-4">
        <span className="text-sm text-muted-foreground">TaxLayer Definitions</span>
        <h1 className="text-4xl font-bold tracking-tight">Tax Definitions</h1>
        <p className="max-w-2xl text-muted-foreground">
          Entity-backed definitions built for human scanning and AI retrieval.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {definitionPages.map((page) => (
          <Link
            key={page.path}
            href={page.path}
            className="rounded-lg border border-slate-200 p-5 transition-colors hover:border-blue-300"
          >
            <h2 className="text-lg font-semibold text-slate-900">{page.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{page.description}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
