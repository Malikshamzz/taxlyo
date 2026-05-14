"use client"

import * as React from "react"
import { motion } from "framer-motion"
import { WalletIcon } from "@/config/icons"
import { FintechCardBase, type BaseFintechCardProps } from "./base-card"

export interface SavingsCardProps extends BaseFintechCardProps {
  savedAmount: string | number
  goalAmount: string | number
  progress: number // 0-100
}

export function SavingsCard({ savedAmount, goalAmount, progress, icon, ...props }: SavingsCardProps) {
  const safeProgress = Math.min(Math.max(progress, 0), 100)

  return (
    <FintechCardBase icon={icon ?? <WalletIcon className="h-5 w-5" />} {...props}>
      <div className="mt-2 space-y-4">
        <div className="flex items-end justify-between">
          <div className="space-y-1">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Saved
            </div>
            <div className="font-heading text-xl md:text-2xl font-semibold tracking-tight text-foreground">
              {savedAmount}
            </div>
          </div>
          <div className="space-y-1 text-right">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Goal
            </div>
            <div className="font-heading text-lg font-medium tracking-tight text-muted-foreground">
              {goalAmount}
            </div>
          </div>
        </div>

        <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/60">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${safeProgress}%` }}
            transition={{ duration: 1, delay: props.delay ? props.delay + 0.2 : 0.2, ease: "easeOut" }}
            className="absolute inset-y-0 left-0 rounded-full bg-primary"
          />
        </div>
      </div>
    </FintechCardBase>
  )
}

