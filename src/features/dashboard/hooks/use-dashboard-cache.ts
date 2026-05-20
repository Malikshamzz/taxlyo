"use client";

import * as React from "react";
import type { DashboardViewModel } from "../types";
import { saveDashboardState } from "@/lib/cache/dashboard-cache";

export function useDashboardCache(data: DashboardViewModel) {
  React.useEffect(() => {
    void saveDashboardState(data);
  }, [data]);
}
