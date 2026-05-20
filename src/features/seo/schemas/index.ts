import type { AuthorityPage } from '../types';
import { articleSchema } from './article-schema';
import { breadcrumbSchema } from './breadcrumb-schema';
import { calculatorHowToSchema, calculatorSchema } from './calculator-schema';
import { definitionSchema } from './definition-schema';
import { faqSchema } from './faq-schema';
import {
  financialServiceSchema,
  organizationSchema,
  webApplicationSchema,
} from './organization-schema';
import type { JsonLdNode } from './schema-renderer';

export { SchemaRenderer } from './schema-renderer';

export function buildAuthoritySchemas(page: AuthorityPage): JsonLdNode[] {
  const schemas: Array<JsonLdNode | null> = [
    organizationSchema(),
    financialServiceSchema(),
    webApplicationSchema(),
    breadcrumbSchema(page.breadcrumbs),
  ];

  if (page.kind === 'definition') {
    schemas.push(definitionSchema(page));
  } else if (page.kind === 'calculator') {
    schemas.push(calculatorSchema(page), calculatorHowToSchema(page));
  } else {
    schemas.push(articleSchema(page));
  }

  schemas.push(faqSchema(page.faqs));

  return schemas.filter((schema): schema is JsonLdNode => Boolean(schema));
}
