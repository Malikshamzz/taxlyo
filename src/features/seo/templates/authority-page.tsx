import ArticleLayout from '@/components/seo/article-layout';
import { ContentRenderer } from '@/components/seo/content-renderer';
import type { AuthorityPage } from '../types';
import { getAuthorityBlocks } from '../services';
import { buildAuthoritySchemas, SchemaRenderer } from '../schemas';

interface AuthorityPageTemplateProps {
  page: AuthorityPage;
}

export function AuthorityPageTemplate({ page }: AuthorityPageTemplateProps) {
  return (
    <ArticleLayout
      breadcrumbs={page.breadcrumbs}
      hero={
        <div className="space-y-5">
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-blue-600">
            {page.kind} intelligence
          </p>
          <h1 className="max-w-4xl text-4xl font-extrabold tracking-tight text-slate-900 lg:text-6xl">
            {page.title}
          </h1>
          <p className="max-w-3xl text-lg leading-8 text-slate-600">
            {page.aiSummary}
          </p>
        </div>
      }
      author={{
        name: page.author.name,
        role: page.author.role,
        updatedAt: new Date(page.updatedAt).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }),
      }}
      toc={
        <ul className="space-y-3 text-sm text-slate-600">
          <li><a href="#authority-summary" className="hover:text-blue-600">Authority summary</a></li>
          <li><a href="#semantic-links" className="hover:text-blue-600">Semantic links</a></li>
          <li><a href="#faq" className="hover:text-blue-600">Questions</a></li>
        </ul>
      }
    >
      <div id="authority-summary">
        <ContentRenderer blocks={getAuthorityBlocks(page)} />
      </div>
      <div id="semantic-links" />
      <div id="faq" />
      <SchemaRenderer graph={buildAuthoritySchemas(page)} />
    </ArticleLayout>
  );
}
