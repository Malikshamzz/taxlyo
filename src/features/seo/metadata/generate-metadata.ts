import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';
import type { AuthorityPage } from '../types';
import { generateOpenGraph } from './generate-open-graph';
import { generateTwitter } from './generate-twitter';

export function generateAuthorityMetadata(page: AuthorityPage): Metadata {
  const robots = page.robots ?? { index: true, follow: true };

  return {
    title: page.metaTitle,
    description: page.description,
    applicationName: siteConfig.name,
    authors: [{ name: page.author.name }],
    creator: siteConfig.creator,
    publisher: siteConfig.name,
    category: 'finance',
    keywords: [
      page.primaryKeyword,
      ...page.semanticKeywords,
    ],
    alternates: {
      canonical: page.path,
    },
    openGraph: generateOpenGraph(page),
    twitter: generateTwitter(page),
    robots: {
      index: robots.index,
      follow: robots.follow,
      googleBot: {
        index: robots.index,
        follow: robots.follow,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    other: {
      'taxlyo:page-kind': page.kind,
      'taxlyo:primary-keyword': page.primaryKeyword,
      'taxlyo:entity-ids': page.entityIds.join(','),
      'ai:summary': page.aiSummary,
      'ai:schema-types': page.schemaTypes.join(','),
    },
  };
}
