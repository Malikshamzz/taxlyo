import type { Metadata } from 'next';
import Link from 'next/link';
import { generateAuthorityMetadata, getAuthorityPages } from '@/features/seo';

const calculatorPages = getAuthorityPages('calculator');

const fallbackMetadata: Metadata = {
  title: 'Tax Calculators',
  description: 'Taxlyo calculator pages for freelancer, self-employment, and state tax planning.',
  alternates: {
    canonical: '/calculators',
  },
};

export default function CalculatorsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-[0.18em] text-primary">Taxlyo Calculators</p>
        <h1 className="text-4xl font-bold tracking-tight text-foreground">Tax Calculators</h1>
        <p className="max-w-2xl text-muted-foreground">
          Calculator-first authority pages for freelancer, self-employment, and state tax planning.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {calculatorPages.map((page) => (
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

export function generateMetadata(): Metadata {
  const primary = calculatorPages[0];

  return primary
    ? generateAuthorityMetadata({
        ...primary,
        path: '/calculators',
        title: 'Tax Calculators',
        metaTitle: 'Tax Calculators for Freelancers and Self-Employed Workers',
        description: 'Taxlyo calculator pages for freelancer, self-employment, and state tax planning.',
      })
    : fallbackMetadata;
}
