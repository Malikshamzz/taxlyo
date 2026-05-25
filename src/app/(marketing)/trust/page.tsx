import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'Trust Center — TaxLayer',
  description: 'Our commitment to precision, data security, calculation accuracy, and explainable AI tax intelligence.',
  path: '/trust',
});

const FAQS = [
  {
    question: 'How does TaxLayer guarantee calculation accuracy?',
    answer: 'Every calculation in our platform runs through our deterministic Tax Engine. We validate our algorithms against thousands of edge cases, cross-checking with state and federal guidelines daily.',
  },
  {
    question: 'Is TaxLayer a replacement for my CPA?',
    answer: 'No. TaxLayer is a tax decision and simulation platform. We help you understand and optimize your taxes BEFORE you file, allowing you to have smarter, data-backed conversations with your CPA.',
  },
  {
    question: 'Does TaxLayer sell my financial data?',
    answer: 'Never. We operate on a subscription-only SaaS business model. Your financial data is encrypted at rest and in transit and is only used to build your private simulations.',
  },
];

export default function TrustPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Trust Center', href: '/trust' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Trust Center', item: 'https://taxlayer.com/trust' }
        ]} 
      />
      <FAQSchema items={FAQS} />
      
      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Confidence & Precision
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              TaxLayer Trust Center
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              We understand that tax intelligence requires absolute precision. Here is how we safeguard your data, verify calculations, and maintain transparent AI standards.
            </p>
          </div>
        }
        author={{
          name: 'Malikshamzz, Tax Intelligence Architect',
          role: 'Tax Vetting & Compliance',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Trust Signals</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Deterministic calculation pipelines</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>SOC2-ready cloud infrastructure</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Zero selling of personal data</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            At TaxLayer, trust is not an afterthought—it is the foundation of our engineering architecture. Proactive tax optimization requires a safe environment where solopreneurs, creators, and freelancers can simulate complex multi-state scenarios without fear of inaccuracy or security leaks.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. Verification Over Guesswork</h2>
          <p>
            Unlike open-ended generative AI wrappers that hallucinate facts or values, TaxLayer runs all simulations on a <strong>deterministic tax engine</strong>. The AI layer acts purely as a translator—simplifying complex tax codes, explaining optimization paths, and highlighting deductions. The underlying math is hardcoded to correspond exactly with state and federal tax rules.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. Financial-Grade Security Shield</h2>
          <p>
            Your tax documents and uploads represent sensitive financial indicators. We secure them with industry-leading practices:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li><strong>Row-Level Security (RLS):</strong> Isolates your data at the database level so it can never be exposed to other sessions.</li>
            <li><strong>AES-256 Encryption:</strong> Encrypts all uploaded tax documents (1099s, expense sheets) at rest.</li>
            <li><strong>TLS 1.3:</strong> Protects data during transfer.</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. AI Limitation & Assurance Policy</h2>
          <p>
            We are transparent about what our AI can and cannot do. TaxLayer is designed as an optimization and decision model:
          </p>
          <div className="my-6 p-6 bg-slate-50 border-l-4 border-blue-600 rounded-r-2xl">
            <p className="font-semibold text-slate-900 mb-1">Calculation Assurance Vow</p>
            <p className="text-slate-600 text-sm">
              If an IRS or state tax rate update changes, our systems reflect the changes in simulations within 24 hours. We prompt you with confidence alert notifications showing the logic updates.
            </p>
          </div>

          <FAQBlock items={FAQS} />
          
          <div className="mt-12 p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Ready to optimize your taxes?</h3>
              <p className="text-blue-700 text-sm">Start simulating your federal and state tax liability today.</p>
            </div>
            <Link href="/settings/billing" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Create Free Account
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
