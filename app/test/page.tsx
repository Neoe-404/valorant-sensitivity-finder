"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ActiveSession } from "@/components/test/ActiveSession";
import { RoundProgress } from "@/components/test/RoundProgress";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import {
  clearTestProgress,
  getHistoryRecord,
  loadSettings,
  loadTestProgress,
  testProgressStatus,
  watchTestProgress,
} from "@/lib/storage";
import { TestRun } from "@/lib/test-run";
import { hasMousePointer, readPointerCapabilities } from "@/lib/pointer-support";
import { Crosshair, MousePointer2, Play } from "lucide-react";
import type { PlayerSettings } from "@/types";

export default function TestPage() {
  const router = useRouter();
  const [entry, setEntry] = useState<{
    settings: PlayerSettings | null;
    resume: TestRun | null;
  } | null>(null);
  const [resumeSelected, setResumeSelected] = useState(false);
  const [discardPending, setDiscardPending] = useState(false);
  const [discardError, setDiscardError] = useState(false);
  // No fine pointer and no hover capability: genuinely touch-only by default.
  const [pointerBlocked, setPointerBlocked] = useState(false);
  // Manual override from the block page ("我有鼠标，继续测试"), kept for the
  // browser session so a reload does not re-block a mouse user.
  const [mouseOverride, setMouseOverride] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.sessionStorage.getItem("vsf:mouse-override") === "1";
    } catch {
      return false;
    }
  });

  const readEntry = useCallback(() => {
    const settings = loadSettings();
    const progress = loadTestProgress();
    const resume = progress ? TestRun.restore(progress) : null;
    if (progress && !resume) clearTestProgress(progress);
    if (!settings && !resume) {
      router.replace("/setup");
      return;
    }
    setEntry({ settings, resume });
    setDiscardError(false);
  }, [router]);

  useEffect(readEntry, [readEntry]);

  const offeredProgress = resumeSelected ? null : entry?.resume?.progress;
  useEffect(() => {
    if (!offeredProgress) return;
    const refresh = () => {
      if (testProgressStatus(offeredProgress) !== "conflict") return;
      const completed = getHistoryRecord(offeredProgress.id);
      if (completed) router.replace(`/results?id=${completed.id}`);
      else readEntry();
    };
    const unsubscribe = watchTestProgress(refresh);
    refresh();
    return unsubscribe;
  }, [offeredProgress, readEntry, router]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const queries = ["(pointer: fine)", "(pointer: coarse)", "(hover: hover)"].map((q) =>
      window.matchMedia(q),
    );
    const check = () =>
      setPointerBlocked(!hasMousePointer(readPointerCapabilities(window.matchMedia.bind(window))));
    check();
    for (const mq of queries) mq.addEventListener("change", check);
    return () => {
      for (const mq of queries) mq.removeEventListener("change", check);
    };
  }, []);

  const continueWithMouse = () => {
    try {
      window.sessionStorage.setItem("vsf:mouse-override", "1");
    } catch {
      // Private mode etc.: the override still applies for this page load.
    }
    setMouseOverride(true);
  };

  if (pointerBlocked && !mouseOverride) {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 text-center">
        <span className="mb-6 grid h-16 w-16 -skew-x-6 place-items-center bg-accent/15 text-accent">
          <span className="skew-x-6">
            <Crosshair size={28} />
          </span>
        </span>
        <p className="eyebrow">Desktop + Mouse Required</p>
        <h1 className="mt-2 font-display text-3xl font-semibold uppercase tracking-wide sm:text-4xl">
          请使用桌面电脑和鼠标完成测试
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-dim">
          瞄准测试需要锁定鼠标指针（Pointer Lock）并读取精确的鼠标移动增量，
          纯触屏设备无法提供这些数据，所以默认拦截。你可以先在手机上浏览首页、结果与历史。
        </p>
        <p className="mt-3 text-sm leading-relaxed text-dim">
          如果你用的是触屏笔记本或外接了鼠标的平板，浏览器可能误判为触屏设备。
          确认已连接鼠标后，可以手动继续测试；如果实际没有鼠标，测试开始后将无法锁定指针，
          成绩也无法正常记录。
        </p>
        <button className="btn-primary mt-6" onClick={continueWithMouse}>
          <MousePointer2 size={16} /> 我有鼠标，继续测试
        </button>
        <button className="btn-ghost mt-3" onClick={() => router.push("/")}>
          返回首页
        </button>
      </main>
    );
  }

  if (!entry) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-20">
        <div className="h-24 animate-pulse rounded-[2px] border border-line bg-panel" />
      </main>
    );
  }

  const { resume } = entry;
  if (resume && !resumeSelected) {
    const { progress, position } = resume;
    const discard = () => {
      if (!clearTestProgress(progress)) {
        setDiscardError(true);
        return;
      }
      if (entry.settings) setEntry({ settings: entry.settings, resume: null });
      else router.replace("/setup");
    };
    return (
      <>
        <main className="mx-auto flex min-h-[75vh] max-w-xl items-center px-4 py-12">
          <section className="panel-featured w-full p-6 sm:p-8">
            <p className="eyebrow">Resume · 继续测试</p>
            <h1 className="mt-2 font-display text-3xl font-semibold uppercase tracking-wide">
              发现上次测试进度
            </h1>
            <p className="mt-3 text-sm text-dim">
              {progress.settings.dpi} DPI · 灵敏度 {progress.settings.baseSensitivity.toFixed(3)} ·
              {progress.settings.mode === "quick" ? " 快速模式" : " 标准模式"}
            </p>
            {position ? (
              <div className="mt-4">
                <RoundProgress position={position} />
                <p className="mt-3 text-sm text-dim">
                  候选灵敏度 {position.currentSensitivity.toFixed(3)}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-dim">测试已完成，可以重试保存结果。</p>
            )}
            <div className="mt-6 flex flex-wrap gap-3">
              <button className="btn-primary" onClick={() => setResumeSelected(true)}>
                <Play size={16} /> {position ? "继续上次测试" : "重试保存结果"}
              </button>
              <button className="btn-ghost" onClick={() => setDiscardPending(true)}>
                重新开始
              </button>
              <button className="btn-ghost" onClick={() => router.push("/setup")}>
                返回设置
              </button>
            </div>
            {discardError ? (
              <p role="alert" className="mt-4 text-sm text-warn">
                无法清除进度。请刷新页面，查看最新保存状态后重试。
              </p>
            ) : null}
          </section>
        </main>
        <ConfirmDialog
          open={discardPending}
          title="重新开始？"
          message="重新开始会清除上次的测试进度。确定重新开始？"
          confirmLabel="重新开始"
          onConfirm={() => {
            setDiscardPending(false);
            discard();
          }}
          onCancel={() => setDiscardPending(false)}
        />
      </>
    );
  }

  const settings = resume?.progress.settings ?? entry.settings;
  return settings ? <ActiveSession settings={settings} initialRun={resume} /> : null;
}
