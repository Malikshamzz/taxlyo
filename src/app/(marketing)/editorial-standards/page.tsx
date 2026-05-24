import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';

export const metadata: Metadata = generatePageMetadata({
  title: 'Editorial Standards — TaxLayer Vetting Process',
  description: 'How we research, write, and audit our tax guides, glossary definitions, and compliance content for EEAT compliance.',
  path: '/editorial-standards',
});

const FAQS = [
  {
    question: 'Who writes and reviews the content on TaxLayer?',
    answer: 'All tax guides, comparisons, and glossary terms are written by financial writers and thoroughly vetted by certified public accountants (CPAs) or tax attorneys before publication.',
  },
  {
    question: 'How do you handle changes in IRS tax codes?',
    answer: 'Our editorial team performs continuous review audits. When federal or state agencies enact modifications, we update our library and note the revision timestamp directly on the affected pages.',
  },
];

export default function EditorialStandardsPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Editorial Standards', href: '/editorial-standards' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Editorial Standards', item: 'https://taxlayer.com/editorial-standards' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              EEAT Authority
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              TaxLayer Editorial Standards
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              Precision is our priority. Read about our rigorous writing, vetting, and audit frameworks that keep our content reliable.
            </p>
          </div>
        }
        author={{
          name: 'Editorial Quality Board',
          role: 'Accuracy & Compliance',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Vetting Board</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>CPA-reviewed content libraries</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Clear distinction between advice & education</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Direct citations to IRS manuals</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Self-employed individuals face a vast landscape of conflicting tax advice online. TaxLayer exists to solve this by providing a reliable source of structured tax education and calculations.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. Our Core Editorial Core Values</h2>
          <p>
            Our writers and CPA editors operate under four key guidelines:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li><strong>Accuracy:</strong> All factual claims must match the current IRS Internal Revenue Code (IRC) and state tax directives.</li>
            <li><strong>Clarity:</strong> We eliminate confusing financial jargon. Every concept must be translated into plain English.</li>
            <li><strong>Objectivity:</strong> We present tax scenarios neutrally, showing risks and trade-offs clearly.</li>
            <li><strong>Up-to-Date:</strong> Old tax codes are worse than no tax codes. We track and verify updates continuously.</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. Vetting Process Pipeline</h2>
          <p>
            No article, glossary term, or state guide is published without going through our vetting workflow:
          </p>
          <div className="relative my-8 border-l-2 border-slate-200 pl-8 space-y-8">
            <div>
              <span className="absolute -left-2 top-1.5 w-4 h-4 bg-blue-600 rounded-full"></span>
              <h3 className="font-bold text-slate-900">Step 1: Domain Research</h3>
              <p className="text-sm text-slate-600">Our financial researchers pull raw rules from official sources like state revenue portals and the IRS.</p>
            </div>
            <div>
              <span className="absolute -left-2 top-1.5 w-4 h-4 bg-blue-600 rounded-full"></span>
              <h3 className="font-bold text-slate-900">Step 2: Drafting & Translation</h3>
              <p className="text-sm text-slate-600">Factual rules are formatted into readable, clear, structured documents.</p>
            </div>
            <div>
              <span className="absolute -left-2 top-1.5 w-4 h-4 bg-blue-600 rounded-full"></span>
              <h3 className="font-bold text-slate-900">Step 3: CPA Review</h3>
              <p className="text-sm text-slate-600">A certified CPA reviews the draft to ensure all logic and legal nuances are accurate.</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Verification & Correction</h2>
          <p>
            If a calculation edge case or text discrepancy is identified, we fix it immediately. We maintain a log of edits and document the revision timestamps on all pages.
          </p>

          <FAQBlock items={FAQS} />
        </section>
      </ArticleLayout>
    </>
  );
}
