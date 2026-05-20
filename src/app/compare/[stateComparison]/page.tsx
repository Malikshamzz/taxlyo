import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  AuthorityPageTemplate,
  generateAuthorityMetadata,
  getAuthorityPage,
  getStaticParamsForKind,
} from '@/features/seo';

type ComparePageProps = {
  params: Promise<{
    stateComparison: string;
  }>;
};

export function generateStaticParams() {
  return getStaticParamsForKind('comparison', 'stateComparison');
}

export async function generateMetadata({ params }: ComparePageProps): Promise<Metadata> {
  const { stateComparison } = await params;
  const page = getAuthorityPage('comparison', stateComparison);

  if (!page) {
    return { title: 'Comparison Not Found' };
  }

  return generateAuthorityMetadata(page);
}

export default async function ComparePage({ params }: ComparePageProps) {
  const { stateComparison } = await params;
  const page = getAuthorityPage('comparison', stateComparison);

  if (!page) {
    notFound();
  }

  return <AuthorityPageTemplate page={page} />;
}
