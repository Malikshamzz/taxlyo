import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'Tax Optimization for Freelancers & 1099 Workers — TaxLayer',
  description: 'Proactive tax planning, deduction discovery, and estimated quarterly payment calculations tailored for US freelancers and 1099 independent contractors.',
  path: '/for-freelancers',
});

const FAQS = [
  {
    question: 'How does TaxLayer help freelancers track quarterly estimates?',
    answer: 'Our engine tracks your annual self-employment net income in real-time, projecting your quarterly federal and state estimates and helping you avoid IRS underpayment penalties.',
  },
  {
    question: 'Can I import my 1099 forms?',
    answer: 'Yes. You can scan or upload your 1099-NEC and 1099-K documents. Our engine extracts client details, gross payments, and withholding amounts to build your profile.',
  },
];

export default function ForFreelancersPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'For Freelancers', href: '/for-freelancers' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'For Freelancers', item: 'https://taxlayer.com/for-freelancers' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              1099 Independent Contractors
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              Tax Decisions Made Clear for Freelancers
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              Managing 1099 taxes can be confusing. Simulate your liability, optimize deductions, and plan your quarterly payments with confidence.
            </p>
          </div>
        }
        author={{
          name: 'Freelancer Advocacy Board',
          role: 'Independent Work',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Freelancer Toolkit</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Real-time Schedule C projections</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Automated quarterly payment estimates</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Deduction confidence scoring</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Traditional tax platforms treat freelancers as a minor afterthought inside general consumer software. At TaxLayer, we treat independent contractors as business operators who need proactive tax tools.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. Schedule C Optimization</h2>
          <p>
            Our dashboard provides a real-time Schedule C projection, helping you track your net self-employment income, analyze write-offs, and monitor your tax bracket exposure.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. Proactive Quarterly Payments</h2>
          <p>
            We estimate your state and federal quarterly tax payments in real-time, helping you maintain compliance with IRS safe harbor thresholds and avoid underpayment penalties.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Audit Risk & Deduction Tracking</h2>
          <p>
            Classify your home office, travel, and software expenses with confidence. Our system scores each deduction category against IRS rules, helping you identify write-off opportunities safely.
          </p>

          <FAQBlock items={FAQS} />

          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Plan your freelance tax year.</h3>
              <p className="text-blue-700 text-sm">Create an account and start simulating your freelance tax options.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Optimize Freelance Tax
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
