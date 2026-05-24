import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';

export const metadata: Metadata = generatePageMetadata({
  title: 'Tax Research Reports — Self-Employment Tax Data',
  description: 'Access research, analyses, and industry trends regarding freelancer taxes and self-employed corporate structures.',
  path: '/research',
});

const RESEARCH_STUDIES = [
  {
    title: 'Self-Employment Tax Exposure Report',
    date: 'April 2026',
    description: 'An analysis of FICA and state-to-state tax exposure for remote contractors in the US, indicating optimized geographic hubs.',
    author: 'Dr. Sarah Lin, Tax Economist',
  },
  {
    title: 'S-Corp Election Optimality Index',
    date: 'January 2026',
    description: 'A study on net savings trends for creative agencies transitioning from Sole Proprietors to S-Corp status across various income bands.',
    author: 'Marcus Vance, CPA',
  },
];

export default function ResearchPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Research', href: '/research' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Research', item: 'https://taxlayer.com/research' }
        ]} 
      />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Data & Studies
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              Tax Research & Insights
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              We leverage data to map out optimal financial planning strategies. Read our latest tax policy research and industry indexes.
            </p>
          </div>
        }
        author={{
          name: 'Research Board',
          role: 'Tax Policy & Analytics',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Research Focus</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Self-employed tax optimization</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>State residency tax trade-offs</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>S-Corp corporate threshold indices</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Tax laws are constantly changing, and staying informed is essential. TaxLayer provides research reports, policy analyses, and self-employment tax statistics.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">Latest Research Reports</h2>
          <div className="space-y-6">
            {RESEARCH_STUDIES.map((study) => (
              <div key={study.title} className="p-6 border border-slate-100 rounded-3xl bg-slate-50 space-y-3">
                <div className="flex justify-between items-start gap-4">
                  <h3 className="text-xl font-bold text-slate-900">{study.title}</h3>
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{study.date}</span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{study.description}</p>
                <div className="text-xs text-blue-600 font-semibold uppercase tracking-wider">
                  Lead Researcher: {study.author}
                </div>
              </div>
            ))}
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">Vetting Process & Data Quality</h2>
          <p>
            All research studies are vetted for factual accuracy against current IRS databases, tax court rulings, and state tax ordinances.
          </p>
        </section>
      </ArticleLayout>
    </>
  );
}
