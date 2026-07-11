import React from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen } from 'lucide-react';

interface RelatedContentBlockProps {
  title?: string;
  items: {
    title: string;
    slug: string;
    type: string;
    description?: string;
  }[];
}

export const RelatedContentBlock: React.FC<RelatedContentBlockProps> = ({ 
  title = "Related Intelligence", 
  items 
}) => {
  return (
    <div className="my-16">
      <h3 className="text-2xl font-extrabold text-foreground mb-8 border-b border-border pb-4">
        {title}
      </h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {items.map((item, i) => (
          <Link 
            key={i} 
            href={item.slug}
            className="p-6 bg-muted/40 rounded-3xl border border-border hover:border-primary/50 hover:bg-card hover:shadow-xl transition-all group"
          >
            <div className="flex justify-between items-start mb-3">
              <span className="px-3 py-1 bg-card text-muted-foreground text-[10px] font-bold uppercase tracking-widest rounded-full border border-border">
                {item.type}
              </span>
              <BookOpen size={16} className="text-muted-foreground/50 group-hover:text-primary transition-colors" />
            </div>
            <h4 className="text-xl font-bold text-foreground group-hover:text-primary mb-2 leading-tight">
              {item.title}
            </h4>
            {item.description && (
              <p className="text-muted-foreground text-sm line-clamp-2">
                {item.description}
              </p>
            )}
            <div className="mt-4 flex items-center gap-1 text-primary text-sm font-bold opacity-0 group-hover:opacity-100 transition-opacity">
              Read Guide <ArrowRight size={14} />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
};
