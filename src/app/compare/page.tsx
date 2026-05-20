import type { Metadata } from 'next';
import Link from 'next/link';
import { getAuthorityPages } from '@/features/seo';

const comparisonPages = getAuthorityPages('comparison');

export const metadata: Metadata = {
  title: 'Compare State Taxes',
  description: 'Compare state tax contexts for freelancers, remote workers, 1099 income, and LLC owners.',
  alternates: {
    canonical: '/compare',
  },
};

export default function CompareIndexPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="space-y-4">
        <span className="text-sm text-muted-foreground">TaxLayer Compare</span>
        <h1 className="text-4xl font-bold tracking-tight">Compare State Taxes</h1>
        <p className="max-w-2xl text-muted-foreground">
          Compare freelancer taxes, residency rules, deductions, and estimated obligations across states.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {comparisonPages.map((page) => (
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
