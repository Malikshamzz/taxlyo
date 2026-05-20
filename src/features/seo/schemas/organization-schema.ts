import { siteConfig } from '@/config/site';
import { absoluteUrl } from '../utils/urls';
import type { JsonLdNode } from './schema-renderer';

export function organizationSchema(): JsonLdNode {
  return {
    '@type': 'Organization',
    '@id': `${absoluteUrl('/')}#organization`,
    name: siteConfig.name,
    url: absoluteUrl('/'),
    logo: absoluteUrl('/icons/icon-512.png'),
    sameAs: [siteConfig.links.twitter, siteConfig.links.github],
  };
}

export function financialServiceSchema(): JsonLdNode {
  return {
    '@type': 'FinancialService',
    '@id': `${absoluteUrl('/')}#financial-service`,
    name: siteConfig.name,
    url: absoluteUrl('/'),
    description: siteConfig.description,
    areaServed: 'US',
    provider: {
      '@id': `${absoluteUrl('/')}#organization`,
    },
  };
}

export function webApplicationSchema(): JsonLdNode {
  return {
    '@type': 'WebApplication',
    '@id': `${absoluteUrl('/')}#web-application`,
    name: siteConfig.name,
    url: absoluteUrl('/'),
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
  };
}
