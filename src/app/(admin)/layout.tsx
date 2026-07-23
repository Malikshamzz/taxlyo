import Link from "next/link";
import { adminNav } from "@/config/navigation";
import { BrandLogo } from "@/components/brand/brand-logo";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { requireAdmin, getAdminRole, ROUTE_PERMISSIONS } from "@/lib/auth/require-admin";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await requireAdmin();
  const role = getAdminRole(admin) || 'developer-admin';

  // Filter navigation items based on active role permissions
  const filteredNav = adminNav.filter((item) => {
    const allowedRoles = ROUTE_PERMISSIONS[item.href];
    if (!allowedRoles) return role === 'super-admin';
    return allowedRoles.includes(role);
  });

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="border-b bg-card">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-4 py-3 lg:px-6">
          <BrandLogo priority imageClassName="size-8" textClassName="text-lg" />
          <div className="flex items-center gap-3">
            <ThemeSwitcher variant="outline" />
            <div className="rounded-full border bg-background px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary shadow-sm">
              {role.replace('-', ' ')}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1600px] gap-4 px-4 py-4 lg:grid-cols-[260px_1fr] lg:px-6">
        <aside className="lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
          <nav className="grid max-h-[calc(100vh-2rem)] gap-1 overflow-y-auto rounded-lg border bg-card p-2 shadow-sm">
            {filteredNav.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Icon className="size-4 text-primary" aria-hidden />
                  {item.title}
                </Link>
              );
            })}
          </nav>
        </aside>
        <main className="min-w-0 flex-1 pb-10">{children}</main>
      </div>
    </div>
  );
}
