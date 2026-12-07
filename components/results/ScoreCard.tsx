"use client";

import type { ReactNode } from "react";

export type ScoreCardTone = "accent" | "good" | "warn" | "default";

interface ScoreCardToneStyle {
  text: string;
  border: string;
  bar: string;
}

export const SCORE_CARD_TONES: Record<ScoreCardTone, ScoreCardToneStyle> = {
  accent: { text: "text-accent", border: "border-accent/40", bar: "bg-accent/60" },
  good: { text: "text-good", border: "border-good/40", bar: "bg-good/60" },
  warn: { text: "text-warn", border: "border-warn/40", bar: "bg-warn/60" },
  default: { text: "text-fg", border: "border-line", bar: "bg-accent/60" },
};

interface ScoreCardProps {
  label: string;
  value: number | string;
  sub?: ReactNode;
  tone?: ScoreCardTone;
  /** 0–100 score bar shown under the value (scores only). */
  bar?: number | null;
}

export function ScoreCard({ label, value, sub, tone = "default", bar }: ScoreCardProps) {
  const style = SCORE_CARD_TONES[tone];
  return (
    <div
      className={`panel relative overflow-hidden p-4 transition duration-150 hover:-translate-y-0.5 ${style.border}`}
    >
      <div className={`absolute inset-x-0 top-0 h-0.5 ${style.bar}`} />
      <div className="text-xs uppercase tracking-widest text-dim">{label}</div>
      <div className={`mt-2 font-mono text-3xl font-bold ${style.text}`}>{value}</div>
      {typeof bar === "number" ? (
        <div
          className="mt-3 h-1 overflow-hidden rounded-full bg-panel-2"
          role="img"
          aria-label={`${label} ${bar.toFixed(1)} 分（满分 100）`}
        >
          <div
            className={`h-full rounded-full ${style.bar}`}
            style={{ width: `${Math.max(0, Math.min(100, bar))}%` }}
          />
        </div>
      ) : null}
      {sub ? <div className="mt-2 text-xs text-dim">{sub}</div> : null}
    </div>
  );
}
