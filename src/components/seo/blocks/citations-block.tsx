import React from 'react';
import { ExternalLink } from 'lucide-react';

interface Citation {
  source: string;
  url: string;
  label: string;
  dateAccessed?: string;
}

interface CitationsBlockProps {
  citations: Citation[];
}

export const CitationsBlock: React.FC<CitationsBlockProps> = ({ citations }) => {
  return (
    <section className="my-12 p-8 bg-slate-50 rounded-3xl border border-slate-200">
      <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500 mb-6 flex items-center gap-2">
        References & Citations
      </h3>
      <ul className="space-y-4">
        {citations.map((citation, index) => (
          <li key={index} className="flex items-start gap-3 group">
            <span className="text-slate-400 font-mono text-sm mt-0.5">[{index + 1}]</span>
            <div>
              <a 
                href={citation.url} 
                target="_blank" 
                rel="noopener noreferrer nofollow"
                className="text-slate-900 font-medium hover:text-blue-600 transition-colors flex items-center gap-1.5"
              >
                {citation.label}
                <ExternalLink size={14} className="text-slate-400 group-hover:text-blue-600" />
              </a>
              <p className="text-xs text-slate-500 mt-1">
                Source: <span className="font-semibold">{citation.source}</span>
                {citation.dateAccessed && ` • Verified on ${citation.dateAccessed}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};
