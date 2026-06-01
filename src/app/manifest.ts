import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: siteConfig.colors.primary,
    orientation: "portrait-primary",
    categories: ["finance", "productivity"],
    icons: [
      {
        src: siteConfig.favicon,
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Dashboard",
        url: "/dashboard",
        icons: [{ src: siteConfig.favicon, sizes: "any", type: "image/svg+xml" }],
      },
      {
        name: "New Return",
        url: "/tax-returns/new",
        icons: [{ src: siteConfig.favicon, sizes: "any", type: "image/svg+xml" }],
      },
    ],
  };
}
