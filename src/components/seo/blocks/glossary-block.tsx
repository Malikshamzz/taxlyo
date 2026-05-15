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
      <h2 className="text-2xl font-bold mb-6 text-slate-900 border-b pb-2">
        Tax Terms You Need to Know
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {terms.map((item, index) => (
          <div key={index} className="p-6 bg-slate-50 rounded-2xl border border-slate-100 hover:border-blue-200 transition-colors group">
            <Link 
              href={`/glossary/${item.slug}`}
              className="text-lg font-bold text-slate-900 group-hover:text-blue-600 mb-2 block"
            >
              {item.term}
            </Link>
            <p className="text-sm text-slate-600 line-clamp-2">
              {item.definition}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
