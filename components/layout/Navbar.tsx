"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Crosshair, Home, Settings, History, Target, ArrowRight } from "lucide-react";

const LINKS = [
  { href: "/", label: "首页", icon: Home },
  { href: "/setup", label: "设置", icon: Settings },
  { href: "/test", label: "测试", icon: Target },
  { href: "/history", label: "历史", icon: History },
];

export function Navbar() {
  const pathname = usePathname().replace(/\/+$/, "") || "/";
  if (pathname === "/test") return null; // 测试全屏

  return (
    <header className="sticky top-0 z-40 border-b border-line/60 bg-void/85 backdrop-blur-md">
      <div
        className="h-0.5 bg-gradient-to-r from-accent via-accent/60 to-transparent"
        aria-hidden="true"
      />
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="grid h-8 w-8 -skew-x-6 place-items-center bg-accent text-white transition group-hover:bg-accent-2">
            <span className="skew-x-6">
              <Crosshair size={16} />
            </span>
          </span>
          <span className="font-display text-lg font-semibold uppercase tracking-wide text-fg">
            Sensitivity<span className="text-accent">Finder</span>
          </span>
        </Link>
        <div className="flex items-center gap-1">
          {LINKS.map((l) => {
            const active = pathname === l.href;
            const Icon = l.icon;
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-label={l.label}
                aria-current={active ? "page" : undefined}
                className={`relative flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-xs font-semibold transition ${
                  active ? "bg-accent/10 text-accent" : "text-dim hover:bg-panel-2 hover:text-fg"
                }`}
              >
                <Icon size={14} />
                <span className="hidden sm:inline">{l.label}</span>
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 -bottom-[11px] h-0.5 bg-accent"
                  />
                ) : null}
              </Link>
            );
          })}
          <Link
            href="/setup"
            className="ml-2 hidden items-center gap-1.5 rounded-[2px] bg-accent px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-accent-2 sm:inline-flex"
          >
            开始测试 <ArrowRight size={13} />
          </Link>
        </div>
      </nav>
    </header>
  );
}
