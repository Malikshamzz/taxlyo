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
    <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-[0.18em] text-primary">State Tax Intelligence</p>
        <h1 className="text-4xl font-bold tracking-tight text-foreground">State Tax Intelligence</h1>
        <p className="max-w-2xl text-muted-foreground">
          State-specific freelancer tax guides, comparison context, and entity-aware planning pages.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {statePages.map((page) => (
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
