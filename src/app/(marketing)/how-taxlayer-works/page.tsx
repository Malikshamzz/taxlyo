import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'How TaxLayer Works — Proactive Tax Planning',
  description: 'Learn how to simulate tax scenarios, discover deductions, compare states, and optimize S-Corp structure.',
  path: '/how-taxlayer-works',
});

const FAQS = [
  {
    question: 'How long does onboarding take?',
    answer: 'Our guided setup takes less than 5 minutes. We ask for basic details about your self-employment income, business structure, and state residency to personalize your simulation workspace.',
  },
  {
    question: 'Does TaxLayer connect to my bank account?',
    answer: 'We offer secure integrations to track income. Alternatively, you can input your revenue and expense indicators manually to run quick simulations.',
  },
];

export default function HowItWorksPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'How It Works', href: '/how-taxlayer-works' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'How It Works', item: 'https://taxlayer.com/how-taxlayer-works' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Clear & Visual Workflow
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              How TaxLayer Works
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              Understand your tax obligations and plan ahead. Learn how our decision engine helps you make optimized choices.
            </p>
          </div>
        }
        author={{
          name: 'Product Design Group',
          role: 'User Onboarding & Flow',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Product Core</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Proactive simulation workspaces</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>No messy filing software clutter</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Real-time state and federal comparisons</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-12">
          <p className="text-slate-600">
            Filing software is built to look backwards at what you already owe. TaxLayer is built to look forward, showing you how your decisions today will affect your tax liability tomorrow. Here is how our platform works:
          </p>

          {/* Steps Grid */}
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row gap-8 items-start p-8 border border-slate-100 bg-slate-50 rounded-3xl">
              <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xl shrink-0">
                1
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-bold text-slate-900">Build Your Financial Profile</h3>
                <p className="text-slate-600 text-sm leading-relaxed">
                  Start by entering your self-employment details: state, income range, business structure (Sole Prop, LLC, or S-Corp), and deduction categories. Our system dynamically loads the correct state and federal regulations.
                </p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-8 items-start p-8 border border-slate-100 bg-slate-50 rounded-3xl">
              <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xl shrink-0">
                2
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-bold text-slate-900">Run Proactive Simulations</h3>
                <p className="text-slate-600 text-sm leading-relaxed">
                  Use our slider interfaces to adjust your projected revenue, discover deductible expenses, and run S-Corp comparison scenarios. Our system projects FICA, federal, and state income taxes in real-time.
                </p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-8 items-start p-8 border border-slate-100 bg-slate-50 rounded-3xl">
              <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xl shrink-0">
                3
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-bold text-slate-900">Make Informed Decisions</h3>
                <p className="text-slate-600 text-sm leading-relaxed">
                  Export simulation dashboards to review with your CPA, execute quarterly safe-harbor tax estimates, and implement structural changes to optimize your taxes.
                </p>
              </div>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">4. Interactive Readiness Scoring</h2>
          <p>
            Your dashboard displays a real-time <strong>Tax Readiness Score</strong>. This score assesses how audit-proof your deduction records are, how accurately your quarterly payments are calculated, and how optimized your current state tax allocation is.
          </p>

          <FAQBlock items={FAQS} />

          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Ready to start?</h3>
              <p className="text-blue-700 text-sm">Create an account and build your tax workspace in under 5 minutes.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Start Free Setup
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
