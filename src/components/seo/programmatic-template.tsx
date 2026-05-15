import React from 'react';
import { Metadata } from 'next';
import ArticleLayout from '@/components/seo/article-layout';
import { ContentRenderer } from '@/components/seo/content-renderer';
import { SEOBlock } from '@/lib/seo/types';

// This is a template for programmatic SEO pages
// In production, this would fetch data based on the params
export default async function ProgrammaticSEOPage({ 
  title, 
  blocks,
  metadata
}: { 
  title: string; 
  blocks: SEOBlock[];
  metadata: Metadata;
}) {
  return (
    <ArticleLayout
      hero={
        <h1 className="text-4xl lg:text-6xl font-extrabold text-slate-900 tracking-tight">
          {title}
        </h1>
      }
      author={{
        name: "TaxLayer Financial Intelligence",
        role: "Editorial Team",
        updatedAt: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      }}
    >
      <ContentRenderer blocks={blocks} />
    </ArticleLayout>
  );
}
