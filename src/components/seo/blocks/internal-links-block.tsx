import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

interface InternalLinksBlockProps {
  title: string;
  links: {
    label: string;
    href: string;
    description?: string;
  }[];
}

export const InternalLinksBlock: React.FC<InternalLinksBlockProps> = ({ title, links }) => {
  return (
    <div className="my-12 p-8 bg-muted/40 rounded-3xl border border-border">
      <h3 className="text-xl font-extrabold text-foreground mb-6">{title}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {links.map((link, index) => (
          <Link 
            key={index} 
            href={link.href}
            className="flex items-center justify-between p-4 bg-card rounded-2xl border border-border hover:border-primary/50 hover:shadow-md transition-all group"
          >
            <div>
              <span className="font-bold text-foreground group-hover:text-primary block">
                {link.label}
              </span>
              {link.description && (
                <span className="text-sm text-muted-foreground">{link.description}</span>
              )}
            </div>
            <ArrowRight className="text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-1 transition-all" size={20} />
          </Link>
        ))}
      </div>
    </div>
  );
};
