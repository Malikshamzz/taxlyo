import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'AI Principles — TaxLayer Transparency',
  description: 'Our ethical and technical approach to AI in financial intelligence, focusing on confidence scoring, vetting, and safety.',
  path: '/ai-principles',
});

const FAQS = [
  {
    question: 'How do you prevent the AI from hallucinating tax rules?',
    answer: 'Our AI model has zero authority to generate tax rules independently. It relies on a closed-loop Retrieval-Augmented Generation (RAG) system that draws references exclusively from our verified database of IRS publications and tax code libraries.',
  },
  {
    question: 'Does the AI train on my financial data?',
    answer: 'Absolutely not. TaxLayer has strict data agreements with API partners. None of your uploaded financial documents, income details, or private simulations are ever stored, indexed, or used to train third-party AI models.',
  },
];

export default function AiPrinciplesPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'AI Principles', href: '/ai-principles' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'AI Principles', item: 'https://taxlayer.com/ai-principles' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Responsible Intelligence
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              TaxLayer AI Principles
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              AI should bring clarity, not confusion. Here are the core tenets that dictate how artificial intelligence operates within the TaxLayer platform.
            </p>
          </div>
        }
        author={{
          name: 'AI & Safety Board',
          role: 'Explainable Systems',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">AI Safety Indicators</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>No model training on user records</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Mandatory confidence indicator scores</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>RAG verification against IRS rules</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Tax planning is complex, and AI has the power to simplify it. However, in financial contexts, incorrect AI guidance can lead to penalties. Therefore, we govern our AI integrations with a zero-hallucination tolerance protocol.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. AI for Explanation, Not Calculation</h2>
          <p>
            Our AI models never generate the calculation rules. The AI’s role is to parse unstructured tax language (such as explaining what an IRS bulletin means in plain English) or categorizing uploading receipt PDFs. The actual calculations are piped directly through our deterministic TypeScript math modules.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. Explainability & Logic Traces</h2>
          <p>
            Every insight suggested by our assistant is fully auditable. We provide:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li><strong>Source References:</strong> Clicking an insight shows the underlying IRS publication or state statute reference (e.g., IRS Pub 463).</li>
            <li><strong>Confidence Score:</strong> If the user data is incomplete, our AI outputs a confidence rating (Low, Medium, High) with explicit assumptions.</li>
            <li><strong>Alternative trade-off indicators:</strong> Highlighting potential risks associated with aggressive deduction classifications.</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Non-Custodial Data Agreement</h2>
          <p>
            Your financial data is yours alone. We believe that privacy is absolute. We do not use third-party APIs that claim ownership of user prompts or document text. All API calls are routed through isolated cloud environments that destroy runtime context immediately after calculations finish.
          </p>

          <FAQBlock items={FAQS} />

          <div className="mt-12 p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Experience explainable intelligence.</h3>
              <p className="text-blue-700 text-sm">Simulate optimizations with absolute transparency.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Launch Dashboard
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
