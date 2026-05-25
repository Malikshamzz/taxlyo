import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';
import Link from 'next/link';

export const metadata: Metadata = generatePageMetadata({
  title: 'Support — TaxLayer',
  description: 'Help center and support resources for TaxLayer users.',
  path: '/support',
});

export default function SupportPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Support', href: '/support' },
  ];
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Support', item: 'https://taxlayer.com/support' },
        ]}
      />
      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl">Support</h1>
            <p className="text-xl text-slate-600 max-w-3xl">Help center and resources for TaxLayer users.</p>
          </div>
        }
        author={{
          name: 'Malikshamzz, Tax Intelligence Architect',
          role: 'Support Lead',
          updatedAt: 'May 2026',
        }}
      >
        <section className="space-y-8">
          {/* Dynamic content will be injected via onboarding data */}
          <p className="text-xl text-slate-600 max-w-3xl">Welcome to the TaxLayer Support Center. Here you will find FAQs, contact options, and resources to help you make the most of the platform.</p>
          <div className="p-8 bg-blue-50 rounded-[32px] border border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6">
            <div>
              <h3 className="text-lg font-bold text-blue-950">Ready to get premium help?</h3>
              <p className="text-blue-700 text-sm">Upgrade your plan for priority support.</p>
            </div>
            <Link href="/settings/billing" className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold shadow hover:bg-blue-700 transition">
              Upgrade & Support
            </Link>
          </div>
        </section>
      </ArticleLayout>
    </>
  );
}
