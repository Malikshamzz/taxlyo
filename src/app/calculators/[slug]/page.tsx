import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  AuthorityPageTemplate,
  generateAuthorityMetadata,
  getAuthorityPage,
  getStaticParamsForKind,
} from '@/features/seo';

type CalculatorPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export function generateStaticParams() {
  return getStaticParamsForKind('calculator', 'slug');
}

export async function generateMetadata({ params }: CalculatorPageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = getAuthorityPage('calculator', slug);

  if (!page) {
    return { title: 'Calculator Not Found' };
  }

  return generateAuthorityMetadata(page);
}

export default async function CalculatorPage({ params }: CalculatorPageProps) {
  const { slug } = await params;
  const page = getAuthorityPage('calculator', slug);

  if (!page) {
    notFound();
  }

  return <AuthorityPageTemplate page={page} />;
}
