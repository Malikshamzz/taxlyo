import React from 'react';
import { SEOBlock } from '@/lib/seo/types';
import { FAQBlock } from './blocks/faq-block';
import { DefinitionBlock } from './blocks/definition-block';
import { TakeawayBlock } from './blocks/takeaway-block';
import { ComparisonBlock } from './blocks/comparison-block';
import { StatsBlock } from './blocks/stats-block';
import { WarningBlock } from './blocks/warning-block';
import { QuoteBlock } from './blocks/quote-block';
import { InternalLinksBlock } from './blocks/internal-links-block';
import { GlossaryBlock } from './blocks/glossary-block';
import { CitationsBlock } from './blocks/citations-block';
import { AuthorBlock } from './blocks/author-block';
import { SummaryBlock } from './blocks/summary-block';
import { RelatedContentBlock } from './blocks/related-content-block';
import { ToolsBlock } from './blocks/tools-block';

interface ContentRendererProps {
  blocks: SEOBlock[];
}

export const ContentRenderer: React.FC<ContentRendererProps> = ({ blocks }) => {
  return (
    <>
      {blocks.map((block) => {
        switch (block.type) {
          case 'definition':
            return <DefinitionBlock key={block.id} {...block.content} />;
          case 'faq':
            return <FAQBlock key={block.id} items={block.content.items} />;
          case 'takeaway':
            return <TakeawayBlock key={block.id} points={block.content.points} />;
          case 'comparison':
            return <ComparisonBlock key={block.id} {...block.content} />;
          case 'stats':
            return <StatsBlock key={block.id} stats={block.content.stats} />;
          case 'warning':
            return <WarningBlock key={block.id} {...block.content} />;
          case 'quote':
            return <QuoteBlock key={block.id} {...block.content} />;
          case 'internal-links':
            return <InternalLinksBlock key={block.id} {...block.content} />;
          case 'glossary':
            return <GlossaryBlock key={block.id} terms={block.content.terms} />;
          case 'citations':
            return <CitationsBlock key={block.id} citations={block.content.citations} />;
          case 'author':
            return <AuthorBlock key={block.id} {...block.content} />;
          case 'summary':
            return <SummaryBlock key={block.id} {...block.content} />;
          case 'related-content':
            return <RelatedContentBlock key={block.id} {...block.content} />;
          case 'tools':
            return <ToolsBlock key={block.id} {...block.content} />;
          case 'hero':
            return null;
          default:
            console.warn(`Unknown block type: ${block.type}`);
            return null;
        }
      })}
    </>
  );
};
