import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  AuthorityPageTemplate,
  generateAuthorityMetadata,
  getAuthorityPage,
  getStaticParamsForKind,
} from '@/features/seo';

type GuidePageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export function generateStaticParams() {
  return getStaticParamsForKind('guide', 'slug');
}

export async function generateMetadata({ params }: GuidePageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = getAuthorityPage('guide', slug);

  if (!page) {
    return { title: 'Guide Not Found' };
  }

  return generateAuthorityMetadata(page);
}

export default async function GuidePage({ params }: GuidePageProps) {
  const { slug } = await params;
  const page = getAuthorityPage('guide', slug);

  if (!page) {
    notFound();
  }

  return <AuthorityPageTemplate page={page} />;
}
