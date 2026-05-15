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
    <div className="my-10 bg-blue-50 border-2 border-blue-100 rounded-[32px] p-8 lg:p-12 relative overflow-hidden">
      <div className="absolute -top-4 -right-4 text-blue-100 opacity-50">
        <Zap size={160} />
      </div>
      
      <div className="relative z-10">
        <h2 className="text-2xl font-extrabold text-slate-900 mb-6 flex items-center gap-2">
          <Zap className="text-blue-600 fill-blue-600" size={24} />
          {title}
        </h2>
        
        <ul className="space-y-4 mb-8">
          {points.map((point, i) => (
            <li key={i} className="flex gap-4 items-start text-slate-700 text-lg leading-snug">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-2.5 flex-shrink-0" />
              {point}
            </li>
          ))}
        </ul>

        {verdict && (
          <div className="pt-8 border-t border-blue-200">
            <p className="text-sm font-bold uppercase tracking-widest text-blue-600 mb-2">Bottom Line</p>
            <p className="text-xl font-bold text-slate-900 leading-tight">
              {verdict}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
