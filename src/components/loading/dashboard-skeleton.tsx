"use client"

import { cn } from "@/lib/utils"
import { SkeletonCard } from "./skeleton-card"
import { ChartSkeleton } from "./chart-skeleton"
import { TableSkeleton } from "./table-skeleton"
import { Skeleton } from "./skeleton"
import { Card } from "@/components/ui/card"

export function DashboardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("space-y-8 animate-in fade-in duration-700", className)}>
      {/* Header section */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-64" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-24 rounded-lg" />
          <Skeleton className="h-10 w-32 rounded-lg" />
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>

      {/* Main content grid */}
      <div className="grid gap-4 md:grid-cols-7">
        <div className="md:col-span-4 h-full">
          <ChartSkeleton />
        </div>
        <div className="md:col-span-3">
          <Card className="rounded-2xl border border-border/50 bg-background/50 p-6 backdrop-blur-xl h-full">
            <div className="mb-6 space-y-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48" />
            </div>
            <TableSkeleton rows={4} />
          </Card>
        </div>
      </div>
    </div>
  )
}
