"use client";

import { useState } from "react";
import Link from "next/link";
import { cmPer360, eDpi, roundSensitivity } from "@/lib/mouse-math";

const DPI_PRESETS = [400, 800, 1600, 3200] as const;
const FIRST_ROUND_MULTIPLIERS = [0.8, 0.9, 1.0, 1.1, 1.2] as const;
const MAX_RULER_CM = 70;

function feelBracket(cm: number): { label: string; tone: "good" | "accent" | "warn" } {
  if (cm >= 52) return { label: "低敏区间 · 手臂大范围拉枪", tone: "accent" };
  if (cm >= 30) return { label: "均衡区间 · 手臂大拉 + 手腕微调", tone: "good" };
  return { label: "高敏区间 · 手腕快速转向", tone: "warn" };
}

export function SensitivityRulerDemo() {
  const [dpi, setDpi] = useState<number>(800);
  const [sens, setSens] = useState<number>(0.35);

  const currentEDpi = Math.round(eDpi(dpi, sens));
  const currentCm = cmPer360(dpi, sens);
  const clampedPercent = Math.min(100, Math.max(2, (currentCm / MAX_RULER_CM) * 100));
  const bracket = feelBracket(currentCm);

  const badgeToneClass =
    bracket.tone === "good"
      ? "border-good/50 bg-good-soft text-good"
      : bracket.tone === "warn"
        ? "border-warn/50 bg-warn-soft text-warn"
        : "border-accent/50 bg-accent-soft text-accent";

  return (
    <section aria-label="360度鼠标垫行程标尺" className="surface-elevated overflow-hidden">
      <div className="h-[3px] w-full bg-accent" aria-hidden="true" />
      <div className="space-y-5 p-5 sm:p-7">
        {/* 顶栏：标题 + DPI 快捷切换 */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-fg">360° 鼠标垫行程标尺</h2>
            <p className="mt-0.5 text-xs text-dim">
              切换 DPI 或拖动灵敏度，预估物理转身距离与首轮候选区间
            </p>
          </div>
          <div
            role="group"
            aria-label="鼠标 DPI 快捷档位"
            className="inline-flex rounded-[4px] bg-subtle p-[3px]"
          >
            {DPI_PRESETS.map((preset) => {
              const active = dpi === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDpi(preset)}
                  className={`rounded-[2px] px-2.5 py-1 font-mono text-xs transition-colors metric-num ${
                    active
                      ? "border border-line bg-elevated font-semibold text-fg"
                      : "text-dim hover:text-fg"
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        {/* 三个核心遥测指标 */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-[4px] border border-line bg-surface px-3 py-2.5 sm:px-3.5 sm:py-3">
            <div className="text-[11px] text-dim">模拟基准灵敏度</div>
            <div className="mt-1 font-mono text-lg font-bold text-fg metric-num sm:text-[22px]">
              {sens.toFixed(3)}
            </div>
          </div>
          <div className="rounded-[4px] border border-line bg-surface px-3 py-2.5 sm:px-3.5 sm:py-3">
            <div className="text-[11px] text-dim">等效 eDPI</div>
            <div className="mt-1 font-mono text-lg font-bold text-accent metric-num sm:text-[22px]">
              {currentEDpi}
            </div>
          </div>
          <div className="rounded-[4px] border border-line bg-surface px-3 py-2.5 sm:px-3.5 sm:py-3">
            <div className="text-[11px] text-dim">360° 旋转行程</div>
            <div className="mt-1 font-mono text-lg font-bold text-good metric-num sm:text-[22px]">
              {currentCm.toFixed(1)}
              <span className="ml-1 text-xs font-medium">cm</span>
            </div>
          </div>
        </div>

        {/* 灵敏度微调滑块 + 物理刻度尺 */}
        <div className="space-y-3 rounded-[4px] border border-line bg-surface p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="home-sens-slider" className="text-xs font-medium text-fg">
              物理鼠标垫转身刻度（0 ~ {MAX_RULER_CM} cm）
            </label>
            <span className={`status-tag ${badgeToneClass}`}>{bracket.label}</span>
          </div>

          {/* 刻度轨道 */}
          <div className="pt-1">
            <div className="relative h-9 select-none" aria-hidden="true">
              {/* 轨道底槽 */}
              <div className="absolute inset-x-0 top-2 h-3.5 rounded-[2px] bg-subtle" />
              {/* 实际 360° 覆盖行程 */}
              <div
                className="absolute left-0 top-2 h-3.5 rounded-[2px] transition-[width] duration-150"
                style={{
                  width: `${clampedPercent}%`,
                  backgroundColor: "color-mix(in srgb, var(--accent-primary) 18%, transparent)",
                  borderTop: "3px solid var(--accent-primary)",
                }}
              />
              {/* 标尺刻线 */}
              <div className="absolute inset-x-0 top-[26px] flex justify-between border-t border-line">
                {Array.from({ length: 15 }, (_, idx) => (
                  <span
                    key={idx}
                    className={`block w-px ${
                      idx % 2 === 0 ? "h-2.5 bg-line-strong" : "h-1.5 bg-line"
                    }`}
                  />
                ))}
              </div>
              {/* 当前行程红针 */}
              <div
                className="absolute top-0 h-9 w-[2px] -translate-x-1/2 bg-accent transition-[left] duration-150"
                style={{ left: `${clampedPercent}%` }}
              >
                <span className="absolute left-1/2 top-[11px] h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-elevated bg-accent" />
              </div>
            </div>
            <div className="mt-1 flex justify-between font-mono text-[10px] text-muted metric-num">
              <span>0 cm</span>
              <span>10</span>
              <span>20</span>
              <span>30</span>
              <span>40</span>
              <span>50</span>
              <span>60</span>
              <span>70 cm</span>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <span className="shrink-0 font-mono text-[11px] text-muted metric-num">0.100</span>
            <input
              id="home-sens-slider"
              type="range"
              min={0.1}
              max={1.2}
              step={0.005}
              value={sens}
              onChange={(e) => setSens(Number(e.target.value))}
              aria-label="预估游戏内灵敏度"
              className="ruler-slider w-full"
            />
            <span className="shrink-0 font-mono text-[11px] text-muted metric-num">1.200</span>
          </div>
          {currentCm > MAX_RULER_CM ? (
            <p className="text-[11px] text-muted">
              当前行程 {currentCm.toFixed(1)} cm 超出 {MAX_RULER_CM} cm
              标尺上限，实测仍按完整数值换算。
            </p>
          ) : null}
        </div>

        {/* 首轮候选采样点 */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-dim">
              首轮候选虚拟灵敏度采样点（0.80× 至 1.20×）
            </span>
            <Link
              href={{ pathname: "/setup", query: { dpi: String(dpi), sens: sens.toFixed(3) } }}
              className="text-xs font-semibold text-accent underline-offset-4 hover:underline"
            >
              带此参数前往设置
            </Link>
          </div>
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {FIRST_ROUND_MULTIPLIERS.map((mult) => {
              const candidate = roundSensitivity(sens * mult);
              const isBase = mult === 1.0;
              return (
                <div
                  key={mult}
                  className={`rounded-[2px] border px-2 py-2 text-center ${
                    isBase ? "border-accent bg-accent-soft" : "border-line bg-surface"
                  }`}
                >
                  <div
                    className={`font-mono text-[10px] metric-num ${
                      isBase ? "text-accent" : "text-muted"
                    }`}
                  >
                    {mult.toFixed(2)}×
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-xs font-semibold metric-num sm:text-sm ${
                      isBase ? "text-accent" : "text-fg"
                    }`}
                  >
                    {candidate.toFixed(3)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
