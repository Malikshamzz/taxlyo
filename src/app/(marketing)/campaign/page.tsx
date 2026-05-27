import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, TrendingUp, Shield, Zap } from 'lucide-react';
import { BrandLogo } from '@/components/brand/brand-logo';

export const metadata: Metadata = {
  title: 'Optimize Your Tax Strategy | TaxLayer',
  description: 'A comprehensive tax management system designed to maximize deductions, streamline reporting, and provide enterprise-grade security for your financial data.',
  openGraph: {
    title: 'Optimize Your Tax Strategy | TaxLayer',
    description: 'A comprehensive tax management system designed to maximize deductions and streamline reporting.',
    type: 'website',
  },
};

const FEATURES = [
  {
    title: 'Maximum Deductions',
    description: 'Our advanced algorithms scan for every possible deduction to ensure you keep more of what you earn.',
    icon: TrendingUp,
  },
  {
    title: 'Bank-Level Security',
    description: 'Enterprise-grade encryption keeps your sensitive financial data protected at all times.',
    icon: Shield,
  },
  {
    title: 'Lightning Fast Filing',
    description: 'Streamlined workflows and intuitive design mean you can finish your taxes in record time.',
    icon: Zap,
  },
];

export default function CampaignPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-border bg-secondary/50 py-20 sm:py-32">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center px-4 text-center sm:px-6 lg:px-8">
          <BrandLogo
            priority
            showText={false}
            imageClassName="mb-8 size-24 rounded-2xl shadow-xl"
          />
          <h1 className="max-w-4xl font-heading text-5xl font-bold tracking-tight text-primary sm:text-7xl">
            Smarter Tax Management Starts Here
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground sm:text-xl">
            Experience the future of tax preparation. Our AI-driven platform ensures absolute accuracy while maximizing your returns. Get started in minutes.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Link
              href="/auth/register"
              className="inline-flex h-14 items-center justify-center gap-2 rounded-lg bg-primary px-8 text-base font-medium text-primary-foreground shadow-lg transition-all hover:bg-primary/90 hover:shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Start for Free <ArrowRight className="size-5" />
            </Link>
            <p className="text-sm text-muted-foreground sm:ml-4">
              No credit card required.
            </p>
          </div>
        </div>
      </section>

      {/* Social Proof / Trust Indicators */}
      <section className="border-b border-border bg-background py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-center text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Trusted by over 10,000 growing businesses
          </p>
          {/* Placeholder for logos, using muted text as stand-ins */}
          <div className="mt-8 flex flex-wrap justify-center gap-x-12 gap-y-8 opacity-60 grayscale filter">
            <span className="font-heading text-2xl font-bold text-foreground">Acme Corp</span>
            <span className="font-heading text-2xl font-bold text-foreground">GlobalTech</span>
            <span className="font-heading text-2xl font-bold text-foreground">Innovate Partners</span>
            <span className="font-heading text-2xl font-bold text-foreground">Nexus</span>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="bg-muted py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-heading text-3xl font-bold tracking-tight text-primary sm:text-4xl">
              Everything you need, nothing you don&apos;t
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              We&apos;ve stripped away the complexity of traditional tax software to bring you a clean, focused experience that actually helps you save.
            </p>
          </div>
          <div className="mx-auto mt-16 grid max-w-2xl grid-cols-1 gap-8 sm:mt-20 lg:max-w-none lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="flex flex-col rounded-2xl border border-border bg-card p-8 shadow-sm transition-all hover:shadow-md">
                <div className="mb-6 inline-flex size-12 items-center justify-center rounded-xl bg-primary/10">
                  <feature.icon className="size-6 text-primary" />
                </div>
                <h3 className="text-xl font-semibold text-card-foreground">
                  {feature.title}
                </h3>
                <p className="mt-4 flex-auto text-base leading-7 text-muted-foreground">
                  {feature.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA / Conversion Section */}
      <section className="relative overflow-hidden bg-primary py-24 sm:py-32 text-center">
        {/* Subtle background decoration */}
        <div className="absolute inset-0 opacity-10 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] mix-blend-overlay"></div>
        <div className="relative mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-heading text-4xl font-bold tracking-tight text-primary-foreground sm:text-5xl">
            Ready to take control of your taxes?
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-lg text-primary-foreground/80">
            Join thousands of professionals who have already upgraded their tax workflow. Setup takes less than 5 minutes.
          </p>
          <div className="mt-10 flex items-center justify-center gap-x-6">
            <Link
              href="/auth/register"
              className="rounded-lg bg-background px-8 py-4 text-base font-semibold text-primary shadow-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background"
            >
              Create Your Free Account
            </Link>
          </div>
          <div className="mt-8 flex justify-center gap-x-4 text-sm text-primary-foreground/70">
            <div className="flex items-center gap-1">
              <CheckCircle2 className="size-4" /> Cancel anytime
            </div>
            <div className="flex items-center gap-1">
              <CheckCircle2 className="size-4" /> 14-day free trial
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
