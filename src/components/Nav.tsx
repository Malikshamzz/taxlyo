"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/payments", label: "Payments" },
  { href: "/documents", label: "Documents" },
  { href: "/simulations", label: "Simulations" },
  { href: "/settings", label: "Settings" },
  { href: "/support", label: "Support" },
];

export default function Nav() {
  const pathname = usePathname();

  return (
    <nav className="sticky top-0 z-10 flex items-center space-x-4 bg-white/30 backdrop-blur-lg border-b border-white/20 px-4 py-2 shadow-sm">
      {navItems.map((item) => {
        const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${isActive ? "bg-white/70 text-gray-900" : "text-gray-600 hover:bg-white/50"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
