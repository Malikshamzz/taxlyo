import type { MetadataRoute } from 'next';
import { siteConfig } from '@/config/site';
import { getAuthorityPages } from '@/features/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: siteConfig.url, lastModified: new Date(), changeFrequency: 'monthly', priority: 1.0 },
    { url: `${siteConfig.url}/pricing`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteConfig.url}/about`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteConfig.url}/features`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteConfig.url}/contact`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.5 },
    { url: `${siteConfig.url}/blog`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.6 },
    { url: `${siteConfig.url}/guides`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.7 },
    { url: `${siteConfig.url}/states`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.7 },
    { url: `${siteConfig.url}/compare`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.7 },
    { url: `${siteConfig.url}/calculators`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.7 },
    { url: `${siteConfig.url}/definitions`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.7 },
  ];

  const authorityRoutes: MetadataRoute.Sitemap = getAuthorityPages().map((page) => ({
    url: `${siteConfig.url}${page.path}`,
    lastModified: new Date(page.updatedAt),
    changeFrequency: page.kind === 'definition' ? 'monthly' : 'weekly',
    priority: page.kind === 'calculator' ? 0.85 : 0.75,
  }));

  return [...staticRoutes, ...authorityRoutes];
}
