import type { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';
import { generatePageMetadata } from '@/seo/generators/metadata';

export const metadata: Metadata = generatePageMetadata({
  title: 'Security Infrastructure — TaxLayer Safeguards',
  description: 'How we secure your tax documents, financial records, and private simulation data using bank-grade encryption and RLS.',
  path: '/security',
});

const FAQS = [
  {
    question: 'How does Row-Level Security (RLS) protect my data?',
    answer: 'RLS is a database security protocol. It ensures that every database query is strictly restricted to your authenticated user ID. Your data is isolated and cannot be viewed by other users.',
  },
  {
    question: 'Are my uploaded tax PDFs encrypted?',
    answer: 'Yes. All uploaded files are stored in our secure document storage bucket and encrypted using AES-256 at the storage level. Temporary links are generated only when you actively view them.',
  },
  {
    question: 'Does TaxLayer store my banking passwords?',
    answer: 'No. We do not store banking passwords. All integrations use secure tokenized OAuth connections to verify financial indicators.',
  },
];

export default function SecurityPage() {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'Security', href: '/security' },
  ];

  return (
    <>
      <BreadcrumbSchema 
        items={[
          { name: 'Home', item: 'https://taxlayer.com/' },
          { name: 'Security', item: 'https://taxlayer.com/security' }
        ]} 
      />
      <FAQSchema items={FAQS} />

      <ArticleLayout
        breadcrumbs={breadcrumbs}
        hero={
          <div className="space-y-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600 border border-blue-100">
              Bank-Grade Encryption
            </span>
            <h1 className="text-4xl font-extrabold text-slate-900 sm:text-5xl leading-tight tracking-tight">
              TaxLayer Security Infrastructure
            </h1>
            <p className="text-xl text-slate-600 max-w-3xl leading-relaxed">
              We apply zero-trust architecture to protect your financial files, data points, and simulations.
            </p>
          </div>
        }
        author={{
          name: 'Security & Infrastructure Team',
          role: 'Data Protection & Trust',
          updatedAt: 'May 2026',
        }}
        sidebar={
          <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100 space-y-6">
            <h4 className="font-extrabold text-slate-900 uppercase tracking-widest text-xs">Security Standards</h4>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>AES-256 storage-level encryption</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>Row-Level database isolation (RLS)</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>SOC2-ready cloud compliance</span>
              </li>
            </ul>
          </div>
        }
      >
        <section className="space-y-8">
          <p>
            Tax planning involves uploading sensitive documents like 1099-NEC, 1099-K, and business invoices. We build our platform with zero-trust design principles to protect this data.
          </p>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">1. Data Encryption in Transit & At Rest</h2>
          <p>
            We enforce encryption across all stages of data lifecycle:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li><strong>In Transit:</strong> We enforce TLS 1.3 encryption for all browser-to-server traffic. SSL validation checks reject legacy protocols.</li>
            <li><strong>At Rest:</strong> All user records, financial variables, and metadata are encrypted in our primary database. Document files are stored with AES-256 encryption.</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">2. Row-Level Security (RLS)</h2>
          <p>
            We implement RLS at the database layer (PostgreSQL). Every single query executed on behalf of the client includes a cryptographic validation token matching the authenticated session. This ensures that:
          </p>
          <ul className="list-disc pl-6 space-y-3">
            <li>Users can never access other users&apos; data rows.</li>
            <li>System administration tasks cannot bypass isolation rules.</li>
            <li>All access requests are tracked in secure audit logs.</li>
          </ul>

          <h2 className="text-2xl font-bold text-slate-900 mt-10">3. Document Ingestion Security</h2>
          <p>
            When you upload receipts or 1099 forms:
          </p>
          <ol className="list-decimal pl-6 space-y-3">
            <li>The document is stored in private object storage bucket.</li>
            <li>Access URLs are short-lived (valid for 15 minutes) and generated dynamically only for your session.</li>
            <li>Our backend processes the file to extract metadata, after which raw file text is discarded from server memory.</li>
          </ol>

          <FAQBlock items={FAQS} />
        </section>
      </ArticleLayout>
    </>
  );
}
