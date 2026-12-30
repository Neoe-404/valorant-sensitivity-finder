"use client";

import { useState } from "react";
import Link from "next/link";
import type { AimProfile, CandidateScore, SensitivityRecommendation } from "@/types";
import { formatMeasuredScore } from "@/lib/result-record";
import { eDpi } from "@/lib/mouse-math";
import { AimProfileChart } from "./AimProfileChart";
import { SensitivityResult } from "./SensitivityResult";

type Entry = Pick<CandidateScore, "sensitivity" | "finished" | "overallScore">;

interface OverviewProps {
  rec: SensitivityRecommendation;
  candidates: Entry[];
  profile: AimProfile;
  advice?: string;
  caption?: string;
}

export function ReportOverview({ rec, candidates, profile, advice, caption }: OverviewProps) {
  const rows = candidates.filter(
    (c): c is Entry & { overallScore: number } => c.finished && c.overallScore !== null,
  );
  const [selected, setSelected] = useState<Entry | null>(null);
  const best = rows.reduce<(typeof rows)[number] | undefined>(
    (winner, c) => (!winner || c.overallScore > winner.overallScore ? c : winner),
    undefined,
  );
  const active = selected ?? best;
  return (
    <div className="report-grid">
      <section className="surface-elevated">
        <h2>六维瞄准画像</h2>
        {caption && <p className="mt-1 text-xs text-dim">{caption}</p>}
        <AimProfileChart profile={profile} advice={advice} />
      </section>
      <section className="surface-elevated">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>候选灵敏度对比</h2>
          <small className="text-dim">综合得分 / 100</small>
        </div>
        <div className="candidate-bars">
          {rows.map((c, i) => {
            const inside = c.sensitivity >= rec.rangeMin && c.sensitivity <= rec.rangeMax;
            const select = () => setSelected(c);
            return (
              <button
                key={i}
                className={
                  "candidate-bar" + (inside ? " in-range" : "") + (c === best ? " winner" : "")
                }
                onMouseEnter={select}
                onFocus={select}
                onClick={select}
              >
                <span>{c.sensitivity.toFixed(3)}</span>
                <span>
                  {c === best && (
                    <b className="hud-cut" aria-label="实测最高分">
                      OPTIMAL
                    </b>
                  )}
                </span>
                <i>
                  <em
                    style={{
                      width: c.overallScore + "%",
                      animationDelay: 350 + Math.min(i, 6) * 45 + "ms",
                    }}
                  />
                </i>
                <strong>{formatMeasuredScore(c.overallScore)}</strong>
              </button>
            );
          })}
        </div>
        <p className="mt-auto border-t border-line pt-3 text-[13px] text-dim" aria-live="polite">
          {best && active && active.overallScore !== null
            ? active.sensitivity.toFixed(3) +
              " · " +
              Math.round(eDpi(rec.dpi, active.sensitivity)) +
              " eDPI · " +
              (active.overallScore === best.overallScore
                ? "本组最高分"
                : "距最高分 −" +
                  formatMeasuredScore(best.overallScore - active.overallScore) +
                  " 分")
            : "暂无完整候选成绩"}
        </p>
      </section>
    </div>
  );
}

// Isolated demo values never enter the session, export or history pipeline.
const demoRec: SensitivityRecommendation = {
  sensitivity: 0.32,
  rangeMin: 0.29,
  rangeMax: 0.35,
  dpi: 800,
  eDpi: 256,
  confidence: 86,
  confidenceLabel: "High",
  basisCount: 3,
  basis: [0.29, 0.32, 0.35],
  reason: "",
};
const demoRows = [69, 78, 85, 91, 87, 80, 71].map((overallScore, i) => ({
  sensitivity: (230 + i * 30) / 1000,
  overallScore,
  finished: true,
}));

export function DemoReport() {
  return (
    <main className="tactical-page report-page pb-10">
      <header
        className="flex flex-wrap items-center justify-between gap-4"
        data-mark="REPORT // SENS"
      >
        <div>
          <div className="eyebrow">示例数据</div>
          <h1>灵敏度报告</h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link className="btn-secondary" href="/">
            返回首页
          </Link>
          <Link
            className="btn-primary"
            href={{ pathname: "/setup", query: { dpi: demoRec.dpi, sens: demoRec.sensitivity } }}
          >
            使用示例值测试
          </Link>
        </div>
      </header>
      <SensitivityResult
        rec={demoRec}
        wasTested
        demo
        testedSensitivities={demoRows.map((c) => c.sensitivity)}
      />
      <ReportOverview
        rec={demoRec}
        candidates={demoRows}
        profile={{ flick: 88, tracking: 74, micro: 84, stability: 78, speed: 81, precision: 93 }}
        advice="建议用 0.320 练习连续跟随，重点观察目标变向时的落点。"
      />
    </main>
  );
}
