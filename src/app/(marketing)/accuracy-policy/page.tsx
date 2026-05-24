import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';

export const metadata: Metadata = generatePageMetadata({
  title: 'Accuracy Policy — TaxLayer Verification',
  description: 'How we build, test, and audit our rules engine to maintain precise tax simulations.',
  path: '/accuracy-policy',
});

const FAQS = [
  {
    question: 'What happens if a calculation is incorrect?',
    answer: 'We treat calculation accuracy as a mission-critical priority. If a bug is found in our code, we deploy a fix within hours, re-run all saved simulations, and notify affected users immediately.',
  },
  {
    question: 'How do you test your calculation models?',
    answer: 'We use unit tests for individual brackets, S-Corp calculations, and state deduction models. Additionally, we run multi-state persona integration tests on all commits.',
  },
];

export default function AccuracyPolicyPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Accuracy Policy', href: '/accuracy-policy' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Accuracy Policy', item: 'https://taxlayer.com/accuracy-policy' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Zero Tolerance for Errors
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              TaxLayer Accuracy Policy
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              We apply software engineering discipline to tax code logic. Read about the testing infrastructure behind our calculations.
            </p>
          </div>
        }
        author={{
          name: 'Quality Assurance Board',
          role: 'Logic & Integrity',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Validation Metrics</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Deterministic rules engine validation</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Vetted multi-state scenarios</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Continuous QA regression checking</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            In financial technology, calculations are critical. A single misplaced decimal point can distort estimated quarterly payments and lead to IRS issues. TaxLayer is engineered to eliminate calculation uncertainty.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. Rules Engine Isolation</h2>
          <p>
            Our core tax math is completely isolated from our presentation layer. All equations are coded as pure, deterministic functions in TypeScript. Given the same inputs (e.g., net income, filing status, state, entity), the engine will always produce the exact same mathematical results.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. The Validation Stack</h2>
          <p>
            We test our equations using a multi-layered verification process:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li><strong>Unit Testing:</strong> We write tests for every tax bracket and deduction rule. Every state has dedicated tests verifying threshold bounds.</li>
            <li><strong>Integration Personas:</strong> We run tests with composite profiles (e.g., a freelancer living in NY earning CA source income) to ensure multi-state rules work correctly.</li>
            <li><strong>Weekly Vetting Checks:</strong> We audit our database of state regulations weekly against tax authority data.</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Human Vetting Review</h2>
          <p>
            When new laws are passed, our product engineers code the updates, which are then vetted by tax professionals. The changes are only pushed to production after passing verification checks.
          </p>

          <FAQBlock items={FAQS} />
        </section>
      </ArticleLayout>
    </>
  );
}
