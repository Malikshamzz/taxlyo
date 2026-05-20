import React from 'react';
import { Loader2, CheckCircle } from 'lucide-react';

interface Props {
  isSubmitting: boolean;
}

export function CompletionStep({ isSubmitting }: Props) {
  return (
    <div className="flex flex-col items-center justify-center text-center h-full max-w-lg mx-auto py-12">
      <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mb-8 relative">
        <CheckCircle className="w-10 h-10 text-emerald-600" />
        {isSubmitting && (
          <div className="absolute inset-0 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
        )}
      </div>
      
      <h2 className="text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight mb-4">
        You&apos;re all set!
      </h2>
      
      <p className="text-lg text-slate-500 mb-10 leading-relaxed">
        We&apos;ve personalized your TaxLayer experience based on your profile.
      </p>

      {isSubmitting ? (
        <div className="flex items-center justify-center gap-3 text-slate-600 font-medium bg-slate-100 px-6 py-3 rounded-full">
          <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
          Preparing your dashboard...
        </div>
      ) : (
        <button
          type="submit"
          className="w-full sm:w-auto px-8 py-4 bg-emerald-600 text-white rounded-full font-medium text-lg hover:bg-emerald-700 transition-colors flex items-center justify-center shadow-sm"
        >
          Go to Dashboard
        </button>
      )}
    </div>
  );
}
