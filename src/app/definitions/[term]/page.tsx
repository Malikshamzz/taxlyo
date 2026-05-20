import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  AuthorityPageTemplate,
  generateAuthorityMetadata,
  getAuthorityPage,
  getStaticParamsForKind,
} from '@/features/seo';

type DefinitionPageProps = {
  params: Promise<{
    term: string;
  }>;
};

export function generateStaticParams() {
  return getStaticParamsForKind('definition', 'term');
}

export async function generateMetadata({ params }: DefinitionPageProps): Promise<Metadata> {
  const { term } = await params;
  const page = getAuthorityPage('definition', term);

  if (!page) {
    return { title: 'Definition Not Found' };
  }

  return generateAuthorityMetadata(page);
}

export default async function DefinitionPage({ params }: DefinitionPageProps) {
  const { term } = await params;
  const page = getAuthorityPage('definition', term);

  if (!page) {
    notFound();
  }

  return <AuthorityPageTemplate page={page} />;
}
