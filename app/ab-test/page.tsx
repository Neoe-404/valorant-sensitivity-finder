"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ABSession } from "@/components/test/ABSession";
import { AB_VERDICT_LABELS } from "@/lib/ab-verification";
import { getSessionForResults } from "@/lib/storage";
import { FlaskConical, RotateCcw } from "lucide-react";
import type { SessionSnapshot } from "@/types";

export default function ABTestPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-2xl px-4 py-20">
          <div className="h-24 animate-pulse rounded-[2px] border border-line bg-panel" />
        </main>
      }
    >
      <ABTestContent />
    </Suspense>
  );
}

function ABTestContent() {
  const searchParams = useSearchParams();
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "empty">("loading");
  const [redo, setRedo] = useState(false);

  useEffect(() => {
    const snap = getSessionForResults(searchParams.get("id"));
    setSnapshot(snap);
    setPhase(snap ? "ready" : "empty");
  }, [searchParams]);

  if (phase === "loading") {
    return (
      <main className="mx-auto max-w-2xl px-4 py-20">
        <div className="h-24 animate-pulse rounded-[2px] border border-line bg-panel" />
      </main>
    );
  }

  if (phase === "empty" || !snapshot) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center">
        <FlaskConical size={40} className="mb-6 text-accent" />
        <h1 className="text-2xl font-bold">未找到这次测试结果</h1>
        <p className="mt-3 text-sm text-dim">
          盲测复测需要一次已完成的搜索结果。请先完成一次灵敏度测试。
        </p>
        <Link href="/test" className="btn-primary mt-6">
          去测试
        </Link>
      </main>
    );
  }

  if (snapshot.recommendation.sensitivity === snapshot.settings.baseSensitivity) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center">
        <FlaskConical size={40} className="mb-6 text-accent" />
        <h1 className="text-2xl font-bold">推荐值与原值相同</h1>
        <p className="mt-3 text-sm text-dim">
          本次推荐值就是原灵敏度 {snapshot.settings.baseSensitivity.toFixed(3)}，无需盲测复测。
        </p>
        <Link href={`/results?id=${snapshot.id}`} className="btn-primary mt-6">
          返回结果
        </Link>
      </main>
    );
  }

  if (snapshot.abVerification && !redo) {
    const ab = snapshot.abVerification;
    return (
      <main className="mx-auto flex min-h-[75vh] max-w-xl items-center px-4 py-12">
        <section className="panel-featured w-full p-6 sm:p-8">
          <p className="eyebrow">Blind A/B · 已完成</p>
          <h1 className="mt-2 font-display text-3xl font-semibold uppercase tracking-wide">
            {AB_VERDICT_LABELS[ab.verdict]}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-dim">{ab.summary}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`/results?id=${snapshot.id}`} className="btn-primary">
              查看完整结果
            </Link>
            <button className="btn-ghost" onClick={() => setRedo(true)}>
              <RotateCcw size={16} /> 重新盲测
            </button>
          </div>
        </section>
      </main>
    );
  }

  return <ABSession key={redo ? "redo" : "first"} snapshot={snapshot} />;
}
