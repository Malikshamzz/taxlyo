"use client"

import * as React from "react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"

interface ReadinessMeterProps {
  value: number // 0 to 100
  label?: string
  className?: string
}

export function ReadinessMeter({ value, label = "Readiness", className }: ReadinessMeterProps) {
  const radius = 18
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (value / 100) * circumference

  return (
    <div className={cn("flex items-center gap-3 md:gap-4 rounded-xl md:rounded-2xl border border-border/50 bg-background/50 p-3 md:p-4 shadow-sm backdrop-blur-sm", className)}>
      <div className="relative flex h-10 w-10 md:h-12 md:w-12 items-center justify-center">
        <svg className="h-full w-full -rotate-90 transform">
          <circle
            cx="24"
            cy="24"
            r={radius}
            stroke="currentColor"
            strokeWidth="4"
            fill="transparent"
            className="text-muted/30"
          />
          <motion.circle
            cx="24"
            cy="24"
            r={radius}
            stroke="currentColor"
            strokeWidth="4"
            fill="transparent"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 1.5, ease: "easeOut" }}
            className="text-primary"
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute text-[11px] font-bold text-foreground">
          {Math.round(value)}%
        </span>
      </div>
      <div className="flex flex-col">
        <span className="text-sm font-semibold text-foreground leading-none">{label}</span>
        <span className="mt-1 text-xs text-muted-foreground leading-tight">System evaluation based on current data consistency</span>
      </div>
    </div>
  )
}
