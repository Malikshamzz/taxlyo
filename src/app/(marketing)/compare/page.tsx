import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import { getAuthorityPages } from '@/features/seo';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'Compare Alternatives & State Taxes — TaxLayer',
  description: 'See how TaxLayer compares with traditional tax filing, spreadsheets, and CPAs, or compare freelancer taxes state-by-state.',
  path: '/compare',
});

const FAQS = [
  {
    question: 'Can I file my tax returns directly with TaxLayer?',
    answer: 'No. TaxLayer is the simulation and intelligence layer *before* filing. You can export our reports directly to your CPA, or upload them to standard filing software during tax season.',
  },
  {
    question: 'How does TaxLayer complement my CPA?',
    answer: 'Instead of handing your CPA disorganized bank statements at the end of the year, you can present clean, optimized simulations. This reduces CPA prep fees and shifts conversations to high-value planning.',
  },
];

export default function CompareAlternativesPage() {
  const comparisonPages = getAuthorityPages('comparison');

  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Compare', href: '/compare' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Compare', item: 'https://taxlayer.com/compare' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Vetting Alternatives
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              TaxLayer vs The Alternatives
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              Why use dedicated tax intelligence software? See how we compare with standard solutions and review state-to-state tax options.
            </p>
          </div>
        }
        author={{
          name: 'Product Comparison Team',
          role: 'Market Vetting & UX',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Alternative Vows</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Proactive simulation workspaces</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>No filing engine limitations</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Structured data export files</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            When deciding how to manage your self-employment taxes, you have three primary options: spreadsheets, traditional reactive filing software, or hiring a CPA. TaxLayer works alongside these options to provide a complete planning workflow.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. TaxLayer vs Traditional Filing Packages</h2>
          <p>
            Filing systems (TurboTax, H&R Block, TaxSlayer) are built for retrospective compliance. They ask step-by-step questions about the past calendar year to calculate your final tax liability.
          </p>
          <p>
            <strong>TaxLayer</strong> is built for prospective planning. It allows you to simulate changes (e.g. S-Corp transition, state relocation, capital expenses) in real-time, helping you make informed decisions before you file.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. TaxLayer vs Spreadsheets</h2>
          <p>
            While spreadsheets are custom and flexible, they are prone to human formula errors and quickly become outdated when tax codes or state brackets change.
          </p>
          <p>
            <strong>TaxLayer</strong> combines spreadsheet-like flexibility with a database of verified tax rules, ensuring your simulations are always accurate and up-to-date.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. TaxLayer vs CPAs</h2>
          <p>
            CPAs are essential for filing and tax advisory. However, using a CPA for basic deduction calculations or scenario modeling can become expensive.
          </p>
          <p>
            <strong>TaxLayer</strong> serves as the preparation layer. You can model your own scenarios and export clear, structured reports, making your CPA consultations much more productive.
          </p>

          {/* New Section: State Tax Comparisons */}
          <h2 className="text-2xl font-bold text-slate-900 mt-12 pt-8 border-t border-slate-100">
            State-by-State Tax Comparisons
          </h2>
          <p className="text-slate-600">
            Compare freelancer taxes, residency thresholds, local deductions, and estimated obligations across states:
          </p>
          <div className="grid gap-4 sm:grid-cols-2 my-6">
            {comparisonPages.map((page) => (
              <Link
                key={page.path}
                href={page.path}
                className="rounded-2xl border border-slate-200 p-5 transition-colors hover:border-blue-500 hover:shadow-sm"
              >
                <h3 className="text-base font-bold text-slate-950">{page.title}</h3>
                <p className="mt-2 text-xs text-slate-500">{page.description}</p>
              </Link>
            ))}
          </div>

          <FAQBlock items={FAQS} />

          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Ready to optimize your business taxes?</h3>
              <p className="text-blue-700 text-sm">Create an account and start simulating your tax options.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Create Free Account
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
