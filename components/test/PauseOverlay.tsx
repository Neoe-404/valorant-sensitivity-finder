import { useAim } from "@/components/aim/AimArena";
import { RoundProgress } from "@/components/test/RoundProgress";
import { ProgressSaveNotice } from "@/components/test/ProgressSaveNotice";
import type { TestPositionProgress } from "@/lib/test-run";
import { Pause, Play, RotateCcw } from "lucide-react";

const RETRY_PROMPTS = {
  "tracking-idle": {
    title: "请重试跟枪",
    text: "本段准星移动过少，成绩未记录。重试时请移动鼠标跟随目标。",
    action: "重试本段跟枪",
  },
  "calibration-idle": {
    title: "校准未采集到点击",
    text: "重试时请移动准星并点击目标。也可以跳过校准，直接开始正式测试。",
    action: "重试校准",
  },
};

/* ---------- 暂停覆盖层 ---------- */
export function PauseOverlay({
  onRestart,
  onQuit,
  progressSaved,
  position,
  onSkipCalibration,
}: {
  onRestart: () => void;
  onQuit: () => void;
  progressSaved?: boolean | null;
  position?: TestPositionProgress;
  onSkipCalibration?: () => void;
}) {
  const aim = useAim();
  if (aim.phase !== "paused" || aim.arenaSize !== "ready") return null;
  const { restartRequired } = aim;
  const retry = aim.pauseReason ? RETRY_PROMPTS[aim.pauseReason] : null;

  return (
    <div className="absolute inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-black/70 backdrop-blur-sm">
      <div
        aria-hidden="true"
        className="font-display text-5xl font-bold uppercase tracking-[0.3em] text-pause"
      >
        -- Pause --
      </div>
      <div className="panel-featured mx-4 max-h-[calc(100%_-_2rem)] w-full max-w-md overflow-y-auto p-6 text-center sm:p-8">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center border border-pause/50 text-pause">
          <Pause size={20} />
        </div>
        <h2 className="font-display text-3xl font-semibold uppercase tracking-wide">
          {restartRequired ? "测试区域已改变" : (retry?.title ?? "测试已暂停")}
        </h2>
        <p aria-live="polite" className="mt-2 text-sm text-dim">
          {restartRequired
            ? "请在新尺寸下重做当前项目。之前完成的项目会保留。"
            : (retry?.text ??
              (onSkipCalibration
                ? "暂停时间不计入校准。恢复时会换一个目标。"
                : "暂停时间不计分。恢复时重做当前目标，跟枪会从本段起点开始。"))}
        </p>
        {position ? (
          <div className="mt-4">
            <RoundProgress position={position} />
          </div>
        ) : null}
        {progressSaved === false ? <ProgressSaveNotice /> : null}
        <div className="mt-6 grid gap-2.5">
          {!restartRequired ? (
            <button className="btn-primary" onClick={aim.resume} autoFocus>
              <Play size={16} /> {retry?.action ?? "恢复测试"}
            </button>
          ) : null}
          {restartRequired || !retry ? (
            <button
              className={restartRequired ? "btn-primary" : "btn-ghost"}
              onClick={onRestart}
              autoFocus={restartRequired}
            >
              <RotateCcw size={16} /> 重做当前项目
            </button>
          ) : null}
          {onSkipCalibration ? (
            <button className="btn-ghost" onClick={onSkipCalibration}>
              跳过校准
            </button>
          ) : null}
          <button className="text-xs text-dim hover:text-accent" onClick={onQuit}>
            退出测试
          </button>
        </div>
      </div>
    </div>
  );
}
