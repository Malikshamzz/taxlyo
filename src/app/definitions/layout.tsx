import { SeoSiteShell } from "@/components/layout/seo-site-shell";

export default function DefinitionsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <SeoSiteShell>{children}</SeoSiteShell>;
}
