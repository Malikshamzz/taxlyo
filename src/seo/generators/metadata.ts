import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';

interface PageMetaInput {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
  ogImage?: string;
}

/**
 * Generate complete page metadata with OG, Twitter, and canonical URL.
 */
export function generatePageMetadata({
  title,
  description,
  path,
  noIndex = false,
  ogImage,
}: PageMetaInput): Metadata {
  const url = `${siteConfig.url}${path}`;
  const image = ogImage ?? siteConfig.ogImage;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: siteConfig.name,
      images: [{ url: image, width: 1200, height: 630 }],
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
    robots: noIndex ? { index: false, follow: false } : undefined,
  };
}

/**
 * Deep merge metadata objects — later values override earlier ones.
 */
export function mergeMetadata(...sources: Partial<Metadata>[]): Metadata {
  return Object.assign({}, ...sources);
}
