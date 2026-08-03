"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Upload,
  Users,
  ShoppingCart,
  Workflow,
  Settings,
  Database,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/import", label: "New Import", icon: Upload },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/orders", label: "Orders", icon: ShoppingCart },
  { href: "/workflows", label: "Workflows", icon: Workflow },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-[#0b0f14] text-ink">
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-surface-border bg-surface-raised md:flex">
          <div className="flex items-center gap-2.5 border-b border-surface-border px-4 py-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-accent/15 text-accent">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight">DataPilot</div>
              <div className="text-[11px] text-ink-faint">Data onboarding</div>
            </div>
          </div>
          <nav className="flex flex-1 flex-col gap-0.5 p-2">
            {NAV.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                    active
                      ? "bg-accent/10 text-ink"
                      : "text-ink-muted hover:bg-surface-overlay hover:text-ink",
                  )}
                >
                  <Icon className={cn("h-4 w-4", active ? "text-accent" : "text-ink-faint")} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-surface-border p-3 text-[11px] text-ink-faint">
            Local SQLite · Heuristic mapping
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex items-center justify-between border-b border-surface-border bg-[#0b0f14]/90 px-4 py-3 backdrop-blur md:px-6">
            <div className="md:hidden">
              <span className="text-sm font-semibold">DataPilot</span>
            </div>
            <div className="hidden text-xs text-ink-faint md:block">
              Raw data → Inspect → Map → Validate → Import → Operate
            </div>
            <Link
              href="/import"
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-strong"
            >
              New Import
            </Link>
          </header>
          <main className="flex-1 px-4 py-5 md:px-6 md:py-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
