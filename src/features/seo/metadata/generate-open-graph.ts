import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';
import type { AuthorityPage } from '../types';
import { absoluteUrl } from '../utils/urls';

export function generateOpenGraph(page: AuthorityPage): NonNullable<Metadata['openGraph']> {
  return {
    title: page.metaTitle,
    description: page.description,
    url: absoluteUrl(page.path),
    siteName: siteConfig.name,
    locale: 'en_US',
    type: page.kind === 'blog' || page.kind === 'guide' ? 'article' : 'website',
    images: [
      {
        url: absoluteUrl(siteConfig.ogImage),
        width: 1200,
        height: 630,
        alt: page.title,
      },
    ],
  };
}
