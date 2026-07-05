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

import { TableOfContents } from '@/components/seo/table-of-contents';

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
    title: `${term.term} - Tax Glossary | Taxlyo`,
    description: term.shortAnswer,
    openGraph: {
      title: `${term.term} | Taxlyo Intelligence`,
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
          <nav className="text-sm text-indigo-600 dark:text-indigo-400 font-medium mb-4">
            Glossary &raquo; Tax Terms
          </nav>
          <h1 className="text-4xl lg:text-6xl font-extrabold text-slate-900 dark:text-slate-50 tracking-tight">
            What is {term.term}?
          </h1>
        </div>
      }
      author={{
        name: "Taxlyo AI Research",
        role: "Financial Intelligence Unit",
        updatedAt: "May 2024"
      }}
      toc={
        <TableOfContents
          items={[
            { id: 'definition', label: 'Definition' },
            { id: 'explanation', label: 'Detailed Explanation' },
            { id: 'related', label: 'Related Resources' },
            { id: 'faq', label: 'Common Questions' },
          ]}
        />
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
          Taxlyo&apos;s semantic engine ensures that all references to {term.term} are consistent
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
          { name: "Home", item: "https://taxlyo.com" },
          { name: "Glossary", item: "https://taxlyo.com/glossary" },
          { name: term.term, item: `https://taxlyo.com/glossary/${term.slug}` }
        ]}
      />
    </ArticleLayout>
  );
}
