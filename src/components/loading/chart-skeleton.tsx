"use client"

import { cn } from "@/lib/utils"
import { Skeleton } from "./skeleton"
import { Card } from "@/components/ui/card"

export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <Card className={cn("p-6 backdrop-blur-xl bg-background/50 border-border/50 rounded-2xl flex flex-col h-full", className)}>
      <div className="space-y-2 mb-6">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-48" />
      </div>
      <div className="flex-1 min-h-[250px] w-full flex items-end justify-between gap-2 pt-8">
        {Array.from({ length: 9 }).map((_, i) => {
          // Create a wave-like pattern for the skeleton bars
          const height = Math.max(20, 30 + Math.sin(i * 0.8) * 30 + Math.random() * 20)
          return (
            <Skeleton
              key={i}
              className="w-full rounded-t-sm rounded-b-none transition-all"
              style={{
                height: `${height}%`,
                opacity: Math.max(0.3, 1 - i * 0.08),
              }}
            />
          )
        })}
      </div>
    </Card>
  )
}
