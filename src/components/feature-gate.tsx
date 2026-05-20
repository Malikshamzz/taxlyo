import type { ReactNode } from "react";
import { isEngineFeatureEnabled, type EngineFeatureFlag } from "@/config/features";

interface FeatureGateProps {
  flag: EngineFeatureFlag;
  children: ReactNode;
  fallback?: ReactNode;
}

export function FeatureGate({ flag, children, fallback = null }: FeatureGateProps) {
  return isEngineFeatureEnabled(flag) ? children : fallback;
}
