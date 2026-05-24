import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'State Tax Intelligence — Geographic Optimization',
  description: 'Simulate state-to-state tax scenarios, state tax allocation rules, and residency threshold tracking.',
  path: '/state-intelligence',
});

const FAQS = [
  {
    question: 'How does the state-to-state simulation work?',
    answer: 'Our state engine simulates state income taxes, local sourcing rules, and standard deductions for all 50 states, allowing you to run side-by-side scenario comparisons.',
  },
  {
    question: 'Can TaxLayer calculate taxes if I work in multiple states?',
    answer: 'Yes. You can allocate your self-employment income across different jurisdictions to estimate your multi-state tax liability and verify your local filing obligations.',
  },
];

export default function StateIntelligencePage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'State Intelligence', href: '/state-intelligence' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'State Intelligence', item: 'https://taxlayer.com/state-intelligence' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              State-Aware Math
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              State Intelligence Engine
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              State taxes are a significant component of self-employment liability. Simulate state-to-state tax differences and plan your residency optimized.
            </p>
          </div>
        }
        author={{
          name: 'State Tax Compliance Team',
          role: 'Residency & Sourcing',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Geographic Optimization</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Side-by-side state simulations</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Residency threshold calculators</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>State-by-state deduction databases</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            For remote workers and self-employed professionals, state residency rules can be complex. Working across borders often results in dual-state tax liabilities.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. State-to-State Simulations</h2>
          <p>
            Our engine allows you to simulate your exact tax burden across multiple states side-by-side. You can evaluate the tax impact of moving your residency or forming your business entity in tax-favorable states like Texas, Wyoming, or Florida, compared to high-tax jurisdictions.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. Income Allocation Modeling</h2>
          <p>
            If you perform services in multiple states, you can allocate your revenue percentages to see where you owe taxes. Our platform handles:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li><strong>State Apportionment:</strong> Estimating tax liability based on where your clients are located and where the work is performed.</li>
            <li><strong>Reciprocal Agreements:</strong> Determining if reciprocity agreements between states can help reduce your overall tax burden.</li>
            <li><strong>Local Tax Codes:</strong> Accounting for city-level self-employment taxes (e.g. NYC unincorporated business tax).</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Vetted State Rules Database</h2>
          <p>
            We verify our database of state regulations directly against local tax authority codes, ensuring your state comparisons are always accurate.
          </p>

          <FAQBlock items={FAQS} />

          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Simulate state tax differences.</h3>
              <p className="text-blue-700 text-sm">Compare state tax liabilities side-by-side in your dashboard.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Launch State Simulator
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
