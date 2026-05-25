import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'Why TaxLayer? Proactive Tax Planning',
  description: 'Plan and optimize taxes year-round. Discover why serious freelancers, creators, and agency owners choose TaxLayer over reactive filing.',
  path: '/why-taxlayer',
});

const FAQS = [
  {
    question: 'How is TaxLayer different from TurboTax?',
    answer: 'TurboTax is designed for filing past taxes once a year. TaxLayer is designed for simulating and optimizing taxes all year round. We help you make decisions (like entity structure or state residency) before you file.',
  },
  {
    question: 'Can I replace my accountant with TaxLayer?',
    answer: 'No. We recommend using TaxLayer to run simulations and track readiness, then sharing the results with your accountant. This saves you billable hours and leads to more productive planning conversations.',
  },
];

export default function WhyTaxLayerPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Why TaxLayer', href: '/why-taxlayer' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Why TaxLayer', item: 'https://taxlayer.com/why-taxlayer' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Proactive vs Reactive
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              Why TaxLayer?
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              Filing software helps you report what you owe. TaxLayer is the decision platform that helps you optimize it.
            </p>
          </div>
        }
        author={{
          name: 'Malikshamzz, Tax Intelligence Architect',
          role: 'Proactive Planning',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Core Value</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Proactive decision engine</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Interactive-feel dashboard</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>CPA-ready reports export</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-12">
          <p className="text-slate-600">
            Most self-employed professionals only think about taxes during tax season. By then, it is too late to optimize. TaxLayer changes this by putting a simulation and decision engine in your hands year-round.
          </p>

          {/* Comparison Matrix */}
          <div>
            <h2 className="text-2xl font-bold text-slate-900 mb-6">Proactive Planning vs Reactive Filing</h2>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm bg-white">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50 text-slate-900 uppercase text-xs tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-4 font-bold">Capability</th>
                    <th className="px-6 py-4 font-bold">Filing Software (TurboTax, H&R Block)</th>
                    <th className="px-6 py-4 font-bold">Spreadsheets</th>
                    <th className="px-6 py-4 font-bold text-blue-600">TaxLayer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-6 py-4 font-semibold text-slate-900">Year-Round Simulations</td>
                    <td className="px-6 py-4">No (Filing only)</td>
                    <td className="px-6 py-4">Manual / Error-prone</td>
                    <td className="px-6 py-4 text-slate-900 font-medium">Yes (Interactive sliders)</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 font-semibold text-slate-900">State Residency Analysis</td>
                    <td className="px-6 py-4">No</td>
                    <td className="px-6 py-4">No</td>
                    <td className="px-6 py-4 text-slate-900 font-medium">Yes (Multi-state comparison)</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 font-semibold text-slate-900">Entity Selection Logic</td>
                    <td className="px-6 py-4">No</td>
                    <td className="px-6 py-4">No</td>
                    <td className="px-6 py-4 text-slate-900 font-medium">Yes (LLC vs S-Corp projection)</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 font-semibold text-slate-900">Audit Risk Profiling</td>
                    <td className="px-6 py-4">Basic flags</td>
                    <td className="px-6 py-4">No</td>
                    <td className="px-6 py-4 text-slate-900 font-medium">Yes (Confidence Scoring)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Built for the Modern Economy</h2>
          <p>
            TaxLayer is tailored specifically for freelancers, creators, and agency owners who earn across multiple states, form business entities, and have dynamic deduction options. We make tax optimization clear, helping you make confident financial choices.
          </p>

          <FAQBlock items={FAQS} />

          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Make your first proactive decision.</h3>
              <p className="text-blue-700 text-sm">Analyze S-Corp potential and deduction confidence scores now.</p>
            </div>
            <Link href="/settings/billing" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Plan Your Tax Year
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
