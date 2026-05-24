import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'TaxLayer Methodology — How We Calculate',
  description: 'Detailed explanation of our deterministic tax engine, data models, state intelligence, and simulation pathways.',
  path: '/methodology',
});

const FAQS = [
  {
    question: 'How up-to-date are the tax rates used in calculations?',
    answer: 'We scan state department of revenue updates and federal tax bulletins on a weekly schedule. If a tax law or rate is enacted or modified, our compliance team updates the deterministic logic models immediately.',
  },
  {
    question: 'How do you calculate state residency and relocation savings?',
    answer: 'Our state engine simulates residency based on physical presence thresholds, local source income rules, and standard deductions for each jurisdiction, giving you side-by-side geographic projections.',
  },
];

export default function MethodologyPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Methodology', href: '/methodology' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Methodology', item: 'https://taxlayer.com/methodology' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Logic & Equations
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              TaxLayer Calculation Methodology
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              We separate AI generation from calculation logic. Here is the step-by-step methodology behind our simulation outputs, readiness scores, and state-aware recommendations.
            </p>
          </div>
        }
        author={{
          name: 'Calculation Engineering Group',
          role: 'Deterministic Systems',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Engine Specs</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex flex-col gap-1">
                <span className="font-bold text-slate-900">Tax Engine:</span>
                <span>Deterministic rules-based</span>
              </li>
              <li className="flex flex-col gap-1">
                <span className="font-bold text-slate-900">State Models:</span>
                <span>50 states + DC coverage</span>
              </li>
              <li className="flex flex-col gap-1">
                <span className="font-bold text-slate-900">Validation:</span>
                <span>Continuous regression pipelines</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Tax calculation software must have a clear separation of concerns. At TaxLayer, we do not let AI models perform tax math. Instead, we use a robust rules engine built with TypeScript, where tax regulations are encoded as immutable mathematical functions.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. Core Engine Framework</h2>
          <p>
            The TaxLayer platform utilizes four distinct computational engines to generate your financial readiness score:
          </p>
          <div className="grid gap-6 sm:grid-cols-2 my-8">
            <div className="p-6 border border-slate-100 rounded-3xl bg-slate-50">
              <h3 className="font-extrabold text-slate-900 mb-2">Tax Engine</h3>
              <p className="text-sm text-slate-600">Calculates exact federal brackets, self-employment FICA taxes, and state income liabilities based on user-input profiles.</p>
            </div>
            <div className="p-6 border border-slate-100 rounded-3xl bg-slate-50">
              <h3 className="font-extrabold text-slate-900 mb-2">Simulation Engine</h3>
              <p className="text-sm text-slate-600">Compares alternative pathways such as S-Corp corporate structure election vs Sole Proprietorship filings.</p>
            </div>
            <div className="p-6 border border-slate-100 rounded-3xl bg-slate-50">
              <h3 className="font-extrabold text-slate-900 mb-2">Deduction Engine</h3>
              <p className="text-sm text-slate-600">Cross-checks expense classifications against IRS Publication 535 rules to assess write-off eligibility.</p>
            </div>
            <div className="p-6 border border-slate-100 rounded-3xl bg-slate-50">
              <h3 className="font-extrabold text-slate-900 mb-2">State Intelligence</h3>
              <p className="text-sm text-slate-600">Evaluates multi-state sourcing, allocation factors, and filing rules for remote contractors.</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. How We Calculate Tax Readiness</h2>
          <p>
            The Tax Readiness Score is determined programmatically by scanning your financial records for three indicators:
          </p>
          <ol className="list-decimal pl-6 space-y-3">
            <li><strong>Data Completeness:</strong> Have you categorized all 1099 contracts and deduction receipts?</li>
            <li><strong>Deduction Confidence:</strong> What percentage of write-offs are at low audit risk based on IRS guidelines?</li>
            <li><strong>Estimated Payments:</strong> Are you on track to meet safe harbor requirements to avoid quarterly underpayment penalties?</li>
          </ol>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Vetting and Integrity Vow</h2>
          <p>
            Our code is open to strict engineering validation checks. We verify our mathematical modules daily using simulated user personas representing freelancers with different income bands, S-Corps, and multi-state contracts.
          </p>

          <FAQBlock items={FAQS} />

          <div className="mt-12 p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Curious to see the calculations live?</h3>
              <p className="text-blue-700 text-sm">Simulate your optimization index using our decision engine.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Launch Tax Engine
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
