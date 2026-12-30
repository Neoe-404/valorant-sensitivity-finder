"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { ABVerificationSection } from "@/components/results/ABVerificationSection";
import { DemoReport, ReportOverview } from "@/components/results/ReportOverview";
import { useSearchParams } from "next/navigation";
import { getHistoryRecord, getSessionForResults, loadTestProgress } from "@/lib/storage";
import { analyzeResult } from "@/lib/analysis-engine";
import { roundSensitivity } from "@/lib/mouse-math";
import { bestMeasuredCandidate, formatMeasuredScore } from "@/lib/result-record";
import { CandidateScoreSummary } from "@/components/results/CandidateScoreSummary";
import { SensitivityResult } from "@/components/results/SensitivityResult";
import { ScoreCard } from "@/components/results/ScoreCard";
import { ExportResultButton } from "@/components/results/ExportResultButton";
import type { SessionSnapshot } from "@/types";

export default function ResultsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="h-96 animate-pulse rounded-[6px] border border-line bg-surface" />
        </main>
      }
    >
      <ResultsContent />
    </Suspense>
  );
}

function ResultsContent() {
  const searchParams = useSearchParams();
  const demo = searchParams.get("demo") === "1" && !searchParams.has("id");
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "empty">("loading");
  const [unsaved, setUnsaved] = useState(false);
  const [hasProgress, setHasProgress] = useState(false);

  useEffect(() => {
    if (demo) return;
    const id = searchParams.get("id");
    const snap = getSessionForResults(id);
    const missingHistory = Boolean(snap && !getHistoryRecord(snap.id));
    setSnapshot(snap);
    setUnsaved(missingHistory);
    setHasProgress(missingHistory && loadTestProgress()?.id === snap?.id);
    setPhase(snap ? "ready" : "empty");
  }, [searchParams, demo]);

  if (demo) return <DemoReport />;

  if (phase === "loading") {
    return (
      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="h-96 animate-pulse rounded-[6px] border border-line bg-surface" />
      </main>
    );
  }

  if (phase === "empty" || !snapshot) {
    return (
      <main className="mx-auto flex min-h-[65vh] max-w-lg items-center px-6">
        <div className="surface-elevated w-full p-8 text-center">
          <h1 className="text-xl font-bold text-fg">
            {searchParams.get("id") ? "未找到这次测试结果" : "还没有测试结果"}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-dim">
            记录可能已删除或尚未保存。完成一次完整灵敏度测试后，这里会生成你的测绘报告。
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/test" className="btn-primary">
              开始测试
            </Link>
            <Link href="/history" className="btn-secondary">
              查看历史记录
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const { recommendation: rec, candidates, settings } = snapshot;
  const { best, analysis, calibration, profile } = analyzeResult(snapshot);
  const recommendationTested = candidates.some(
    (c) => c.finished && c.overallScore !== null && c.sensitivity === rec.sensitivity,
  );
  const baseline = roundSensitivity(settings.baseSensitivity);
  const measuredBaseline = bestMeasuredCandidate(
    candidates.filter((candidate) => candidate.sensitivity === baseline),
  );
  const basis = new Set(rec.basis);

  const scoreCell = (v: number | null) =>
    v === null ? <span className="text-muted">—</span> : formatMeasuredScore(v);

  const severityBorder = (s: string) =>
    s === "good" ? "border-l-good" : s === "warn" ? "border-l-warn" : "border-l-line-strong";

  return (
    <main className="tactical-page report-page pb-12">
      <header
        data-mark="REPORT // SENS"
        className="mb-7 flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <div className="eyebrow">实测结果</div>
          <h1>灵敏度报告</h1>
          <p className="mt-1.5 text-xs text-dim metric-num sm:text-sm">
            测试起点 {settings.baseSensitivity.toFixed(3)} 收敛至 {rec.sensitivity.toFixed(3)}
            <span className="mx-2 text-line-strong">|</span>
            经过 {snapshot.rounds} 轮搜索，共实测 {candidates.length} 个候选灵敏度
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/" className="btn-secondary">
            返回首页
          </Link>
          <ExportResultButton
            key={snapshot.id}
            snapshot={{ ...snapshot, analysis, calibration, profile }}
          />
          <Link
            href={{ pathname: "/setup", query: { fromResult: snapshot.id } }}
            className="btn-primary"
          >
            用推荐值复测
          </Link>
        </div>
      </header>

      {unsaved ? (
        <div
          role="alert"
          className="mb-6 rounded-[6px] border border-warn bg-warn-soft p-4 text-sm text-warn"
        >
          <p>
            本次结果未能保存到本地历史。
            {hasProgress
              ? "可以返回测试页查看已保存的进度。"
              : "请在刷新或关闭页面前导出 JSON 文件。"}
          </p>
          {hasProgress ? (
            <Link href="/test" className="btn-secondary mt-3 text-xs">
              查看已保存进度
            </Link>
          ) : null}
        </div>
      ) : null}

      <SensitivityResult
        key={snapshot.id}
        rec={rec}
        wasTested={recommendationTested}
        testedSensitivities={candidates.map((c) => c.sensitivity)}
        baseSensitivity={baseline}
      />

      <ReportOverview
        key={"overview-" + snapshot.id}
        rec={rec}
        candidates={candidates}
        profile={profile}
        advice={analysis.find((a) => a.severity === "warn")?.text ?? analysis[0]?.text}
        caption={
          (best ? "基于 " + best.sensitivity.toFixed(3) + " 的实测数据" : "六维评分") +
          (calibration ? "" : " · 本次跳过校准基线")
        }
      />

      <ABVerificationSection key={"ab-" + snapshot.id} snapshot={snapshot} />

      {/* 实测最高分对比 */}
      <section className="mt-8">
        <h2 className="mb-2 text-base font-bold text-fg sm:text-lg">
          {best ? `实测最高分对比（候选 ${best.sensitivity.toFixed(3)}）` : "实测成绩"}
        </h2>
        {best ? (
          <CandidateScoreSummary
            best={best}
            baseline={measuredBaseline}
            baseSensitivity={baseline}
          />
        ) : (
          <div className="surface-elevated p-6 text-center text-sm text-dim">
            暂无完整候选数据，可能本次测试未正常完成。
            <div className="mt-4">
              <Link href="/test" className="btn-secondary">
                再测一轮
              </Link>
            </div>
          </div>
        )}
      </section>

      <section className="mt-8">
        <div className="surface-elevated p-5 sm:p-6">
          <h2 className="mb-4 text-base font-bold text-fg">表现分析</h2>
          <div className="space-y-3">
            {analysis.map((a, i) => (
              <div
                key={i}
                className={`rounded-[2px] border border-line border-l-[3px] bg-surface px-4 py-3 ${severityBorder(a.severity)}`}
              >
                <div className="text-[13px] font-bold text-fg">{a.title}</div>
                <div className="mt-1 text-xs leading-relaxed text-dim">{a.text}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 校准基线 */}
      {calibration ? (
        <section className="mt-8">
          <h2 className="mb-3 text-base font-bold text-fg">速度校准基线（不计入正式得分）</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <ScoreCard
              label="校准移动速度"
              value={Math.round(calibration.avgMoveSpeed)}
              sub="px/s"
            />
            <ScoreCard
              label="校准点击延迟"
              value={Math.round(calibration.avgClickDelay)}
              sub="ms"
            />
            <ScoreCard
              label="校准命中率"
              value={`${Math.round(calibration.hitRate * 100)}%`}
              sub="点击基线"
            />
            <ScoreCard label="校准目标数" value={Math.round(calibration.clicks)} sub="个目标" />
          </div>
        </section>
      ) : null}

      {/* 候选成绩表 */}
      <section
        id="candidate-scores"
        className="mt-8 scroll-mt-20"
        aria-labelledby="candidate-scores-title"
      >
        <h2 id="candidate-scores-title" className="mb-3 text-base font-bold text-fg sm:text-lg">
          候选成绩明细
        </h2>
        <div
          className="surface-elevated overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-labelledby="candidate-scores-title"
        >
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-subtle text-xs font-medium text-dim">
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  轮次
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  灵敏度
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  倍率
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  甩枪
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  跟枪
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  微调
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  综合
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  备注
                </th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => {
                const isBest = c === best;
                return (
                  <tr
                    key={`${c.round}-${c.sensitivity}`}
                    className={`border-b border-line/70 font-mono text-[13px] metric-num last:border-b-0 ${
                      isBest ? "bg-good-soft/70" : ""
                    }`}
                  >
                    <td className="px-4 py-3 text-dim">{c.round}</td>
                    <th scope="row" className="px-4 py-3 font-semibold text-fg">
                      {c.sensitivity.toFixed(3)}
                    </th>
                    <td className="px-4 py-3 text-dim">×{c.multiplier.toFixed(2)}</td>
                    <td className="px-4 py-3 text-dim">{scoreCell(c.flickScore)}</td>
                    <td className="px-4 py-3 text-dim">{scoreCell(c.trackingScore)}</td>
                    <td className="px-4 py-3 text-dim">{scoreCell(c.microScore)}</td>
                    <td className="px-4 py-3 font-semibold text-good">
                      {scoreCell(c.overallScore)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5 whitespace-nowrap font-sans">
                        {isBest ? (
                          <span className="status-tag border-good/50 bg-good-soft text-good">
                            最高分
                          </span>
                        ) : null}
                        {c.sensitivity === baseline ? (
                          <span className="status-tag border-line bg-subtle text-dim">
                            测试起点
                          </span>
                        ) : null}
                        {c.finished && c.overallScore !== null && basis.has(c.sensitivity) ? (
                          <span className="status-tag border-accent/50 bg-accent-soft text-accent">
                            计入推荐
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 底部操作 */}
      <section className="mt-8 flex flex-wrap gap-3">
        <Link
          href={{ pathname: "/setup", query: { fromResult: snapshot.id } }}
          className="btn-primary"
        >
          用推荐值复测
        </Link>
        <Link href="/test" className="btn-secondary">
          按已保存设置再测
        </Link>
        <Link href="/history" className="btn-ghost">
          查看历史记录
        </Link>
      </section>
    </main>
  );
}
