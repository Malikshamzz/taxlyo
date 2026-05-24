import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'Tax Simulations & Optimization — TaxLayer',
  description: 'Simulate business expense scenarios, S-Corp transitions, and quarterly estimates in real-time.',
  path: '/tax-intelligence',
});

const FAQS = [
  {
    question: 'What types of tax simulations can I run?',
    answer: 'You can run S-Corp corporate structure evaluations, state-to-state relocation projections, business expense write-off analyses, and quarterly safe harbor estimates.',
  },
  {
    question: 'How does S-Corp optimization work?',
    answer: 'Our engine calculates the self-employment tax savings of an S-Corp structure by dividing your business income into salary and shareholder distributions, factoring in payroll costs.',
  },
];

export default function TaxIntelligencePage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Tax Intelligence', href: '/tax-intelligence' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Tax Intelligence', item: 'https://taxlayer.com/tax-intelligence' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Decision Optimization
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              Tax Simulations & Optimization
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              Run real-time simulations to find opportunities, reduce liability, and build tax readiness.
            </p>
          </div>
        }
        author={{
          name: 'Calculation Engineering Group',
          role: 'Projections & Optimizations',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Simulators</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>S-Corp corporate structure projections</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Quarterly tax estimate planning</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Deduction discovery modeling</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Self-employed professionals often miss out on optimization opportunities because they lack the tools to model different scenarios. TaxLayer provides a clear, real-time simulation space to test financial adjustments.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. S-Corp Optimization Engine</h2>
          <p>
            Forming an S-Corp can significantly reduce self-employment tax liability, but it requires paying a reasonable W-2 salary. Our engine calculates the optimal salary-to-distribution ratio for your business, showing you the projected net savings and payroll costs side-by-side.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. Real-Time Deduction Planning</h2>
          <p>
            Simulate the tax impact of major business investments before you spend. You can:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li><strong>Model Capital Purchases:</strong> Project depreciation write-offs (Section 179) for gear, vehicles, or software.</li>
            <li><strong>Classify Write-Offs:</strong> Assess your deduction categories against IRS audit risk thresholds.</li>
            <li><strong>Estimate Net Costs:</strong> Calculate the post-tax net cost of any business expense.</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Estimated Payments & Safe Harbor Planning</h2>
          <p>
            Avoid IRS underpayment penalties. Our system projects your quarterly payment obligations in real-time, helping you maintain safe harbor compliance.
          </p>

          <FAQBlock items={FAQS} />

          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Run S-Corp and deduction simulations.</h3>
              <p className="text-blue-700 text-sm">Calculate your projected savings using our interactive simulator.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Simulate Savings
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
