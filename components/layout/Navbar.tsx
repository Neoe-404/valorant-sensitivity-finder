"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Moon, Sun } from "lucide-react";
import { applyTheme, readAppliedTheme, subscribeTheme, type ThemeMode } from "@/lib/theme";

const LINKS = [
  { href: "/", label: "首页" },
  { href: "/setup", label: "测试设置" },
  { href: "/test", label: "测试" },
  { href: "/ab-test", label: "A/B 盲测" },
  { href: "/results", label: "结果" },
  { href: "/history", label: "历史记录" },
];

function ReportNav() {
  const params = useSearchParams();
  const demo = params.get("demo") === "1" && !params.has("id");
  return (
    <Link
      href={demo ? "/results?demo=1" : "/results?" + params.toString()}
      aria-current="page"
      className="relative flex h-14 items-center px-2 font-bold text-fg sm:h-[60px] sm:px-1.5"
    >
      {demo ? "示例报告" : "测试结果"}
      <span aria-hidden="true" className="nav-beam absolute inset-x-0 bottom-0 h-[3px] bg-accent" />
    </Link>
  );
}

export function Navbar() {
  const pathname = usePathname().replace(/\/+$/, "") || "/";
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setTheme(readAppliedTheme());
    setMounted(true);
    return subscribeTheme(setTheme);
  }, []);

  if (pathname === "/test" || pathname === "/ab-test") return null;

  const isDark = mounted && theme === "dark";
  const nextTheme: ThemeMode = isDark ? "light" : "dark";

  const onToggleTheme = () => {
    const applied = applyTheme(nextTheme);
    setTheme(applied);
  };

  return (
    <header className="site-nav sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-sm">
      <nav
        aria-label="主导航"
        className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-[60px] sm:px-6"
      >
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <svg
            width="26"
            height="26"
            viewBox="0 0 26 26"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle
              cx="13"
              cy="13"
              r="10"
              stroke="var(--accent-primary)"
              strokeWidth="2"
              strokeDasharray="12 3.71"
              transform="rotate(11 13 13)"
            />
            <line x1="13" y1="4" x2="13" y2="9" stroke="var(--accent-primary)" strokeWidth="1.5" />
            <line
              x1="13"
              y1="17"
              x2="13"
              y2="22"
              stroke="var(--accent-primary)"
              strokeWidth="1.5"
            />
            <line x1="4" y1="13" x2="9" y2="13" stroke="var(--accent-primary)" strokeWidth="1.5" />
            <line
              x1="17"
              y1="13"
              x2="22"
              y2="13"
              stroke="var(--accent-primary)"
              strokeWidth="1.5"
            />
            <circle cx="13" cy="13" r="1.8" fill="var(--text-primary)" />
          </svg>
          <span className="text-[18px] font-bold tracking-tight text-fg">灵敏度测绘</span>
          <span className="hidden rounded-[2px] bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-dim sm:inline">
            VALORANT
          </span>
        </Link>

        <div className="flex items-center gap-1 sm:gap-6">
          <div className="flex items-center gap-1 sm:gap-5">
            {LINKS.map((link) => {
              const active =
                link.href === "/" ? pathname === "/" : pathname === link.href.split("?")[0];
              if (active && pathname === "/results") {
                return (
                  <Suspense key={link.href} fallback={<span>报告</span>}>
                    <ReportNav />
                  </Suspense>
                );
              }
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-14 items-center px-2 text-xs transition-colors sm:h-[60px] sm:px-1.5 sm:text-[13px] ${
                    active ? "font-bold text-fg" : "text-dim hover:text-fg"
                  }`}
                >
                  <span>{link.label}</span>
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="nav-beam absolute inset-x-0 bottom-0 h-[3px] bg-accent"
                    />
                  ) : null}
                </Link>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "切换到浅色测绘图纸主题" : "切换到深色战术主题"}
            aria-pressed={isDark}
            className="theme-switch inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-xs font-medium text-dim transition-colors hover:border-line-strong hover:text-fg"
          >
            {isDark ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
            <span className="hidden sm:inline">{isDark ? "浅色" : "深色"}</span>
          </button>
        </div>
      </nav>
    </header>
  );
}
