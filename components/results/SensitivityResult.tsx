"use client";

import { useEffect, useRef, useState } from "react";
import type { SensitivityRecommendation } from "@/types";
import { Copy, Check } from "lucide-react";
import { cmPer360 } from "@/lib/mouse-math";

interface SensitivityResultProps {
  rec: SensitivityRecommendation;
  wasTested: boolean;
}

export function SensitivityResult({ rec, wasTested }: SensitivityResultProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copying" | "copied" | "manual">("idle");
  const valueRef = useRef<HTMLSpanElement>(null);
  const value = rec.sensitivity.toFixed(3);
  const copied = copyStatus === "copied";

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopyStatus("idle"), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const labelColor =
    rec.confidenceLabel === "High"
      ? "text-good border-good/40 bg-good/10"
      : rec.confidenceLabel === "Low"
        ? "text-warn border-warn/40 bg-warn/10"
        : "text-accent border-accent/40 bg-accent/10";

  const copy = async () => {
    const valueNode = valueRef.current;
    if (!valueNode || copyStatus === "copying") return;
    setCopyStatus("copying");

    let success = false;
    try {
      await navigator.clipboard.writeText(value);
      success = true;
    } catch {
      // Clipboard API unavailable (e.g. insecure context): select the value
      // so the user can copy it manually instead of using the deprecated
      // document.execCommand("copy") fallback.
      if (!valueNode.isConnected) return;
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(valueNode);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
    if (valueNode.isConnected) setCopyStatus(success ? "copied" : "manual");
  };

  const rangeLo = rec.rangeMin - 0.05;
  const rangeHi = rec.rangeMax + 0.05;
  const rangeLeft = ((rec.rangeMin - rangeLo) / (rangeHi - rangeLo)) * 100;
  const rangeWidth = ((rec.rangeMax - rec.rangeMin) / (rangeHi - rangeLo)) * 100;
  const markerLeft = ((rec.sensitivity - rangeLo) / (rangeHi - rangeLo)) * 100;

  return (
    <div className="panel-featured clip-slant p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0">
          <div className="eyebrow">推荐灵敏度 · Recommended</div>
          <div className="mt-2 flex items-center gap-3">
            <span
              ref={valueRef}
              className="select-text font-display text-6xl font-bold tracking-wide text-fg sm:text-7xl"
            >
              {value}
            </span>
            <button
              type="button"
              onClick={copy}
              aria-label="复制灵敏度"
              title="复制灵敏度"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-line text-dim transition hover:border-accent hover:text-accent"
            >
              {copied ? <Check size={18} className="text-good" /> : <Copy size={18} />}
            </button>
          </div>
          <p
            role="status"
            className={copyStatus === "manual" ? "mt-2 text-xs text-warn" : "sr-only"}
          >
            {copied
              ? "已复制灵敏度。"
              : copyStatus === "manual"
                ? "自动复制失败，请手动复制上方数值。"
                : ""}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-dim">
            <span className="rounded border border-line bg-panel-2 px-2 py-1 font-mono">
              DPI {rec.dpi}
            </span>
            <span className="rounded border border-line bg-panel-2 px-2 py-1 font-mono">
              eDPI {rec.eDpi}
            </span>
            <span className="rounded border border-line bg-panel-2 px-2 py-1 font-mono">
              ≈ {cmPer360(rec.dpi, rec.sensitivity).toFixed(1)} cm/360°
            </span>
          </div>
        </div>

        <div className="flex w-full max-w-xs flex-col items-start gap-3 sm:items-end">
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${labelColor}`}>
            置信指标 · {rec.confidenceLabel} ({rec.confidence}%)
          </span>
          <div className="w-full">
            <div className="h-1.5 overflow-hidden rounded-full bg-panel-2">
              <div
                className={`h-full rounded-full ${rec.confidenceLabel === "High" ? "bg-good" : rec.confidenceLabel === "Low" ? "bg-warn" : "bg-accent"}`}
                style={{ width: `${rec.confidence}%` }}
              />
            </div>
          </div>
          <div className="w-full sm:text-right">
            <div className="eyebrow">推荐区间</div>
            <div className="mt-1 font-mono text-lg text-fg">
              {rec.rangeMin === rec.rangeMax
                ? rec.rangeMin.toFixed(3)
                : `${rec.rangeMin.toFixed(3)} ~ ${rec.rangeMax.toFixed(3)}`}
            </div>
            <div
              className="relative mt-2 h-2 rounded-full bg-panel-2"
              role="img"
              aria-label={`推荐区间 ${rec.rangeMin.toFixed(3)} 到 ${rec.rangeMax.toFixed(3)}`}
            >
              <div
                className="absolute inset-y-0 rounded-full bg-accent"
                style={{ left: `${rangeLeft}%`, width: `${Math.max(rangeWidth, 2)}%` }}
              />
              <div
                className="absolute -top-1 h-4 w-0.5 bg-fg"
                style={{ left: `${markerLeft}%` }}
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-2 border-t border-line pt-4 text-xs text-dim">
        <p>
          根据 {rec.basisCount} 个实测候选的综合分计算。
          {wasTested ? "推荐值有对应实测成绩。" : "推荐值尚未单独实测，可在游戏内试用。"}{" "}
          <a href="#candidate-scores" className="text-accent underline underline-offset-4">
            查看候选成绩
          </a>
        </p>
        {rec.hasSeparatedHighScores ? <p className="text-warn">{rec.reason}</p> : null}
        <p>置信指标为经验估计，供试用时参考。</p>
      </div>
    </div>
  );
}
