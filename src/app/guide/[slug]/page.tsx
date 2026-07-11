import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  generateAuthorityMetadata,
  getAuthorityPage,
  getStaticParamsForKind,
} from '@/features/seo';
import { getAuthorityBlocks } from '@/features/seo/services';
import { buildAuthoritySchemas, SchemaRenderer } from '@/features/seo/schemas';
import { ContentRenderer } from '@/components/seo/content-renderer';
import { GuideLayout } from '@/components/guide/GuideLayout';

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

export default async function UniversalGuidePage({ params }: GuidePageProps) {
  const { slug } = await params;
  const page = getAuthorityPage('guide', slug);

  if (!page) {
    notFound();
  }

  const blocks = getAuthorityBlocks(page);
  const schemas = buildAuthoritySchemas(page);

  const updatedAt = new Date(page.updatedAt).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  // Estimate reading time: ~238 wpm, use summary length as a proxy
  const wordCount = [page.aiSummary, ...page.summary, ...(page.faqs?.map(f => f.answer) ?? [])]
    .join(' ')
    .split(/\s+/).length;
  const readingTime = `${Math.max(3, Math.ceil(wordCount / 238))} min read`;

  return (
    <>
      <SchemaRenderer graph={schemas} />
      <GuideLayout
        title={page.title}
        description={page.aiSummary}
        breadcrumbs={page.breadcrumbs}
        author={{
          name: page.author.name,
          role: page.author.role,
        }}
        updatedAt={updatedAt}
        readingTime={readingTime}
      >
        <ContentRenderer blocks={blocks} />
      </GuideLayout>
    </>
  );
}
