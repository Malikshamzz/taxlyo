"use client"

import * as React from "react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"

type ConfidenceLevel = "high" | "moderate" | "limited"

interface ConfidenceIndicatorProps {
  level: ConfidenceLevel
  className?: string
}

const levelConfig: Record<ConfidenceLevel, { color: string; bars: number; label: string }> = {
  high: { color: "bg-emerald-500", bars: 3, label: "High Confidence" },
  moderate: { color: "bg-amber-500", bars: 2, label: "Moderate Confidence" },
  limited: { color: "bg-red-500", bars: 1, label: "Limited Confidence" },
}

export function ConfidenceIndicator({ level, className }: ConfidenceIndicatorProps) {
  const config = levelConfig[level]

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center gap-1">
        {[1, 2, 3].map((index) => (
          <motion.div
            key={index}
            initial={{ opacity: 0.3 }}
            animate={{ 
              opacity: index <= config.bars ? 1 : 0.2,
            }}
            className={cn(
              "h-1.5 w-6 rounded-full transition-colors",
              index <= config.bars ? config.color : "bg-muted"
            )}
          />
        ))}
      </div>
      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground/80">
        {config.label}
      </span>
    </div>
  )
}
