'use client';

import React, { useState } from 'react';
import { Share2, Printer, Link2, Check, User } from 'lucide-react';

interface Author {
  name: string;
  role: string;
  image?: string;
}

interface GuideHeroProps {
  title: string;
  description: string;
  author?: Author;
  updatedAt: string;
  readingTime?: string;
}

export function GuideHero({
  title,
  description,
  author,
  updatedAt,
  readingTime = '5 min read',
}: GuideHeroProps) {
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy link', err);
    }
  };

  const handleShare = async () => {
    const shareData = {
      title: title,
      text: description,
      url: window.location.href,
    };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          console.error('Error sharing content', err);
        }
      }
    } else {
      // Fallback: Copy link
      handleCopyLink();
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 border-b border-border pb-8 md:pb-10">
      <h1 className="text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-6xl font-heading leading-tight">
        {title}
      </h1>
      <p className="text-lg leading-relaxed text-muted-foreground max-w-4xl">
        {description}
      </p>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pt-2">
        {/* Author / Date Info */}
        {author && (
          <div className="flex items-center gap-4">
            {author.image ? (
              <img
                src={author.image}
                alt={author.name}
                className="h-12 w-12 rounded-full object-cover shadow-sm ring-2 ring-primary/10"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground border border-border">
                <User className="h-6 w-6" />
              </div>
            )}
            <div>
              <p className="font-bold text-foreground leading-tight text-base">{author.name}</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span className="font-semibold uppercase tracking-wider text-primary">{author.role}</span>
                <span className="text-border">•</span>
                <span>Updated {updatedAt}</span>
                <span className="text-border">•</span>
                <span className="font-medium text-foreground bg-muted px-2 py-0.5 rounded-md">{readingTime}</span>
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            onClick={handleShare}
            type="button"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground shadow-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring transition-colors cursor-pointer"
            aria-label="Share guide"
          >
            {shared ? (
              <>
                <Check className="h-4 w-4 text-green-600 dark:text-green-400" />
                <span>Shared</span>
              </>
            ) : (
              <>
                <Share2 className="h-4 w-4" />
                <span>Share</span>
              </>
            )}
          </button>

          <button
            onClick={handleCopyLink}
            type="button"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground shadow-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring transition-colors cursor-pointer"
            aria-label="Copy link"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-green-600 dark:text-green-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Link2 className="h-4 w-4" />
                <span>Copy Link</span>
              </>
            )}
          </button>

          <button
            onClick={handlePrint}
            type="button"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground shadow-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring transition-colors cursor-pointer print:hidden"
            aria-label="Print guide"
          >
            <Printer className="h-4 w-4" />
            <span>Print</span>
          </button>
        </div>
      </div>
    </div>
  );
}
