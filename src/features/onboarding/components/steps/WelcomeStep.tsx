import { ArrowRight, ShieldCheck } from 'lucide-react';

interface Props {
  onNext: () => void;
}

export function WelcomeStep({ onNext }: Props) {
  return (
    <div className="flex h-full max-w-lg flex-col items-center justify-center py-12 text-center">
      <div className="mb-8 flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <ShieldCheck className="size-8" />
      </div>

      <h1 className="mb-4 text-3xl font-semibold tracking-normal sm:text-4xl">
        Welcome to TaxLayer
      </h1>

      <p className="mb-10 text-lg leading-relaxed text-muted-foreground">
        Let&apos;s get your profile set up so we can personalize your tax strategy and find your maximum refund.
      </p>

      <button
        type="button"
        onClick={onNext}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-8 py-4 text-lg font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 sm:w-auto"
      >
        Get Started <ArrowRight className="size-5" />
      </button>

      <p className="mt-6 text-sm text-muted-foreground">
        Takes about 2 minutes. You can always change this later.
      </p>
    </div>
  );
}
