"use client";

import * as React from "react";

const SERVICE_WORKER_URL = "/taxlayer-app-sw.js";

export function ServiceWorkerRegister() {
  React.useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;

    const register = async () => {
      try {
        await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/" });
      } catch (error) {
        console.warn("TaxLayer offline worker registration failed:", error);
      }
    };

    void register();
  }, []);

  return null;
}
