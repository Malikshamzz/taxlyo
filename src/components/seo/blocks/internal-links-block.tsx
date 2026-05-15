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
    <div className="my-12 p-8 bg-slate-50 rounded-3xl border border-slate-100">
      <h3 className="text-xl font-extrabold text-slate-900 mb-6">{title}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {links.map((link, index) => (
          <Link 
            key={index} 
            href={link.href}
            className="flex items-center justify-between p-4 bg-white rounded-2xl border border-slate-100 hover:border-blue-300 hover:shadow-md transition-all group"
          >
            <div>
              <span className="font-bold text-slate-800 group-hover:text-blue-600 block">
                {link.label}
              </span>
              {link.description && (
                <span className="text-sm text-slate-500">{link.description}</span>
              )}
            </div>
            <ArrowRight className="text-slate-300 group-hover:text-blue-600 group-hover:translate-x-1 transition-all" size={20} />
          </Link>
        ))}
      </div>
    </div>
  );
};
