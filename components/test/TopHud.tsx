import { useEffect, useState } from "react";
import { useAim } from "@/components/aim/AimArena";

/* ---------- 顶部 HUD ---------- */
export function TopHud({
  title,
  subtitle,
  round,
  candidate,
  eDpi,
  progressLabel = "目标",
}: {
  title: string;
  subtitle: string;
  round: string;
  candidate: string;
  /** 省略时不显示 eDPI（盲测 A/B：界面不透露任何一方的灵敏度数值）。 */
  eDpi?: number;
  progressLabel?: string;
}) {
  const { phase, sceneRef, registerOverlay, subscribeProgress } = useAim();
  const [progress, setProgress] = useState("");

  // 场景进度只在 onFrame 里写入；AimArena 每帧比较标签，变化时才通知，
  // 替代每 250ms 轮询 setState（4 次/秒重渲染整棵测试树）。
  // 订阅时立即同步一次，避免恢复/切换后显示旧值。
  useEffect(() => {
    if (phase !== "running") return;
    const sync = () => {
      const p = sceneRef.current.progress;
      setProgress(p ? p.label : "");
    };
    sync();
    return subscribeProgress(sync);
  }, [phase, sceneRef, subscribeProgress]);

  if (phase !== "running") return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-[60] flex items-start justify-between gap-2 p-2 sm:p-5">
      <div ref={registerOverlay} className="glass px-3 py-2 sm:px-4 sm:py-3">
        <div className="font-display text-sm font-semibold uppercase tracking-[0.2em] text-accent sm:text-base">
          {title}
        </div>
        <div className="mt-0.5 hidden text-xs text-dim sm:block">{subtitle}</div>
        <div
          aria-live="polite"
          className="mt-1 flex items-center gap-2 font-mono text-xs text-good"
        >
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-good" aria-hidden="true" />
          <span>
            {progressLabel} {progress || "—"}
          </span>
        </div>
      </div>
      <div ref={registerOverlay} className="glass px-3 py-2 text-right sm:px-4 sm:py-3">
        <div className="hidden text-[11px] font-bold uppercase tracking-[0.18em] text-dim sm:block">
          {round}
        </div>
        <div className="font-display text-xl font-semibold tracking-wide text-fg sm:text-2xl">
          {candidate}
          {eDpi !== undefined ? (
            <span className="ml-2 font-mono text-xs font-normal text-dim">eDPI {eDpi}</span>
          ) : null}
        </div>
        <div className="mt-0.5 hidden font-mono text-[11px] text-dim sm:block">
          <kbd>ESC</kbd> 暂停
        </div>
      </div>
    </div>
  );
}
