"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/test", label: "测试" },
  { href: "/ab-test", label: "A/B 盲测" },
  { href: "/results", label: "结果" },
  { href: "/history", label: "历史" },
];

export function Navbar() {
  const pathname = usePathname().replace(/\/+$/, "") || "/";
  if (pathname === "/test" || pathname === "/ab-test") return null; // 测试全屏

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-void/85 backdrop-blur-md">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="font-display text-lg font-bold uppercase tracking-[0.08em] text-fg"
          aria-label="SENS FINDER 首页"
        >
          SENS<span className="text-accent">{"//"}</span>FINDER
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          {LINKS.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`px-2 py-1.5 text-xs font-semibold transition-colors duration-150 sm:px-3 ${
                  active ? "text-accent" : "text-dim hover:text-white"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
          <Link
            href="/setup"
            className="ml-1 hidden border border-fg/40 px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-fg transition-colors duration-150 hover:border-accent hover:text-accent active:scale-[0.97] sm:inline-flex"
          >
            开始测试
          </Link>
        </div>
      </nav>
    </header>
  );
}
