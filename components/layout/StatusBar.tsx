"use client";

import { usePathname } from "next/navigation";

/**
 * Bottom fixed status bar (AimPro vim-style): mode badge + path-like text.
 * Test pages drive their own badge inside the arena (RUN/PAUSE); here we
 * show READY everywhere else, EDIT on setup. Colour hard-cuts, no motion.
 */
export function StatusBar() {
  const pathname = usePathname().replace(/\/+$/, "") || "/";
  if (pathname === "/test" || pathname === "/ab-test") return null;
  const editing = pathname === "/setup";
  const path =
    pathname === "/"
      ? "~/sens/home"
      : pathname === "/setup"
        ? "~/sens/setup"
        : pathname === "/results"
          ? "~/sens/results"
          : pathname === "/history"
            ? "~/sens/history"
            : `~/sens${pathname}`;
  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 flex h-[44px] items-center justify-between gap-3 border-t border-line bg-panel/95 px-4 font-mono text-[11px] text-dim backdrop-blur-md sm:px-6">
      <span className="flex min-w-0 items-center gap-3">
        <span className={`status-badge ${editing ? "bg-edit" : "bg-good"}`}>
          {editing ? "EDIT" : "READY"}
        </span>
        <span className="truncate">{path}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2 uppercase tracking-[0.18em]">
        <span className="breathe h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        <span className="hidden sm:inline">local · no account</span>
        <span className="sm:hidden">local</span>
      </span>
    </footer>
  );
}
