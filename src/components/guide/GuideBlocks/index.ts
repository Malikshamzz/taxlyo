/**
 * GuideBlocks
 *
 * Central export point for all reusable guide content block components.
 * Import these in guide pages and MDX files to compose rich, structured content.
 *
 * Usage:
 *   import { TakeawayBlock, FAQBlock, WarningBlock } from '@/components/guide/GuideBlocks';
 */

// Informational
export { DefinitionBlock } from '@/components/seo/blocks/definition-block';
export { SummaryBlock } from '@/components/seo/blocks/summary-block';
export { TakeawayBlock } from '@/components/seo/blocks/takeaway-block';
export { StatsBlock } from '@/components/seo/blocks/stats-block';

// Interactive & structural
export { FAQBlock } from '@/components/seo/blocks/faq-block';
export { ComparisonBlock } from '@/components/seo/blocks/comparison-block';
export { ToolsBlock } from '@/components/seo/blocks/tools-block';

// Navigation & linking
export { InternalLinksBlock } from '@/components/seo/blocks/internal-links-block';
export { RelatedContentBlock } from '@/components/seo/blocks/related-content-block';
export { GlossaryBlock } from '@/components/seo/blocks/glossary-block';

// Callouts & alerts
export { WarningBlock } from '@/components/seo/blocks/warning-block';
export { QuoteBlock } from '@/components/seo/blocks/quote-block';

// Authority & credibility
export { AuthorBlock } from '@/components/seo/blocks/author-block';
export { CitationsBlock } from '@/components/seo/blocks/citations-block';
