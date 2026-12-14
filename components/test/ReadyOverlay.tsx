import { useAim } from "@/components/aim/AimArena";
import { RoundProgress } from "@/components/test/RoundProgress";
import { ProgressSaveNotice } from "@/components/test/ProgressSaveNotice";
import type { TestPositionProgress } from "@/lib/test-run";
import { Crosshair } from "lucide-react";

/* ---------- 就绪覆盖层 ---------- */
export function ReadyOverlay({
  title,
  description,
  cta,
  progressSaved,
  hint,
  position,
  onSkipCalibration,
}: {
  title: string;
  description: string;
  cta: string;
  progressSaved?: boolean | null;
  hint?: string;
  position?: TestPositionProgress;
  onSkipCalibration?: () => void;
}) {
  const aim = useAim();
  if (aim.phase !== "idle" || aim.arenaSize !== "ready") return null;

  return (
    <div
      className="focus-gate absolute inset-0 z-[65] flex items-center justify-center bg-void/55"
      onClick={aim.requestLockAndStart}
    >
      <div
        className="panel-featured mx-4 max-h-[calc(100%_-_2rem)] w-full max-w-lg overflow-y-auto p-6 text-center sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-5 grid h-16 w-16 place-items-center border border-accent/50 text-accent">
          <Crosshair size={26} />
        </div>
        <h2 className="font-display text-3xl font-semibold uppercase tracking-[0.12em] text-fg">
          {title}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-dim">{description}</p>
        {position ? (
          <div className="mt-4">
            <RoundProgress position={position} />
          </div>
        ) : null}
        {hint ? <p className="mt-3 text-sm text-dim">{hint}</p> : null}
        <button className="btn-primary mt-6 w-full" onClick={aim.requestLockAndStart} autoFocus>
          {cta}
        </button>
        {onSkipCalibration ? (
          <button className="btn-ghost mt-2 w-full" onClick={onSkipCalibration}>
            跳过校准
          </button>
        ) : null}
        <p className="mt-3 text-xs text-dim">
          点击任意处开始 · 测试期间将锁定鼠标指针，按 <kbd>ESC</kbd> 可暂停
        </p>
        {progressSaved === false ? <ProgressSaveNotice /> : null}
      </div>
    </div>
  );
}
