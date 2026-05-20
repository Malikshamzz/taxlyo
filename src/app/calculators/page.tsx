import type { Metadata } from 'next';
import Link from 'next/link';
import { generateAuthorityMetadata, getAuthorityPages } from '@/features/seo';

const calculatorPages = getAuthorityPages('calculator');

const fallbackMetadata: Metadata = {
  title: 'Tax Calculators',
  description: 'TaxLayer calculator pages for freelancer, self-employment, and state tax planning.',
  alternates: {
    canonical: '/calculators',
  },
};

export default function CalculatorsPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="space-y-4">
        <span className="text-sm text-muted-foreground">TaxLayer Calculators</span>
        <h1 className="text-4xl font-bold tracking-tight">Tax Calculators</h1>
        <p className="max-w-2xl text-muted-foreground">
          Calculator-first authority pages for freelancer, self-employment, and state tax planning.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {calculatorPages.map((page) => (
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

export function generateMetadata(): Metadata {
  const primary = calculatorPages[0];

  return primary
    ? generateAuthorityMetadata({
        ...primary,
        path: '/calculators',
        title: 'Tax Calculators',
        metaTitle: 'Tax Calculators for Freelancers and Self-Employed Workers',
        description: 'TaxLayer calculator pages for freelancer, self-employment, and state tax planning.',
      })
    : fallbackMetadata;
}
