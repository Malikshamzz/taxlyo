import React from 'react';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ArticleLayout from '@/components/seo/article-layout';
import { DefinitionBlock } from '@/components/seo/blocks/definition-block';
import { FAQBlock } from '@/components/seo/blocks/faq-block';
import { InternalLinksBlock } from '@/components/seo/blocks/internal-links-block';
import { getGlossaryTerm, getRelatedArticles } from '@/services/seo-content';
import { FAQSchema } from '@/components/seo/schemas/faq-schema';
import { BreadcrumbSchema } from '@/components/seo/schemas/breadcrumb-schema';

interface PageProps {
  params: Promise<{
    term: string;
  }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { term: termSlug } = await params;
  const term = await getGlossaryTerm(termSlug);
  if (!term) return { title: 'Term Not Found' };

  return {
    title: `${term.term} - Tax Glossary | TaxLayer`,
    description: term.shortAnswer,
    openGraph: {
      title: `${term.term} | TaxLayer Intelligence`,
      description: term.shortAnswer,
    }
  };
}

export default async function GlossaryPage({ params }: PageProps) {
  const { term: termSlug } = await params;
  const term = await getGlossaryTerm(termSlug);
  if (!term) notFound();

  const relatedArticles = getRelatedArticles(termSlug);

  return (
    <ArticleLayout
      hero={
        <div className="space-y-4">
          <nav className="text-sm text-blue-600 font-medium mb-4">
            Glossary &raquo; Tax Terms
          </nav>
          <h1 className="text-4xl lg:text-6xl font-extrabold text-slate-900 tracking-tight">
            What is {term.term}?
          </h1>
        </div>
      }
      author={{
        name: "TaxLayer AI Research",
        role: "Financial Intelligence Unit",
        updatedAt: "May 2024"
      }}
      toc={
        <div className="p-6 bg-white border border-slate-200 rounded-2xl shadow-sm">
          <h3 className="font-bold text-slate-900 mb-4">On this page</h3>
          <ul className="space-y-2 text-sm text-slate-600">
            <li><a href="#definition" className="hover:text-blue-600">Definition</a></li>
            <li><a href="#explanation" className="hover:text-blue-600">Detailed Explanation</a></li>
            <li><a href="#related" className="hover:text-blue-600">Related Resources</a></li>
            <li><a href="#faq" className="hover:text-blue-600">Common Questions</a></li>
          </ul>
        </div>
      }
    >
      <div id="definition">
        <DefinitionBlock 
          term={term.term}
          definition={term.definition}
          shortAnswer={term.shortAnswer}
        />
      </div>

      <div id="explanation" className="mt-12">
        <h2>Understanding {term.term}</h2>
        <p>
          Deep dive content about {term.term} would go here. This is optimized for AI retrieval
          by using clear, structured language and semantic headings.
        </p>
        <p>
          TaxLayer&apos;s semantic engine ensures that all references to {term.term} are consistent
          across our entire authority ecosystem, from state guides to freelancer tax calculators.
        </p>
      </div>

      <InternalLinksBlock 
        title="Related Authority Guides"
        links={relatedArticles.map(a => ({ label: a.title, href: a.href }))}
      />

      <div id="faq">
        <FAQBlock 
          items={[
            { 
              question: `Is ${term.term} mandatory for everyone?`, 
              answer: `No, ${term.term} depends on your specific financial situation and tax entity status.` 
            },
            { 
              question: `How do I calculate ${term.term}?`, 
              answer: `You can use our dedicated calculator or consult with a tax professional for precise figures.` 
            }
          ]}
        />
      </div>

      {/* Schema Injection */}
      <FAQSchema 
        items={[
          { question: `What is ${term.term}?`, answer: term.shortAnswer }
        ]}
      />
      <BreadcrumbSchema 
        items={[
          { name: "Home", item: "https://taxlayer.com" },
          { name: "Glossary", item: "https://taxlayer.com/glossary" },
          { name: term.term, item: `https://taxlayer.com/glossary/${term.slug}` }
        ]}
      />
    </ArticleLayout>
  );
}
