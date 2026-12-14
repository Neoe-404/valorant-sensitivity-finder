import type { ReactNode } from "react";
import { AimArena, useAim } from "@/components/aim/AimArena";
import { MIN_ARENA_HEIGHT, MIN_ARENA_WIDTH } from "@/lib/arena-geometry";
import { X } from "lucide-react";

/* ---------- Arena 外壳（全屏） ---------- */
export function ArenaScreen({
  multiplier,
  multiplierY,
  referenceWidth,
  referenceHeight,
  crosshairColor,
  beforeStart,
  onQuit,
  children,
}: {
  multiplier: number;
  multiplierY?: number;
  referenceWidth: number;
  referenceHeight?: number;
  crosshairColor: string;
  beforeStart: () => boolean;
  onQuit: () => void;
  children: ReactNode;
}) {
  return (
    <AimArena
      multiplier={multiplier}
      multiplierY={multiplierY}
      referenceWidth={referenceWidth}
      referenceHeight={referenceHeight}
      crosshairColor={crosshairColor}
      beforeStart={beforeStart}
    >
      {children}
      <ArenaSizeNotice />
      <ExitTestButton onQuit={onQuit} />
      <ArenaStatusBar />
    </AimArena>
  );
}

function ArenaSizeNotice() {
  const { arenaSize } = useAim();
  if (arenaSize !== "too-small") return null;
  return (
    <div className="absolute inset-0 z-[70] overflow-y-auto bg-void px-4 pb-4 pt-16 sm:px-8">
      <div className="mx-auto max-w-md" role="status">
        <h2 className="text-lg font-bold text-warn">测试区域太小</h2>
        <p className="mt-2 text-sm text-dim">
          浏览器窗口至少需要 {MIN_ARENA_WIDTH} × {MIN_ARENA_HEIGHT} 像素。请放大窗口或调小网页缩放。
        </p>
      </div>
    </div>
  );
}

function ExitTestButton({ onQuit }: { onQuit: () => void }) {
  const aim = useAim();
  if (aim.phase === "running") return null;
  return (
    <button
      onClick={onQuit}
      className="absolute right-4 top-4 z-[75] grid h-9 w-9 place-items-center rounded-[2px] border border-line bg-black/60 text-dim transition hover:text-accent hover:border-accent/50"
      aria-label="退出测试"
      title="退出测试"
    >
      <X size={16} />
    </button>
  );
}

/**
 * Vim-style status badge inside the arena: READY/RUN/PAUSE hard colour
 * cuts. While running it fades with the rest of the chrome (Monkeytype:
 * only arena + HUD + progress stay), back on pause/end.
 */
function ArenaStatusBar() {
  const { phase } = useAim();
  const badge =
    phase === "running"
      ? { label: "RUN", cls: "bg-accent text-white", path: "~/sens/test" }
      : phase === "paused"
        ? { label: "PAUSE", cls: "bg-pause", path: "~/sens/test/pause" }
        : { label: "READY", cls: "bg-good", path: "~/sens/test/ready" };
  return (
    <div
      aria-hidden="true"
      className={`chrome-fade pointer-events-none absolute inset-x-0 bottom-0 z-[60] flex h-[36px] items-center gap-3 border-t border-line bg-panel/90 px-4 font-mono text-[11px] text-dim ${
        phase === "running" ? "chrome-hidden" : ""
      }`}
    >
      <span className={`status-badge ${badge.cls}`}>{badge.label}</span>
      <span>{badge.path}</span>
      <span className="ml-auto hidden uppercase tracking-[0.18em] sm:inline">esc = pause</span>
    </div>
  );
}
