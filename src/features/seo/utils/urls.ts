import { siteConfig } from '@/config/site';

export function absoluteUrl(path: string) {
  return new URL(path, siteConfig.url).toString();
}

export function canonicalPath(path: string) {
  return path.startsWith('/') ? path : `/${path}`;
}
