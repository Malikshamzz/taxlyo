import type { Metadata } from 'next';
import Link from 'next/link';
import { getAuthorityPages } from '@/features/seo';

const statePages = getAuthorityPages('state');

export const metadata: Metadata = {
  title: 'State Tax Intelligence',
  description: 'State-specific freelancer tax guides and entity-aware tax intelligence.',
  alternates: {
    canonical: '/states',
  },
};

export default function StatesPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">State Tax Intelligence</h1>
        <p className="max-w-2xl text-muted-foreground">
          State-specific freelancer tax guides, comparison context, and entity-aware planning pages.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {statePages.map((page) => (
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
