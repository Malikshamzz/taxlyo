import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';
import type { AuthorityPage } from '../types';
import { absoluteUrl } from '../utils/urls';

export function generateTwitter(page: AuthorityPage): NonNullable<Metadata['twitter']> {
  return {
    card: 'summary_large_image',
    title: page.metaTitle,
    description: page.description,
    creator: siteConfig.links.twitter,
    images: [absoluteUrl(siteConfig.ogImage)],
  };
}
