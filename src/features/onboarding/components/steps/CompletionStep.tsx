import { Loader2, CheckCircle } from 'lucide-react';

interface Props {
  isSubmitting: boolean;
  editMode?: boolean;
}

export function CompletionStep({ isSubmitting, editMode = false }: Props) {
  return (
    <div className="flex h-full max-w-lg flex-col items-center justify-center py-12 text-center">
      <div className="relative mb-8 flex size-20 items-center justify-center rounded-full bg-success/10">
        <CheckCircle className="size-10 text-success" />
        {isSubmitting && (
          <div className="absolute inset-0 animate-spin rounded-full border-4 border-success/20 border-t-success" />
        )}
      </div>

      <h2 className="mb-4 text-3xl font-semibold tracking-normal sm:text-4xl">
        {editMode ? 'Ready to save your updates?' : 'You\'re all set!'}
      </h2>

      <p className="mb-10 text-lg leading-relaxed text-muted-foreground">
        {editMode
          ? 'We will revalidate the normalized tax profile before returning you to the dashboard.'
          : 'We\'ve personalized your Taxlyo experience based on your profile.'}
      </p>

      {isSubmitting ? (
        <div className="flex items-center justify-center gap-3 rounded-full bg-secondary px-6 py-3 font-medium text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-primary" />
          {editMode ? 'Saving your tax profile...' : 'Preparing your dashboard...'}
        </div>
      ) : (
        <button
          type="submit"
          className="flex w-full items-center justify-center rounded-full bg-primary px-8 py-4 text-lg font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 sm:w-auto"
        >
          {editMode ? 'Save updates and return to Dashboard' : 'Go to Dashboard'}
        </button>
      )}
    </div>
  );
}
