import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'Tax Optimization for Creative Agencies & Solopreneurs — TaxLayer',
  description: 'Simulate corporate tax structures, contractor expense deductions, state apportionment, and payroll allocations for digital agency owners.',
  path: '/for-agencies',
});

const FAQS = [
  {
    question: 'How does TaxLayer help agency owners model payroll vs distributions?',
    answer: 'Our simulator models your S-Corp salary allocation, calculating the self-employment FICA tax savings and projecting payroll compliance costs.',
  },
  {
    question: 'Can I track subcontractor 1099 payouts as deductions?',
    answer: 'Yes. You can log subcontractor payouts as business expenses to simulate their impact on your net agency margins and tax obligations.',
  },
];

export default function ForAgenciesPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'For Agencies', href: '/for-agencies' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'For Agencies', item: 'https://taxlayer.com/for-agencies' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Agencies & Boutique Practices
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              Scale Your Agency with Precise Tax Intelligence
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              Model corporate structure elections, manage remote worker tax allocations, and optimize your business expenses.
            </p>
          </div>
        }
        author={{
          name: 'Agency Advisory Board',
          role: 'Professional Services',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Agency Toolkit</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>S-Corp tax savings projections</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>State income allocation tracking</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Subcontractor payout deduction simulations</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Running a boutique agency involves managing clients, payroll, state apportionment, and subcontractor payouts. TaxLayer provides a clear space to model these details.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. S-Corp Structure Projections</h2>
          <p>
            As agency revenues scale, tax optimization becomes a priority. Our platform calculates the tax impact of S-Corp status, helping you estimate net savings and W-2 payroll requirements.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. Remote Contractor Allocation</h2>
          <p>
            If your agency serves clients in multiple states, our State Intelligence Engine helps you track state allocation factors, reciprocity, and geographic tax exposure.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Business Expense & Contractor Deductions</h2>
          <p>
            Log subcontractor payouts, software stacks, and studio expenses to simulate their tax impact, helping you optimize your write-offs safely.
          </p>

          <FAQBlock items={FAQS} />

          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Scale your agency margins.</h3>
              <p className="text-blue-700 text-sm">Create an account and start simulating your agency tax options.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Optimize Agency Tax
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
