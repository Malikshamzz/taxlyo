import React from 'react';
import { ArrowRight } from 'lucide-react';

interface Props {
  onNext: () => void;
}

export function WelcomeStep({ onNext }: Props) {
  return (
    <div className="flex flex-col items-center justify-center text-center h-full max-w-lg mx-auto py-12">
      <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mb-8">
        <span className="text-2xl">👋</span>
      </div>
      
      <h1 className="text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight mb-4">
        Welcome to TaxLayer
      </h1>
      
      <p className="text-lg text-slate-500 mb-10 leading-relaxed">
        Let&apos;s get your profile set up so we can personalize your tax strategy and find your maximum refund.
      </p>

      <button
        type="button"
        onClick={onNext}
        className="w-full sm:w-auto px-8 py-4 bg-slate-900 text-white rounded-full font-medium text-lg hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 shadow-sm"
      >
        Get Started <ArrowRight className="w-5 h-5" />
      </button>

      <p className="mt-6 text-sm text-slate-400">
        Takes about 2 minutes. You can always change this later.
      </p>
    </div>
  );
}
