import React from 'react';
import { CheckCircle2 } from 'lucide-react';

interface TakeawayBlockProps {
  points: string[];
}

export const TakeawayBlock: React.FC<TakeawayBlockProps> = ({ points }) => {
  return (
    <div className="my-10 bg-slate-100 border-l-4 border-indigo-600 dark:bg-slate-900 p-8 rounded-r-3xl overflow-hidden relative">
      <div className="absolute top-0 right-0 p-4 opacity-5 dark:opacity-10 text-indigo-600 dark:text-indigo-400">
        <CheckCircle2 size={120} />
      </div>
      <h3 className="text-xl font-extrabold text-slate-900 dark:text-slate-50 mb-6 flex items-center gap-2">
        <CheckCircle2 className="text-indigo-600 dark:text-indigo-400" size={24} />
        Key Takeaways
      </h3>
      <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {points.map((point, index) => (
          <li key={index} className="flex gap-3 text-slate-700 dark:text-slate-300 font-medium">
            <span className="text-indigo-600 dark:text-indigo-400 font-bold">•</span>
            {point}
          </li>
        ))}
      </ul>
    </div>
  );
};
