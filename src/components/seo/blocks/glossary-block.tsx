import React from 'react';
import Link from 'next/link';

interface GlossaryBlockProps {
  terms: {
    term: string;
    slug: string;
    definition: string;
  }[];
}

export const GlossaryBlock: React.FC<GlossaryBlockProps> = ({ terms }) => {
  return (
    <div className="my-12">
      <h2 className="text-2xl font-bold mb-6 text-foreground border-b border-border pb-2">
        Tax Terms You Need to Know
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {terms.map((item, index) => (
          <div key={index} className="p-6 bg-muted/40 rounded-2xl border border-border hover:border-primary/50 transition-colors group">
            <Link 
              href={`/glossary/${item.slug}`}
              className="text-lg font-bold text-foreground group-hover:text-primary mb-2 block"
            >
              {item.term}
            </Link>
            <p className="text-sm text-muted-foreground line-clamp-2">
              {item.definition}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
