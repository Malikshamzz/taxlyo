import type { Metadata } from 'next';
import Link from 'next/link';
import { getAuthorityPages } from '@/features/seo';

const guidePages = getAuthorityPages('guide');

export const metadata: Metadata = {
  title: 'TaxLayer Guides',
  description: 'Deep tax guides for freelancers, 1099 workers, creators, and small business owners.',
  alternates: {
    canonical: '/guides',
  },
};

export default function GuidesPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">TaxLayer Guides</h1>
        <p className="max-w-2xl text-muted-foreground">
          Deep expertise pages connected to TaxLayer&apos;s semantic authority graph.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {guidePages.map((page) => (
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
