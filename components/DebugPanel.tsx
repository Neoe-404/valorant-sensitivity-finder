"use client";

import { useEffect, useState } from "react";
import { useAim, type DebugInfo } from "@/components/aim/AimArena";

/**
 * 开发调试面板：?debug=true 开启。
 * 显示原始/虚拟鼠标增量、虚拟坐标、倍率、FPS 等。
 */
export function DebugPanel() {
  const { registerOverlay, readDebug, phase } = useAim();
  const [enabled, setEnabled] = useState(false);
  // 初始值不在渲染期读 readDebug（它会读 ref，触发 react-hooks/refs）；
  // 面板只在 enabled 后展示，首个值由下面的 effect 写入。
  const [d, setD] = useState<DebugInfo | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setEnabled(new URLSearchParams(window.location.search).get("debug") === "true");
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // 暂停时只读一次最新值（面板的 Phase 行保持准确），不继续轮询。
    setD(readDebug());
    if (phase !== "running") return;
    const id = window.setInterval(() => setD(readDebug()), 200);
    return () => window.clearInterval(id);
  }, [enabled, phase, readDebug]);

  if (!enabled || !d) return null;

  const rows: [string, string][] = [
    ["movementX", String(d.rawDx)],
    ["movementY", String(d.rawDy)],
    ["virtualX", d.virtualX.toFixed(1)],
    ["virtualY", d.virtualY.toFixed(1)],
    ["Scale", `${d.multiplier.toFixed(4)} px/cnt`],
    ["Scale Y", `${d.multiplierY.toFixed(4)} px/cnt`],
    ["FPS", String(d.fps)],
    ["Phase", d.phase],
    ["Canvas", `${Math.round(d.w)}×${Math.round(d.h)}`],
  ];

  return (
    <div
      ref={registerOverlay}
      className="pointer-events-none fixed bottom-4 right-4 z-[70] w-52 rounded-[2px] border border-line bg-black/80 p-3 font-mono text-xs text-green-400 shadow-2xl"
    >
      <div className="mb-2 border-b border-line pb-1 text-xs uppercase tracking-widest text-dim">
        Debug
      </div>
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-2 py-0.5">
          <span className="text-dim">{k}</span>
          <span className="text-right text-green-300">{v}</span>
        </div>
      ))}
    </div>
  );
}
