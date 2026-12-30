"use client";

import { useEffect, useRef, useState } from "react";
import type { SensitivityRecommendation } from "@/types";
import { Copy, Check } from "lucide-react";
import { cmPer360 } from "@/lib/mouse-math";

interface SensitivityResultProps {
  rec: SensitivityRecommendation;
  wasTested: boolean;
  testedSensitivities?: number[];
  baseSensitivity?: number;
  demo?: boolean;
}

const CONFIDENCE_CN: Record<SensitivityRecommendation["confidenceLabel"], string> = {
  High: "高",
  "Medium-High": "中高",
  Medium: "中",
  Low: "低",
};

export function SensitivityResult({
  rec,
  wasTested,
  testedSensitivities = [],
  baseSensitivity,
  demo = false,
}: SensitivityResultProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copying" | "copied" | "manual">("idle");
  const valueRef = useRef<HTMLSpanElement>(null);
  const value = rec.sensitivity.toFixed(3);
  const copied = copyStatus === "copied";

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopyStatus("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const rollFrame = useRef(0);
  const [trial, setTrial] = useState(rec.sensitivity);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const node = valueRef.current;
    if (!node || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    function roll(now: number) {
      if (!node) return;
      const t = Math.min(1, Math.max(0, (now - start) / 350));
      node.textContent = (rec.sensitivity * (1 - (1 - t) ** 3)).toFixed(3);
      if (t < 1) rollFrame.current = requestAnimationFrame(roll);
    }
    roll(start);
    return () => cancelAnimationFrame(rollFrame.current);
  }, [rec.sensitivity]);

  const badgeTone =
    rec.confidenceLabel === "High"
      ? "border-good/50 bg-good-soft text-good"
      : rec.confidenceLabel === "Low"
        ? "border-warn/50 bg-warn-soft text-warn"
        : "border-accent/50 bg-accent-soft text-accent";

  const copy = async () => {
    const valueNode = valueRef.current;
    if (!valueNode || copyStatus === "copying") return;
    cancelAnimationFrame(rollFrame.current);
    valueNode.textContent = value;
    setCopyStatus("copying");

    let success = false;
    try {
      await navigator.clipboard.writeText(value);
      success = true;
    } catch {
      if (!valueNode.isConnected) return;
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(valueNode);
        selection.removeAllRanges();
        selection.addRange(range);
        try {
          success = document.execCommand("copy");
        } catch {
          success = false;
        }
        if (success) selection.removeAllRanges();
      }
    }
    if (valueNode.isConnected) setCopyStatus(success ? "copied" : "manual");
  };

  // 计算区间分布标尺范围
  const allPoints = [
    ...testedSensitivities,
    rec.rangeMin,
    rec.rangeMax,
    rec.sensitivity,
    ...(baseSensitivity !== undefined ? [baseSensitivity] : []),
  ].filter((n) => Number.isFinite(n) && n > 0);
  const minBound = allPoints.length ? Math.min(...allPoints) : rec.rangeMin;
  const maxBound = allPoints.length ? Math.max(...allPoints) : rec.rangeMax;
  const span = Math.max(0.01, maxBound - minBound);
  const pad = demo ? 0.01 : Math.max(0.005, span * 0.08);
  const scaleMin = Math.max(0, minBound - pad);
  const scaleMax = maxBound + pad;
  const scaleSpan = Math.max(0.01, scaleMax - scaleMin);
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - scaleMin) / scaleSpan) * 100));

  const rangeLeft = pct(rec.rangeMin);
  const rangeWidth = pct(rec.rangeMax) - rangeLeft;
  const recPin = pct(rec.sensitivity);
  const sigma = Math.max(2, rangeWidth / 2);
  const points = Array.from({ length: 101 }, (_, i) =>
    [i * 5, (63 - 57 * Math.exp(-0.5 * ((i - recPin) / sigma) ** 2)).toFixed(3)].join(","),
  ).join(" ");
  const readout = (v: number) => v.toFixed(3) + " · " + Math.round(v * rec.dpi) + " eDPI";
  const basePin = baseSensitivity !== undefined ? pct(baseSensitivity) : null;

  return (
    <section className="surface-elevated recommendation">
      <i className="anchors" />
      <div className="report-kpis">
        <div>
          <h2>推荐灵敏度</h2>
          <div className="mt-2 flex flex-wrap items-center gap-3.5">
            <span ref={valueRef} className="report-value select-text font-mono">
              {value}
            </span>
            <button
              type="button"
              onClick={copy}
              aria-label="复制灵敏度"
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              {copied ? (
                <>
                  <Check size={14} className="text-good" aria-hidden="true" />
                  <span className="text-good">已复制</span>
                </>
              ) : (
                <>
                  <Copy size={14} aria-hidden="true" />
                  <span>复制数值</span>
                </>
              )}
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
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-dim metric-num">
            <span className="rounded-[2px] border border-line bg-surface px-2.5 py-1 font-mono">
              DPI {rec.dpi}
            </span>
            <span className="rounded-[2px] border border-line bg-surface px-2.5 py-1 font-mono">
              eDPI {rec.eDpi}
            </span>
            <span className="rounded-[2px] border border-line bg-surface px-2.5 py-1">
              约 {cmPer360(rec.dpi, rec.sensitivity).toFixed(1)} cm/360°
            </span>
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>推荐区间</h2>
            <strong className="font-mono text-good">
              {rec.rangeMin.toFixed(3)} – {rec.rangeMax.toFixed(3)}
            </strong>
          </div>
          <div className="report-scale">
            <svg viewBox="0 0 500 78" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="density" x2="0" y2="1">
                  <stop stopColor="var(--semantic-good)" stopOpacity=".45" />
                  <stop offset="1" stopColor="var(--semantic-good)" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <polygon points={"0,78 " + points + " 500,78"} fill="url(#density)" />
              <polyline
                points={points}
                stroke="var(--semantic-good)"
                strokeWidth="1.6"
                fill="none"
              />
              {Array.from({ length: 101 }, (_, i) => (
                <path
                  key={i}
                  d={"M" + i * 5 + " 78v-" + (i % 10 === 0 ? 24 : i % 5 === 0 ? 15 : 7)}
                  stroke="var(--text-muted)"
                />
              ))}
              <rect
                x={rangeLeft * 5}
                y="55"
                width={rangeWidth * 5}
                height="23"
                fill="var(--semantic-good)"
                opacity=".22"
              />
              {[rangeLeft, rangeLeft + rangeWidth].map((x, i) => (
                <path
                  key={i}
                  d={"M" + x * 5 + " 22V78"}
                  stroke="var(--semantic-good)"
                  strokeWidth="2"
                />
              ))}
              {basePin !== null && (
                <path
                  d={"M" + basePin * 5 + " 15V78"}
                  stroke="var(--text-secondary)"
                  strokeDasharray="4 3"
                />
              )}
            </svg>
            <i className="report-needle" style={{ left: pct(trial) + "%" }} />
            {hover !== null && (
              <span style={{ left: Math.min(73, Math.max(27, pct(hover))) + "%" }}>
                {readout(hover)}
              </span>
            )}
            <input
              type="range"
              aria-label="试算灵敏度，不改变推荐结果"
              min={scaleMin.toFixed(3)}
              max={scaleMax.toFixed(3)}
              step="0.001"
              value={trial}
              onChange={(e) => setTrial(Number(e.target.value))}
              onPointerMove={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                setHover(
                  Number((scaleMin + (scaleSpan * (e.clientX - box.left)) / box.width).toFixed(3)),
                );
              }}
              onPointerLeave={() => setHover(null)}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-xs text-dim">
            <span>{scaleMin.toFixed(3)}</span>
            <button
              className="font-semibold text-fg"
              title="恢复推荐刻度"
              onClick={() => setTrial(rec.sensitivity)}
            >
              {trial !== rec.sensitivity ? "试算 " : ""}
              {readout(trial)}
            </button>
            <span>{scaleMax.toFixed(3)}</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-dim">
            <span className={"status-tag " + badgeTone}>
              置信度 {CONFIDENCE_CN[rec.confidenceLabel]} {rec.confidence}%
            </span>
            <span className="confidence-cells" aria-hidden="true">
              {Array.from({ length: 10 }, (_, i) => (
                <i key={i}>
                  <b
                    style={{
                      width: Math.min(100, Math.max(0, rec.confidence * 10 - 100 * i)) + "%",
                      animationDelay: 200 + i * 26 + "ms",
                    }}
                  />
                </i>
              ))}
            </span>
            经验估计，仅供试用参考
          </div>
        </div>
      </div>
      {!demo && (
        <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs text-dim">
          <p>
            根据 {rec.basisCount} 个实测候选的综合分计算。
            {wasTested ? "推荐值有对应实测成绩。" : "推荐值尚未单独实测，可在游戏内试用。"}{" "}
            <a
              href="#candidate-scores"
              className="font-medium text-accent underline underline-offset-4"
            >
              查看候选成绩
            </a>
          </p>
          {rec.hasSeparatedHighScores ? <p className="text-warn">{rec.reason}</p> : null}
        </div>
      )}
    </section>
  );
}
