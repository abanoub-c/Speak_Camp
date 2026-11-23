"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Tent } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  EXTRA_NAV,
  PRACTICE_NAV,
  PRIMARY_NAV,
  TRACK_NAV,
  isNavActive,
  type NavItem,
} from "./nav-config";
import { ThemeToggle } from "./ThemeToggle";

const IS_DEV = process.env.NODE_ENV !== "production";

export interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

function SidebarLink({
  item,
  active,
  collapsed,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
}) {
  const Icon = item.icon;
  const link = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] font-medium transition-colors duration-150",
        active
          ? "bg-primary-soft text-primary"
          : "text-text-muted hover:bg-surface hover:text-text",
        collapsed && "justify-center px-0",
      )}
    >
      <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  }

  return link;
}

export function Sidebar({ collapsed, onToggleCollapse }: SidebarProps) {
  const pathname = usePathname();
  const DesignIcon = EXTRA_NAV.design.icon;

  return (
    <aside
      aria-label="Sidebar"
      className={cn(
        "hidden sm:flex flex-col sticky top-0 h-screen shrink-0 border-r border-border bg-bg-subtle py-5 transition-[width] duration-200 ease-out",
        collapsed ? "w-[72px] px-2.5" : "w-[72px] px-2.5 lg:w-[248px] lg:px-3.5",
      )}
    >
      {/* Brand header */}
      <div
        className={cn(
          "flex items-center gap-2.5 pb-5",
          collapsed ? "justify-center" : "justify-center lg:justify-between lg:px-2",
        )}
      >
        <Link href="/today" className="flex items-center gap-2.5 min-w-0">
          <div className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-brand-gradient text-primary-fg">
            <Tent className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </div>
          {!collapsed && (
            <span className="hidden lg:inline font-display text-[18px] font-bold tracking-tight text-text truncate">
              SpeakCamp
            </span>
          )}
        </Link>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-text-muted transition-colors hover:bg-surface hover:text-text cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav aria-label="Main navigation" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {PRIMARY_NAV.map((item) => (
          <SidebarLink
            key={item.href}
            item={item}
            active={isNavActive(pathname, item.href)}
            collapsed={collapsed}
          />
        ))}

        {!collapsed && (
          <div className="hidden lg:block px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
            Practice
          </div>
        )}
        {collapsed && <div className="my-2 h-px bg-border" aria-hidden="true" />}

        {PRACTICE_NAV.map((item) => (
          <SidebarLink
            key={item.href}
            item={item}
            active={isNavActive(pathname, item.href)}
            collapsed={collapsed}
          />
        ))}

        {!collapsed && (
          <div className="hidden lg:block px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
            Track
          </div>
        )}
        {collapsed && <div className="my-2 h-px bg-border" aria-hidden="true" />}

        {TRACK_NAV.map((item) => (
          <SidebarLink
            key={item.href}
            item={item}
            active={isNavActive(pathname, item.href)}
            collapsed={collapsed}
          />
        ))}
      </nav>

      {/* Footer */}
      <div className="mt-auto flex flex-col gap-1 pt-3 border-t border-border">
        {IS_DEV && (
          <Link
            href={EXTRA_NAV.design.href}
            aria-current={isNavActive(pathname, EXTRA_NAV.design.href) ? "page" : undefined}
            title={EXTRA_NAV.design.label}
            className={cn(
              "flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] font-medium transition-colors duration-150",
              isNavActive(pathname, EXTRA_NAV.design.href)
                ? "bg-primary-soft text-primary"
                : "text-text-muted hover:bg-surface hover:text-text",
              collapsed ? "justify-center px-0" : "justify-center px-0 lg:justify-start lg:px-3",
            )}
          >
            <DesignIcon className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {!collapsed && <span className="hidden lg:inline truncate">Design System</span>}
          </Link>
        )}

        <div className={cn(!collapsed && "hidden lg:block")}>
          <ThemeToggle collapsed={collapsed} />
        </div>
        {!collapsed && (
          <div className="lg:hidden">
            <ThemeToggle collapsed />
          </div>
        )}

        {collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            className="hidden lg:flex h-10 w-full items-center justify-center rounded-[var(--radius-md)] text-text-muted transition-colors hover:bg-surface hover:text-text cursor-pointer"
          >
            <PanelLeftOpen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>
    </aside>
  );
}
