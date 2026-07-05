import React from 'react';
import Link from 'next/link';
import { Calculator, ArrowUpRight } from 'lucide-react';

interface Tool {
  name: string;
  description: string;
  href: string;
  icon?: 'calculator' | 'search' | 'list';
}

interface ToolsBlockProps {
  title?: string;
  tools: Tool[];
}

export const ToolsBlock: React.FC<ToolsBlockProps> = ({ 
  title = "Free Tax Tools", 
  tools 
}) => {
  return (
    <div className="my-16 p-8 lg:p-10 bg-slate-50 dark:bg-slate-900/20 border border-slate-200 dark:border-slate-800 rounded-[32px] overflow-hidden relative">
      <div className="absolute top-0 right-0 p-8 opacity-[0.03] dark:opacity-[0.08] text-indigo-600 dark:text-indigo-400 pointer-events-none">
        <Calculator size={180} />
      </div>
      
      <div className="relative z-10">
        <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mb-8">{title}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tools.map((tool, i) => (
            <Link 
              key={i} 
              href={tool.href}
              className="p-6 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm hover:shadow-md hover:border-indigo-600 dark:hover:border-indigo-400 transition-all duration-300 group flex justify-between items-center"
            >
              <div>
                <h4 className="font-bold text-lg text-slate-900 dark:text-slate-50 mb-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                  {tool.name}
                </h4>
                <p className="text-slate-600 dark:text-slate-400 text-sm">
                  {tool.description}
                </p>
              </div>
              <ArrowUpRight className="text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-1 group-hover:-translate-y-1 transition-all shrink-0 ml-4" size={24} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};
