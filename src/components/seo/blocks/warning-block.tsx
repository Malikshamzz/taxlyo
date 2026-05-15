import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface WarningBlockProps {
  title: string;
  content: string;
}

export const WarningBlock: React.FC<WarningBlockProps> = ({ title, content }) => {
  return (
    <div className="my-10 p-8 bg-amber-50 border-2 border-amber-200 rounded-3xl flex gap-6 items-start">
      <div className="p-3 bg-amber-200 rounded-2xl text-amber-700">
        <AlertTriangle size={32} />
      </div>
      <div>
        <h3 className="text-xl font-extrabold text-amber-900 mb-2">{title}</h3>
        <p className="text-amber-800 leading-relaxed">{content}</p>
      </div>
    </div>
  );
};
