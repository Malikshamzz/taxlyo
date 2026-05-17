import React from 'react';
import { SEOBlock } from '@/types/seo';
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
        const content = block.content;

        switch (block.type) {
          case 'definition':
            return <DefinitionBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof DefinitionBlock>)} />;
          case 'faq':
            return <FAQBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof FAQBlock>)} />;
          case 'takeaway':
            return <TakeawayBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof TakeawayBlock>)} />;
          case 'comparison':
            return <ComparisonBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof ComparisonBlock>)} />;
          case 'stats':
            return <StatsBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof StatsBlock>)} />;
          case 'warning':
            return <WarningBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof WarningBlock>)} />;
          case 'quote':
            return <QuoteBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof QuoteBlock>)} />;
          case 'internal-links':
            return <InternalLinksBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof InternalLinksBlock>)} />;
          case 'glossary':
            return <GlossaryBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof GlossaryBlock>)} />;
          case 'citations':
            return <CitationsBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof CitationsBlock>)} />;
          case 'author':
            return <AuthorBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof AuthorBlock>)} />;
          case 'summary':
            return <SummaryBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof SummaryBlock>)} />;
          case 'related-content':
            return <RelatedContentBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof RelatedContentBlock>)} />;
          case 'tools':
            return <ToolsBlock key={block.id} {...(content as unknown as React.ComponentProps<typeof ToolsBlock>)} />;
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
