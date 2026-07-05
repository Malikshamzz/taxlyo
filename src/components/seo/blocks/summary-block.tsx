import React from 'react';
import { Zap } from 'lucide-react';

interface SummaryBlockProps {
  title?: string;
  points: string[];
  verdict?: string;
}

export const SummaryBlock: React.FC<SummaryBlockProps> = ({ 
  title = "Quick Summary", 
  points,
  verdict 
}) => {
  return (
    <div className="my-10 bg-slate-100 border-l-4 border-indigo-600 dark:bg-slate-900 rounded-r-3xl p-8 lg:p-12 relative overflow-hidden">
      <div className="absolute -top-4 -right-4 text-indigo-600/5 dark:text-indigo-400/5 opacity-50">
        <Zap size={160} />
      </div>
      
      <div className="relative z-10">
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mb-6 flex items-center gap-2">
          <Zap className="text-indigo-600 dark:text-indigo-400 fill-indigo-600 dark:fill-indigo-400" size={24} />
          {title}
        </h2>
        
        <ul className="space-y-4 mb-8">
          {points.map((point, i) => (
            <li key={i} className="flex gap-4 items-start text-slate-700 dark:text-slate-300 text-lg leading-snug font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400 mt-2.5 flex-shrink-0" />
              {point}
            </li>
          ))}
        </ul>

        {verdict && (
          <div className="pt-8 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400 mb-2">Bottom Line</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-50 leading-tight">
              {verdict}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
