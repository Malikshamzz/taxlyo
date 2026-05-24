import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'Tax Optimization for Content Creators & Influencers — TaxLayer',
  description: 'Track digital media deductions, gear depreciation write-offs, brand sponsorship tax liability, and LLC structure options.',
  path: '/for-creators',
});

const FAQS = [
  {
    question: 'What creator expenses can I write off?',
    answer: 'You can write off camera gear, editing software, studio rent, travel for content shoots, and platform fees. Our system helps you classify these expenses and score their audit risk.',
  },
  {
    question: 'How does TaxLayer handle dynamic brand sponsorship income?',
    answer: 'You can enter sponsorship contracts manually or integrate payments to track your projected annual revenue. Our simulator projects your tax liability as your channel grows.',
  },
];

export default function ForCreatorsPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'For Creators', href: '/for-creators' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'For Creators', item: 'https://taxlayer.com/for-creators' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Content Creators & Digital Media
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              Tax Intelligence for Content Creators
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              Track creator-specific write-offs, simulate S-Corp structures for brand deals, and keep your taxes organized year-round.
            </p>
          </div>
        }
        author={{
          name: 'Creator Advisory Panel',
          role: 'Digital Economy',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Creator Toolkit</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Gear & platform write-off discovery</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>S-Corp tax savings simulations</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Sponsorship income projection</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Content creators run unique, modern businesses. Managing cameras, software subscriptions, travel, and platform payouts requires a platform built for the digital economy.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. Creator Write-Off Discovery</h2>
          <p>
            Our Deduction Engine categorizes creator-specific expenses like hardware, internet bills, set designs, and software subscriptions, scoring each category for audit safety under IRS guidelines.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. LLC & S-Corp Simulations</h2>
          <p>
            When brand deal payouts grow, transitioning to an LLC taxed as an S-Corp can help reduce self-employment tax liability. Our simulator models your S-Corp salary split, showing you the projected savings.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Sponsorship & Royalty Income</h2>
          <p>
            Keep track of multiple income streams (sponsorships, AdSense, affiliate payouts) in one dashboard. Our system aggregates your income to estimate your quarterly tax payments.
          </p>

          <FAQBlock items={FAQS} />

          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Scale your channel confidently.</h3>
              <p className="text-blue-700 text-sm">Simulate your business structure options and write-offs today.</p>
            </div>
            <Link href="/auth/register" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Optimize Creator Tax
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
