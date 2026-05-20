import type { SEOBlock } from '@/types/seo';
import { programmaticSeoPages } from '../programmatic';
import type { AuthorityPage, SeoPageKind } from '../types';
import { getContextualLinks, getRelatedContent } from '../internal-links';

export function getAuthorityPages(kind?: SeoPageKind) {
  return kind
    ? programmaticSeoPages.filter((page) => page.kind === kind)
    : programmaticSeoPages;
}

export function getAuthorityPage(kind: SeoPageKind, slug: string) {
  return programmaticSeoPages.find((page) => page.kind === kind && page.slug === slug);
}

export function getAuthorityPageByPath(path: string) {
  return programmaticSeoPages.find((page) => page.path === path);
}

export function getStaticParamsForKind(kind: SeoPageKind, paramName: string) {
  return getAuthorityPages(kind).map((page) => ({
    [paramName]: page.slug,
  }));
}

export function getAuthorityBlocks(page: AuthorityPage): SEOBlock[] {
  if (page.blocks) {
    return page.blocks;
  }

  const blocks: SEOBlock[] = [
    {
      id: `${page.slug}-summary`,
      type: 'summary',
      content: {
        title: 'Authority Summary',
        points: page.summary,
        verdict: page.verdict,
      },
    },
  ];

  if (page.definition) {
    blocks.push({
      id: `${page.slug}-definition`,
      type: 'definition',
      content: { ...page.definition },
    });
  }

  if (page.stats) {
    blocks.push({
      id: `${page.slug}-stats`,
      type: 'stats',
      content: { stats: page.stats },
    });
  }

  if (page.comparison) {
    blocks.push({
      id: `${page.slug}-comparison`,
      type: 'comparison',
      content: { ...page.comparison },
    });
  }

  blocks.push({
    id: `${page.slug}-takeaways`,
    type: 'takeaway',
    content: { points: page.summary },
  });

  if (page.tools?.length) {
    blocks.push({
      id: `${page.slug}-tools`,
      type: 'tools',
      content: {
        title: 'Relevant Tax Tools',
        tools: page.tools,
      },
    });
  }

  blocks.push({
    id: `${page.slug}-entity-links`,
    type: 'internal-links',
    content: {
      title: 'Semantic Entity Links',
      links: getContextualLinks(page),
    },
  });

  blocks.push({
    id: `${page.slug}-related`,
    type: 'related-content',
    content: {
      title: 'Related Authority Pages',
      items: getRelatedContent(page).map((link) => ({
        title: link.label,
        slug: link.href,
        type: 'authority',
        description: link.description,
      })),
    },
  });

  if (page.faqs.length) {
    blocks.push({
      id: `${page.slug}-faq`,
      type: 'faq',
      content: { items: page.faqs },
    });
  }

  return blocks;
}
