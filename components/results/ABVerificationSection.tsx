"use client";

import Link from "next/link";
import { CheckCircle2, AlertTriangle, HelpCircle, FlaskConical, RotateCcw } from "lucide-react";
import { AB_PROVISIONAL_MIN_ADVANTAGE, AB_VERDICT_LABELS, abArmMeans } from "@/lib/ab-verification";
import { formatMeasuredScore } from "@/lib/result-record";
import type { ABVerification, SessionSnapshot } from "@/types";

const ITEM_ROWS = [
  { key: "flick", label: "甩枪" },
  { key: "tracking", label: "跟枪" },
  { key: "micro", label: "微调" },
  { key: "overall", label: "综合" },
] as const;

function formatDiff(diff: number): string {
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  return `${sign}${Math.abs(diff).toFixed(1)}`;
}

function verdictIcon(verdict: ABVerification["verdict"]) {
  if (verdict === "try") return <CheckCircle2 size={22} className="shrink-0 text-good" />;
  if (verdict === "uncertain") return <HelpCircle size={22} className="shrink-0 text-warn" />;
  return <AlertTriangle size={22} className="shrink-0 text-accent" />;
}

/**
 * 盲测 A/B 复测：结果页的结论区。
 * 未测时是开始卡片；测完后展示结论、逐项分差与收益/代价，并揭示
 * 测试中保密的对应关系（方案 A = 原值，方案 B = 推荐值）。
 */
export function ABVerificationSection({ snapshot }: { snapshot: SessionSnapshot }) {
  const ab = snapshot.abVerification;
  const sameAsBase = snapshot.recommendation.sensitivity === snapshot.settings.baseSensitivity;

  if (!ab) {
    return (
      <section className="panel-featured mt-10 p-6 sm:p-8" aria-labelledby="ab-verification-title">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 -skew-x-6 place-items-center bg-accent/15 text-accent">
            <span className="skew-x-6">
              <FlaskConical size={20} />
            </span>
          </span>
          <div>
            <h2
              id="ab-verification-title"
              className="font-display text-2xl font-semibold uppercase tracking-wide"
            >
              盲测复测 · 验证推荐值是否值得换
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-dim">
              原值与推荐值各测两轮，每轮都是甩枪、跟枪、微调三项（同难度、同场景）， 顺序 ABBA
              交错，抵消热身与疲劳偏差。测试中只显示“方案 A / 方案 B”，
              不会告诉你哪个是原值——凭手感打完，结果页再给结论。
            </p>
            {sameAsBase ? (
              <p className="mt-3 text-sm text-warn">推荐值与原值相同，无需盲测复测。</p>
            ) : (
              <Link href={`/ab-test?id=${snapshot.id}`} className="btn-primary mt-4 inline-flex">
                开始盲测复测（12 项）
              </Link>
            )}
            <p className="mt-3 text-xs text-dim">
              结论只认两轮一致的综合优势；差距小就建议保留原值，能有理有据地说“不用换”，
              才是这个复测的价值。
            </p>
          </div>
        </div>
      </section>
    );
  }

  const means = abArmMeans(ab.rounds);
  const verdictColor =
    ab.verdict === "try" ? "text-good" : ab.verdict === "uncertain" ? "text-warn" : "text-accent";

  return (
    <section className="panel-featured mt-10 p-6 sm:p-8" aria-labelledby="ab-verdict-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          {verdictIcon(ab.verdict)}
          <div>
            <p className="eyebrow">盲测复测 · Blind A/B</p>
            <h2
              id="ab-verdict-title"
              className={`mt-1 font-display text-3xl font-semibold uppercase tracking-wide ${verdictColor}`}
            >
              {AB_VERDICT_LABELS[ab.verdict]}
            </h2>
          </div>
        </div>
        <Link href={`/ab-test?id=${snapshot.id}`} className="btn-ghost inline-flex">
          <RotateCcw size={16} /> 再测一次盲测
        </Link>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-fg">{ab.summary}</p>
      <p className="mt-2 text-xs text-dim">
        方案 A = 原灵敏度 {ab.originalSensitivity.toFixed(3)}，方案 B = 推荐值{" "}
        {ab.recommendedSensitivity.toFixed(3)}（测试时未透露）。 两轮综合分差：
        {ab.rounds.map((r) => `第 ${r.round} 轮 ${formatDiff(r.overallDiff)}`).join("，")}
        ；平均 {formatDiff(ab.meanOverallDiff)} 分。
      </p>

      {/* 逐项分差 */}
      <div className="panel mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-panel text-xs uppercase tracking-wider text-dim">
              <th scope="col" className="px-4 py-3 whitespace-nowrap">
                项目
              </th>
              <th scope="col" className="px-4 py-3 whitespace-nowrap">
                原值（方案 A）
              </th>
              <th scope="col" className="px-4 py-3 whitespace-nowrap">
                候选值（方案 B）
              </th>
              <th scope="col" className="px-4 py-3 whitespace-nowrap">
                差异（B − A）
              </th>
            </tr>
          </thead>
          <tbody>
            {ITEM_ROWS.map(({ key, label }) => {
              const diff = ab.itemDiffs[key];
              const diffColor = diff >= 1 ? "text-good" : diff <= -1 ? "text-warn" : "text-dim";
              return (
                <tr key={key} className="border-b border-line/50 font-mono text-xs">
                  <th scope="row" className="px-4 py-2.5 font-sans font-medium text-fg">
                    {label}
                  </th>
                  <td className="px-4 py-2.5">{formatMeasuredScore(means.a[key])}</td>
                  <td className="px-4 py-2.5">{formatMeasuredScore(means.b[key])}</td>
                  <td className={`px-4 py-2.5 font-bold ${diffColor}`}>{formatDiff(diff)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-dim">
        结论阈值是试测前的暂定值：两轮平均综合优势 ≥ {AB_PROVISIONAL_MIN_ADVANTAGE}{" "}
        分且方向一致才建议尝试。
        同一个人换一天再测的正常波动范围仍在收集中，阈值可能随试测数据调整；
        换一天结论不一致时，请以“暂不确定，建议复测”为准。
      </p>
    </section>
  );
}
