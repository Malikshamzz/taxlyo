"use client"

import { cn } from "@/lib/utils"
import { Skeleton } from "./skeleton"
import { Card } from "@/components/ui/card"

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <Card className={cn("p-6 backdrop-blur-xl bg-background/50 border-border/50 rounded-2xl h-full", className)}>
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="flex items-start gap-3">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <div className="space-y-2 mt-1">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <div className="mt-6 space-y-3">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    </Card>
  )
}
