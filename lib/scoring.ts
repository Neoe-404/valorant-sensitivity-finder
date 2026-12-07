/**
 * 评分引擎：把原始鼠标测试数据转换为 0~100 分。
 *
 * 设计原则：
 * 1. 所有输入都是真实记录（路径、时间、误差），不是随机数。
 * 2. 每个测试的原始指标都有清晰对应的分数段，注释说明阈值含义。
 * 3. 综合分 = Flick 33.53% + Tracking 33.53% + Micro 27.94% + Consistency 5% - Penalties。
 *    （Round 7：一致性权重由 15% 降至 5%，释放的 10% 按原三项权重
 *    30/30/25 成比例分配：Flick/Tracking 各 +3.53%，Micro +2.94%。）
 *    一致性是三项测试分数的标准差换算：专精型玩家（甩枪强、跟枪弱）
 *    在此项天然吃亏，15% 权重会把真正合适的灵敏度排低；5% 只保留
 *    轻微的“均衡”倾向，不再主导排名。
 *    未来想法（B8-b，未做）：把一致性改为“每项相对自身历史基线的
 *    偏差”而非跨项标准差。但 computeOverallScore 只收到三项当次分数，
 *    没有逐项历史数据；要接历史需改动存储/引擎签名，属大重构，
 *    故本轮只做权重调整（B8-a）。
 *
 * 惩罚归属（单次扣罚，见 B4）：
 * - 分项（Flick / Micro）只做归一化：不扣过冲、欠冲、未命中、修正。
 *   过冲/欠冲/未命中/修正只在综合层由 computePenalties() 扣一次。
 *   此前同一失误最多被扣三遍（Flick 内、Micro 内、综合层各一次）。
 * - Flick 的命中率只计一次：速度/反应/效率/一致性是“命中样本的条件分
 *   × 命中率”（未命中在这些分项中贡献为 0），因此不再另加 accuracy
 *   28% 一项。
 *   （Round 18：旧的 hits-only 规则——条件分不乘命中率、另加 accuracy
 *   28%——已随 v1–v5 进度的迁移而删除；旧进度按 v10 语义续测，见
 *   lib/validation.ts 的迁移注释。）
 * - Micro 没有 miss 概念，修正只在综合层按 (Flick+Micro)/2 的均值扣一次。
 *
 * 阈值基线（针对 Flick 目标半径 ~36px、Tracking 半径 ~26px、Micro 半径 ~8px 调校）：
 * - 平均到达时间 380ms 视为优秀，每慢 6ms 扣 1 分；
 * - 平均反应 160ms 视为优秀，每慢 4ms 扣 1 分；
 * - Tracking 平均误差为 1.6×目标半径时得 0 分；
 * - Micro 平均 hold 误差为目标半径的 0.9 倍时得 0 分。
 */

import {
  mean,
  median,
  clamp,
  cv,
  consistencyAcross,
} from "./statistics";
import { trackingMetrics } from "./tracking-metrics";
import type {
  FlickResult,
  FlickTargetRecord,
  MicroResult,
  MicroTargetRecord,
  TrackingResult,
  TrackingSample,
} from "@/types";

/** Flick 到达时间一致性：CV 达到该值时一致性分为 0 */
const FLICK_CONSISTENCY_CV_ZERO = 0.6;
/** Micro hold 误差一致性：CV 达到该值时稳定性分为 0 */
const MICRO_STABILITY_CV_ZERO = 0.6;

/* ================= Flick ================= */

export interface FlickScoringInput {
  records: FlickTargetRecord[];
  targetRadius: number;
  durationMs: number;
}

export function computeFlickScore(input: FlickScoringInput): FlickResult {
  const { records, durationMs } = input;
  const total = records.length;
  const hits = records.filter((r) => r.hit);
  const misses = total - hits.length;
  const accuracy = total === 0 ? 0 : hits.length / total;

  const ttts = hits.map((r) => r.timeToTarget);
  const reactions = hits.map((r) => r.reactionTime);
  const effs = hits.map((r) => Math.min(1, r.idealDistance / Math.max(1, r.totalMouseDistance)));
  const corrections = records.map((r) => r.correctionCount);
  const overshootRate = hits.length === 0 ? 0 : hits.filter((r) => r.overshoot).length / hits.length;
  const undershootRate =
    hits.length === 0 ? 0 : hits.filter((r) => r.undershoot).length / hits.length;

  const avgTTT = mean(ttts);
  const avgReaction = mean(reactions);
  const avgEff = mean(effs);
  const timeCv = cv(ttts);
  const avgCorr = mean(corrections);

  // 命中样本才能提供速度、反应和路径数据。未命中的尝试在这些分项中贡献为零。
  // 命中率只计一次：条件分乘命中率（hitWeight），不再另加 accuracy 一项。
  const hitWeight = accuracy;
  const hasConsistencySample = hits.length >= 2;

  // --- 分项分 ---
  const accuracyScore = accuracy * 100;
  // 到达速度：380ms 满分，每 6ms 扣 1 分
  const speedScore = hits.length ? clamp(100 - (avgTTT - 380) / 6, 0, 100) * hitWeight : 0;
  // 反应：160ms 满分，每 4ms 扣 1 分
  const reactionScore = hits.length ? clamp(100 - (avgReaction - 160) / 4, 0, 100) * hitWeight : 0;
  // 路径效率：直线 = 100，弯弯绕绕 = 低
  const efficiencyScore = avgEff * 100 * hitWeight;
  // 一致性：到达时间 CV 0 → 100 分，CV 0.6 → 0 分
  const consistency = hasConsistencySample
    ? clamp(100 * (1 - timeCv / FLICK_CONSISTENCY_CV_ZERO), 0, 100) * hitWeight
    : 0;

  // --- 汇总（不扣罚，见文件头“惩罚归属”）---
  // 命中率只计一次——条件分已乘命中率（hitWeight），因此不再另加
  // accuracy 一项；其余四项权重归一化到 1（除以 0.72）。
  const raw =
    (speedScore * 0.22 +
      reactionScore * 0.12 +
      efficiencyScore * 0.18 +
      consistency * 0.2) / 0.72;
  const score = clamp(raw, 0, 100);

  return {
    kind: "flick",
    attempts: total,
    hits: hits.length,
    misses,
    accuracy,
    avgReactionTime: avgReaction,
    avgTimeToTarget: avgTTT,
    medianTimeToTarget: median(ttts),
    avgEfficiency: avgEff,
    overshootRate,
    undershootRate,
    avgCorrections: avgCorr,
    consistency,
    score,
    breakdown: {
      accuracy: accuracyScore,
      speed: speedScore,
      reaction: reactionScore,
      efficiency: efficiencyScore,
      consistency,
    },
    records,
    timestamp: Date.now(),
    durationMs,
  };
}

/* ================= Tracking ================= */

export interface TrackingScoringInput {
  samples: TrackingSample[];
  targetRadius: number;
  seed: number;
  coveredTimeMs?: number;
}

export function computeTrackingScore(input: TrackingScoringInput): TrackingResult {
  const { samples, targetRadius } = input;
  const metrics = trackingMetrics(samples, targetRadius);
  if (!metrics) return emptyTracking(input);
  const { avgError, medianError, errorStd, velocityDiffRatio, jitter } = metrics;
  // 覆盖率：测试场景始终按指针事件采样传入 coveredTimeMs（v9 起）；
  // 未传入时回退到逐帧样本内的时间加权覆盖率（仅直接调用本函数时）。
  const coveredTime = input.coveredTimeMs;
  const coverage = coveredTime !== undefined && Number.isFinite(coveredTime) && metrics.durationMs > 0
    ? clamp(coveredTime / metrics.durationMs, 0, 1)
    : metrics.coverage;

  // --- 分项 ---
  // 平均误差：0 → 100 分，1.6×radius → 0 分（线性）
  const errorScore = clamp(100 * (1 - avgError / (targetRadius * 1.6)), 0, 100);
  const medianErrorScore = clamp(100 * (1 - medianError / (targetRadius * 1.2)), 0, 100);
  const coverageScore = coverage * 100;
  // 稳定性：误差波动越小越好，标准差 1.2×radius → 0 分
  const stabilityScore = clamp(100 * (1 - errorStd / (targetRadius * 1.2)), 0, 100);
  // 速度匹配：比率 0 → 100 分，比率 1.1 → 0 分
  const velocityScore = clamp(100 * (1 - velocityDiffRatio / 1.1), 0, 100);
  // 噪声：抖动 1.1×radius px/s → 0 分
  const noiseScore = clamp(100 * (1 - jitter / (targetRadius * 1.1)), 0, 100);

  const score = clamp(
    errorScore * 0.25 +
      medianErrorScore * 0.15 +
      coverageScore * 0.2 +
      stabilityScore * 0.15 +
      velocityScore * 0.15 +
      noiseScore * 0.1,
    0,
    100
  );

  return {
    ...metrics,
    kind: "tracking",
    coverage,
    sampleCount: samples.length,
    score,
    breakdown: {
      error: errorScore,
      medianError: medianErrorScore,
      coverage: coverageScore,
      stability: stabilityScore,
      velocityMatching: velocityScore,
      noise: noiseScore,
    },
    timestamp: Date.now(),
    seed: input.seed,
  };
}

function emptyTracking(input: TrackingScoringInput): TrackingResult {
  return {
    kind: "tracking",
    durationMs: 0,
    sampleCount: input.samples.length,
    avgError: 0,
    medianError: 0,
    p95Error: 0,
    errorStd: 0,
    coverage: 0,
    velocityDiffRatio: 0,
    jitter: 0,
    score: 0,
    breakdown: {
      error: 0,
      medianError: 0,
      coverage: 0,
      stability: 0,
      velocityMatching: 0,
      noise: 0,
    },
    timestamp: Date.now(),
    seed: input.seed,
  };
}

/* ================= Micro ================= */

export interface MicroScoringInput {
  records: MicroTargetRecord[];
  targetRadius: number;
  durationMs: number;
}

export function computeMicroScore(input: MicroScoringInput): MicroResult {
  const { records, targetRadius, durationMs } = input;
  const total = records.length;
  // Micro 没有 miss 概念：每个生成的目标最终都会被 hold 命中，accuracy 恒为 1。
  // 因此它只作为记录保留（breakdown.accuracy），不参与加权——恒定项会稀释区分度。
  const accuracy = total === 0 ? 0 : 1;

  const holdErrors = records.map((r) => r.avgHoldError);
  const completions = records.map((r) => r.completionTime);
  const corrections = records.map((r) => r.corrections);
  const avgHoldError = mean(holdErrors);
  const avgCompletion = mean(completions);
  const avgCorr = mean(corrections);
  const stability = total ? clamp(100 * (1 - cv(holdErrors) / MICRO_STABILITY_CV_ZERO), 0, 100) : 0;

  const accuracyScore = accuracy * 100;
  // 精度：hold 平均误差为半径的 0.9 倍 → 0 分
  const precisionScore = total ? clamp(100 * (1 - avgHoldError / (targetRadius * 0.9)), 0, 100) : 0;
  // 速度：900ms 满分，每慢 8ms 扣 1 分
  const speedScore = total ? clamp(100 - (avgCompletion - 900) / 8, 0, 100) : 0;

  // 精度 50% + 速度 20% + 稳定性 30%。修正不在此扣（见文件头
  // “惩罚归属”）：修正只在综合层按 (Flick+Micro)/2 的均值扣一次。
  const score = clamp(
    precisionScore * 0.5 + speedScore * 0.2 + stability * 0.3,
    0,
    100
  );

  return {
    kind: "micro",
    attempts: total,
    hits: records.length,
    misses: 0,
    accuracy,
    avgHoldError,
    avgCompletionTime: avgCompletion,
    avgCorrections: avgCorr,
    stability,
    score,
    breakdown: {
      accuracy: accuracyScore,
      precision: precisionScore,
      speed: speedScore,
      stability,
    },
    records,
    timestamp: Date.now(),
    durationMs,
  };
}

/* ================= 综合 ================= */

/**
 * Split-half 可靠性（B9 的最小确认复测）：
 * 把一次 Flick 的目标记录按顺序分成前半/后半，各算一次 Flick 分，
 * 返回两者差的绝对值。差值大说明同一次测试内的表现不稳定，推荐的
 * 置信度应下调——这是在不增加测试轮次的前提下复用已有数据的确认。
 * 任一半少于 2 条记录时返回 null（无法估计）。注意：这不是两次独立
 * 测量，不能替代盲测 A/B 复测（见下一版本）；它只衡量同一次测试的
 * 内在一致性。
 */
export function splitHalfFlickDifference(
  records: FlickTargetRecord[],
  targetRadius: number,
  durationMs: number
): number | null {
  const half = Math.floor(records.length / 2);
  if (half < 2 || records.length - half < 2) return null;
  const first = computeFlickScore({ records: records.slice(0, half), targetRadius, durationMs });
  const second = computeFlickScore({ records: records.slice(half), targetRadius, durationMs });
  return Math.abs(first.score - second.score);
}

export interface PenaltyInput {
  overshootRate: number;
  undershootRate: number;
  missRate: number;
  avgCorrections: number;
}

/**
 * 综合惩罚项（0~100 分中扣除）。这是唯一扣罚过冲/欠冲/未命中/修正
 * 的地方（见文件头“惩罚归属”）：分项分数里不再重复扣。
 * avgCorrections 为 (Flick + Micro)/2 的均值，修正只按该均值扣一次。
 */
export function computePenalties(p: PenaltyInput): number {
  const missPenalty = p.missRate * 12;
  const overshootPenalty = p.overshootRate * 8;
  const undershootPenalty = p.undershootRate * 6;
  const correctionPenalty = clamp(p.avgCorrections - 1.6, 0, 8) * 2.5;
  return clamp(missPenalty + overshootPenalty + undershootPenalty + correctionPenalty, 0, 100);
}

export interface OverallInput {
  flickScore: number;
  trackingScore: number;
  microScore: number;
  penalties: number;
}

/** 综合分权重（Round 7）：一致性 5%，释放的 10% 按 30/30/25 成比例分给三项测试 */
const OVERALL_WEIGHTS = {
  flick: 0.3353,
  tracking: 0.3353,
  micro: 0.2794,
  consistency: 0.05,
} as const;

/**
 * Overall Sensitivity Score：
 * Flick 33.53% + Tracking 33.53% + Micro 27.94% + Consistency 5% - Penalties。
 * 一致性只占 5%：它是三项分数的离散程度，专精型玩家（某项强、某项弱）
 * 在此项天然偏低，不应因此被大幅扣分；三项实测成绩本身占 95%。
 */
export function computeOverallScore(input: OverallInput): number {
  if (input.flickScore === 0 && input.trackingScore === 0 && input.microScore === 0) return 0;
  const consistency = consistencyAcross(input.flickScore, input.trackingScore, input.microScore);
  const raw =
    input.flickScore * OVERALL_WEIGHTS.flick +
    input.trackingScore * OVERALL_WEIGHTS.tracking +
    input.microScore * OVERALL_WEIGHTS.micro +
    consistency * OVERALL_WEIGHTS.consistency;
  return clamp(raw - input.penalties, 0, 100);
}

/** 返回一致性分（供外部展示/聚合） */
export function consistencyFor(flickScore: number, trackingScore: number, microScore: number): number {
  return consistencyAcross(flickScore, trackingScore, microScore);
}
