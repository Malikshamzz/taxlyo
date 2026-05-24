import Link from 'next/link';
import { ArrowRight, BarChart3, FileCheck2, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '@/components/brand/brand-logo';

const HIGHLIGHTS = [
  {
    title: 'Guided tax setup',
    description: 'Profile-aware onboarding routes every user into the right tax workspace.',
    icon: ShieldCheck,
  },
  {
    title: 'Decision dashboards',
    description: 'Compare scenarios, deductions, payments, and state tax exposure in one view.',
    icon: BarChart3,
  },
  {
    title: 'Audit-ready records',
    description: 'Keep returns, documents, reports, and supporting evidence organized.',
    icon: FileCheck2,
  },
];

export default function MarketingPage() {
  return (
    <>
      <section className="border-b border-border bg-secondary/50">
        <div className="mx-auto flex min-h-[calc(100vh-8rem)] w-full max-w-5xl flex-col items-center justify-center px-4 py-16 text-center sm:px-6 lg:px-8">
          <BrandLogo
            priority
            showText={false}
            imageClassName="mb-8 size-28 rounded-2xl shadow-xl"
          />
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-primary">
            Enterprise tax management
          </p>
          <h1 className="max-w-4xl text-4xl font-semibold tracking-normal text-primary sm:text-6xl">
            TaxLayer
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground sm:text-xl">
            File, track, and optimize tax work with a system built for guided onboarding,
            clean dashboards, and year-round planning.
          </p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/auth/register"
              className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              Start your setup <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/guides"
              className="inline-flex items-center justify-center rounded-md border border-border bg-background px-6 py-3 text-sm font-medium text-foreground hover:bg-muted"
            >
              View tax guides
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-7xl gap-4 px-4 py-10 sm:px-6 md:grid-cols-3 lg:px-8">
        {HIGHLIGHTS.map((item) => (
          <article key={item.title} className="rounded-lg border border-border bg-card p-6 shadow-sm">
            <item.icon className="mb-5 size-6 text-primary" />
            <h2 className="text-lg font-semibold">{item.title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {item.description}
            </p>
          </article>
        ))}
      </section>
    </>
  );
}
