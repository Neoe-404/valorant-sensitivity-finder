"use client";

import { useState } from "react";
import type { AimProfile } from "@/types";

const dimensions = [
  ["flick", "甩枪"],
  ["tracking", "跟枪"],
  ["micro", "微调"],
  ["stability", "稳定"],
  ["speed", "速度"],
  ["precision", "精准"],
] as const;

function point(i: number, r: number) {
  return [156 + Math.sin((i * Math.PI) / 3) * r, 141 - Math.cos((i * Math.PI) / 3) * r].map((v) =>
    Number(v.toFixed(3)),
  );
}

export function AimProfileChart({ profile, advice }: { profile: AimProfile; advice?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const scores = dimensions.map(([key]) => profile[key]);
  const peak = scores.indexOf(Math.max(...scores));
  const focus = scores.indexOf(Math.min(...scores));
  const polygon = (radii: number[]) => radii.map((v, i) => point(i, v).join(",")).join(" ");
  const label = (i: number) => dimensions[i][1] + " " + Math.round(scores[i]);

  return (
    <div className="profile-layout">
      <svg viewBox="0 0 312 282" role="group" aria-label="六维瞄准分数">
        <defs>
          <radialGradient id="profile-fill">
            <stop stopColor="var(--semantic-good)" stopOpacity=".08" />
            <stop offset="1" stopColor="var(--semantic-good)" stopOpacity=".34" />
          </radialGradient>
        </defs>
        {[20, 40, 60, 80, 100].map((r) => (
          <polygon
            key={r}
            points={polygon(Array(6).fill(r))}
            fill="none"
            stroke="var(--border-strong)"
          />
        ))}
        {[50, 100].map((r) => (
          <circle
            key={r}
            cx="156"
            cy="141"
            r={r}
            fill="none"
            stroke="var(--text-muted)"
            strokeDasharray="2 6"
          />
        ))}
        {scores.map((_, i) => (
          <path key={i} d={"M156 141L" + point(i, 100).join(" ")} stroke="var(--border-strong)" />
        ))}
        <polygon
          className="radar-shape"
          points={polygon(scores)}
          fill="url(#profile-fill)"
          stroke="var(--semantic-good)"
          strokeWidth="2"
        />
        {scores.map((v, i) => {
          const [x, y] = point(i, 127);
          const [cx, cy] = point(i, v);
          const color =
            i === peak
              ? "var(--semantic-good)"
              : i === focus
                ? "var(--semantic-warn)"
                : "var(--text-primary)";
          return (
            <g
              key={i}
              tabIndex={0}
              aria-label={label(i) + "%"}
              fill={color}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
            >
              <text x={x} y={y + 5} fontSize="15" textAnchor="middle">
                {label(i)}
              </text>
              <circle cx={cx} cy={cy} r="5" />
              <circle
                cx={cx}
                cy={cy}
                r="10"
                fill="transparent"
                stroke={i === peak || i === focus || active === i ? color : "none"}
              />
            </g>
          );
        })}
      </svg>
      <div>
        <strong className="text-good">
          {active !== null
            ? label(active) + " 分 · " + Math.round(scores[active]) + "%"
            : peak === focus
              ? "六项得分相同"
              : dimensions[peak][1] + "表现突出"}
        </strong>
        <p className="mt-2 text-[13px] leading-relaxed text-dim">{advice}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {[peak, focus].map((i, j) => (
            <div className="hud-cut profile-stat" key={j}>
              <small>{j ? "FOCUS · 待提升" : "PEAK · 最强项"}</small>
              {dimensions[i][1]} <b className="font-mono">{Math.round(scores[i])}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
