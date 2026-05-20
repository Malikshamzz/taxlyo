import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  AuthorityPageTemplate,
  generateAuthorityMetadata,
  getAuthorityPage,
  getStaticParamsForKind,
} from '@/features/seo';

type StatePageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export function generateStaticParams() {
  return getStaticParamsForKind('state', 'slug');
}

export async function generateMetadata({ params }: StatePageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = getAuthorityPage('state', slug);

  if (!page) {
    return { title: 'State Guide Not Found' };
  }

  return generateAuthorityMetadata(page);
}

export default async function StatePage({ params }: StatePageProps) {
  const { slug } = await params;
  const page = getAuthorityPage('state', slug);

  if (!page) {
    notFound();
  }

  return <AuthorityPageTemplate page={page} />;
}
