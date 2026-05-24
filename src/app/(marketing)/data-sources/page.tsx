import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';

export const metadata: Metadata = generatePageMetadata({
  title: 'Data Sources & Tax Code References — TaxLayer',
  description: 'Verified data feeds, IRS publications, state tax directives, and update schedules supporting our calculations.',
  path: '/data-sources',
});

const FAQS = [
  {
    question: 'How do you verify your state tax database?',
    answer: 'We audit state department of revenue portals directly, cross-referencing with standard tax code publishers to verify brackets, thresholds, and deductions.',
  },
  {
    question: 'Where can I find the calculations rules referenced by TaxLayer?',
    answer: 'All calculation pages link directly to the relevant IRS Publication or state tax statute.',
  },
];

export default function DataSourcesPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Data Sources', href: '/data-sources' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Data Sources', item: 'https://taxlayer.com/data-sources' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Verified References
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              Data Sources & References
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              We list all our references. Read about the verified publications and state statutes that support our calculations.
            </p>
          </div>
        }
        author={{
          name: 'Compliance Committee',
          role: 'Data Integrity & Sources',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Reference Library</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>IRS Publications (505, 535, 463)</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>State revenue statutes</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Federal tax code updates</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            TaxLayer is an independent tax intelligence platform. We rely exclusively on primary regulatory sources and verified tax datasets to construct our logic models.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. Federal Tax Code References</h2>
          <p>
            Our rules engine is updated in alignment with the Internal Revenue Code (IRC) Title 26. Key IRS publications utilized include:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li><strong>IRS Publication 505:</strong> Tax Withholding and Estimated Tax calculations.</li>
            <li><strong>IRS Publication 535:</strong> Business Expenses write-off discovery categorizations.</li>
            <li><strong>IRS Publication 463:</strong> Travel, Gift, and Car expenses verification rules.</li>
            <li><strong>IRS Publication 587:</strong> Business Use of Your Home calculations.</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. State tax databases</h2>
          <p>
            We pull state income tax brackets, standard deductions, filing thresholds, and residency rules from state portals, including:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li>California Franchise Tax Board (FTB)</li>
            <li>New York Department of Taxation and Finance</li>
            <li>Texas Comptroller of Public Accounts</li>
            <li>Florida Department of Revenue</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Update Frequency Vow</h2>
          <p>
            Our compliance team audits these references on a weekly schedule. If a tax rule changes, our developer teams update our rules engine parameters within 24 hours.
          </p>

          <FAQBlock items={FAQS} />
        </section>
      </ArticleLayout>
    </>
  );
}
