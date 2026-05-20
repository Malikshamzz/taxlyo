import React from 'react';

export type JsonLdNode = Record<string, unknown>;

interface SchemaRendererProps {
  graph: JsonLdNode | JsonLdNode[];
}

export function SchemaRenderer({ graph }: SchemaRendererProps) {
  const nodes = Array.isArray(graph) ? graph : [graph];

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': nodes,
        }).replace(/</g, '\\u003c'),
      }}
    />
  );
}
