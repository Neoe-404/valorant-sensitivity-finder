import type { Metadata } from "next";
import Link from "next/link";
import { Crosshair } from "lucide-react";

export const metadata: Metadata = {
  title: "页面不存在 · Valorant Sensitivity Finder",
  description: "你访问的页面可能已被移动或删除。返回首页，继续寻找适合你的 VALORANT 灵敏度。",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <span className="mb-6 grid h-16 w-16 -skew-x-6 place-items-center bg-accent/15 text-accent">
        <span className="skew-x-6">
          <Crosshair size={28} />
        </span>
      </span>
      <p className="eyebrow">404 · Not Found</p>
      <h1 className="mt-2 font-display text-4xl font-semibold uppercase tracking-wide">
        页面不存在
      </h1>
      <p className="mt-3 text-sm text-dim">你访问的页面可能已被移动或删除。</p>
      <Link href="/" className="btn-primary mt-6">
        返回首页
      </Link>
    </main>
  );
}
