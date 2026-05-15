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
    <div className="my-16 p-10 bg-slate-900 rounded-[40px] text-white overflow-hidden relative">
      <div className="absolute top-0 right-0 p-8 opacity-10">
        <Calculator size={180} />
      </div>
      
      <div className="relative z-10">
        <h3 className="text-2xl font-extrabold mb-8">{title}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tools.map((tool, i) => (
            <Link 
              key={i} 
              href={tool.href}
              className="p-6 bg-white/5 border border-white/10 rounded-3xl hover:bg-white/10 transition-all group flex justify-between items-center"
            >
              <div>
                <h4 className="font-bold text-lg mb-1 group-hover:text-blue-400 transition-colors">
                  {tool.name}
                </h4>
                <p className="text-slate-400 text-sm">
                  {tool.description}
                </p>
              </div>
              <ArrowUpRight className="text-slate-500 group-hover:text-blue-400 group-hover:translate-x-1 group-hover:-translate-y-1 transition-all" size={24} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};
