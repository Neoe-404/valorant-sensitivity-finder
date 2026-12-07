/**
 * 盲测 A/B 复测：结论判定（纯逻辑，不碰评分权重与搜索）。
 *
 * 流程：搜索结束后，原灵敏度（A）与推荐值（B）各测两轮，每轮都是
 * Flick + Tracking + Micro 三项（同难度、同场景方案），顺序 ABBA 交错。
 * 结论只看两轮综合分差（B − A）：
 * - 两轮一致且平均优势 ≥ 阈值 → 建议尝试；
 * - 差距小、或候选值更差 → 建议保留原值；
 * - 两轮结论方向相反且分差不小 → 暂不确定，建议复测。
 *
 * 阈值说明（试测前暂定值，见 AB_PROVISIONAL_MIN_ADVANTAGE）：
 * 搜索的置信度计算把“最佳与次佳分差 < 2 分”当作胜负未分，所以有意义的
 * 优势必须大于 2 分；另一方面，Split-half 把单项 Flick 前后半段分差
 * > 20 分判为不稳定，按 Flick 在综合分里的权重 33.53% 折算，单项内的
 * 波动 alone 就能让综合分摆动约 20 × 0.3353 ≈ 6.7 分。5 分落在两者
 * 之间：高于搜索层面的“未分胜负”线，但仍在单项波动的量级内——所以它
 * 只是试测前的占位值。等小规模试测攒够“同一人换一天再测”的正常波动
 * 数据后，再按实测波动重定这个数；调阈值只改这一个常量，不动判定逻辑。
 */

import type {
  ABArm,
  ABArmScores,
  ABItemDiffs,
  ABRoundResult,
  ABVerdict,
  ABVerification,
} from "@/types";

/**
 * 试测前暂定阈值（综合分，B − A 的两轮平均值）。
 * 判定“建议尝试”的最低平均优势；调阈值只改这里。
 */
export const AB_PROVISIONAL_MIN_ADVANTAGE = 5;

/** 交错顺序 ABBA：每侧各有一次先测、一次后测，抵消热身与疲劳偏差。 */
export const AB_ARM_ORDER: ABArm[] = ["A", "B", "B", "A"];

/** 盲测总轮数（每轮两臂各一组三项测试）。 */
export const AB_ROUNDS = 2;

/** 每轮内单臂的三项测试数；全程共 2 轮 × 2 臂 × 3 项 = 12 项。 */
export const AB_ITEMS_PER_ARM = 3;

export const AB_VERDICT_LABELS: Record<ABVerdict, string> = {
  try: "建议尝试",
  keep: "建议保留原值",
  uncertain: "暂不确定，建议复测",
};

const ITEM_NAMES: Record<keyof Omit<ABItemDiffs, "overall">, string> = {
  flick: "甩枪",
  tracking: "跟枪",
  micro: "微调",
};

/** 逐项分差达到该值（分）才在收益/代价文案里提及，避免把噪声写成结论。 */
const TRADEOFF_MENTION_MIN = 1;

export interface ABAnalysis {
  verdict: ABVerdict;
  /** 两轮综合分差（B − A）的平均值。 */
  meanOverallDiff: number;
  /** 两轮综合分差各自的值（按轮次序）。 */
  roundDiffs: number[];
  /** 两轮方向是否一致（同为正、同为负、或至少一轮为 0）。 */
  consistent: boolean;
  itemDiffs: ABItemDiffs;
}

/** 逐项平均分差（B − A），综合分差取两轮 overallDiff 的平均。 */
export function abItemDiffs(rounds: ABRoundResult[]): ABItemDiffs {
  const mean = (pick: (scores: ABArmScores) => number) =>
    rounds.reduce((sum, round) => sum + (pick(round.b) - pick(round.a)), 0) / rounds.length;
  return {
    flick: mean((s) => s.flick),
    tracking: mean((s) => s.tracking),
    micro: mean((s) => s.micro),
    overall: mean((s) => s.overall),
  };
}

/** 两臂在全部轮次里的平均分（结果页“原值 / 候选值”两列用）。 */
export function abArmMeans(rounds: ABRoundResult[]): { a: ABArmScores; b: ABArmScores } {
  const meanScores = (pick: (round: ABRoundResult) => ABArmScores): ABArmScores => {
    const keys: (keyof ABArmScores)[] = ["flick", "tracking", "micro", "overall"];
    const out = {} as ABArmScores;
    for (const key of keys) {
      out[key] = rounds.reduce((sum, round) => sum + pick(round)[key], 0) / rounds.length;
    }
    return out;
  };
  return { a: meanScores((round) => round.a), b: meanScores((round) => round.b) };
}

function signOf(value: number): 1 | 0 | -1 {
  return value > 0 ? 1 : value < 0 ? -1 : 0;
}

/**
 * 按两轮综合分差判定结论。
 * - 方向相反且至少一轮 |分差| ≥ 阈值 → uncertain（不是噪声级摆动才判不定）；
 * - 方向一致且平均分差 ≥ 阈值 → try；
 * - 其余（差距小、或候选值更差）→ keep。
 */
export function analyzeABRounds(rounds: ABRoundResult[]): ABAnalysis {
  const roundDiffs = rounds.map((round) => round.overallDiff);
  const meanOverallDiff = roundDiffs.reduce((sum, d) => sum + d, 0) / roundDiffs.length;
  const signs = roundDiffs.map(signOf);
  // 一致 = 所有非零轮次同向；全为 0 也算一致（平均分差为 0 → keep）。
  const firstNonZero = signs.find((s) => s !== 0);
  const consistent =
    firstNonZero === undefined || signs.every((sign) => sign === 0 || sign === firstNonZero);
  const maxAbsDiff = Math.max(...roundDiffs.map((d) => Math.abs(d)));
  let verdict: ABVerdict;
  if (!consistent && maxAbsDiff >= AB_PROVISIONAL_MIN_ADVANTAGE) verdict = "uncertain";
  else if (consistent && meanOverallDiff >= AB_PROVISIONAL_MIN_ADVANTAGE) verdict = "try";
  else verdict = "keep";
  return { verdict, meanOverallDiff, roundDiffs, consistent, itemDiffs: abItemDiffs(rounds) };
}

/** 逐项收益 / 代价：分差 ≥ 1 分算收益，≤ −1 分算代价，之间算接近。 */
export function abTradeoffs(itemDiffs: ABItemDiffs): {
  gains: { item: keyof Omit<ABItemDiffs, "overall">; diff: number }[];
  losses: { item: keyof Omit<ABItemDiffs, "overall">; diff: number }[];
} {
  const gains: { item: keyof Omit<ABItemDiffs, "overall">; diff: number }[] = [];
  const losses: { item: keyof Omit<ABItemDiffs, "overall">; diff: number }[] = [];
  (Object.keys(ITEM_NAMES) as (keyof Omit<ABItemDiffs, "overall">)[]).forEach((item) => {
    const diff = itemDiffs[item];
    if (diff >= TRADEOFF_MENTION_MIN) gains.push({ item, diff });
    else if (diff <= -TRADEOFF_MENTION_MIN) losses.push({ item, diff });
  });
  return { gains, losses };
}

const TRADEOFF_VERB: Record<keyof Omit<ABItemDiffs, "overall">, { gain: string; loss: string }> = {
  flick: { gain: "更快", loss: "更慢" },
  tracking: { gain: "更稳", loss: "更飘" },
  micro: { gain: "更准", loss: "更抖" },
};

function formatDiff(diff: number): string {
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  return `${sign}${Math.abs(diff).toFixed(1)}`;
}

/**
 * 一句话结论（含收益与代价），结果页直接展示。
 * 例（keep + 有得有失）：
 * “建议先保留原值。候选值跟枪更稳（+6.2），但甩枪更慢（−4.1），
 * 两次复测没有显示出一致的综合优势。”
 */
export function abVerdictSummary(analysis: ABAnalysis): string {
  const { verdict, meanOverallDiff, roundDiffs, itemDiffs } = analysis;
  const { gains, losses } = abTradeoffs(itemDiffs);
  const describe = (
    list: { item: keyof Omit<ABItemDiffs, "overall">; diff: number }[],
    gain: boolean,
  ) =>
    list
      .map(
        ({ item, diff }) =>
          `${ITEM_NAMES[item]}${gain ? TRADEOFF_VERB[item].gain : TRADEOFF_VERB[item].loss}（${formatDiff(diff)}）`,
      )
      .join("、");
  const roundsText = roundDiffs.map((d, i) => `第 ${i + 1} 轮 ${formatDiff(d)}`).join("，");

  if (verdict === "uncertain") {
    return `暂不确定，建议复测。两次复测结论不一致（${roundsText}），先保留原值，换一天再测一次。`;
  }
  if (verdict === "try") {
    const gainText = gains.length ? `候选值${describe(gains, true)}。` : "";
    const lossText = losses.length ? `代价是${describe(losses, false)}。` : "";
    return `建议尝试候选值。两次复测一致显示综合优势（平均 ${formatDiff(meanOverallDiff)} 分）。${gainText}${lossText}`;
  }
  // keep：分两种——候选值更差，或差距太小。
  if (meanOverallDiff <= -AB_PROVISIONAL_MIN_ADVANTAGE) {
    return `建议先保留原值。候选值综合表现不如原值（平均 ${formatDiff(meanOverallDiff)} 分）。`;
  }
  const gainText = gains.length ? `候选值${describe(gains, true)}，` : "";
  const lossText = losses.length ? `但${describe(losses, false)}，` : "";
  return `建议先保留原值。${gainText}${lossText}两次复测没有显示出一致的综合优势（平均 ${formatDiff(meanOverallDiff)} 分）。`;
}

/** 由两轮结果组装完整的 ABVerification（结论与文案一次算好，随快照保存）。 */
export function buildABVerification(input: {
  completedAt: number;
  originalSensitivity: number;
  recommendedSensitivity: number;
  rounds: ABRoundResult[];
}): ABVerification {
  const analysis = analyzeABRounds(input.rounds);
  return {
    completedAt: input.completedAt,
    originalSensitivity: input.originalSensitivity,
    recommendedSensitivity: input.recommendedSensitivity,
    armOrder: [...AB_ARM_ORDER],
    rounds: input.rounds,
    verdict: analysis.verdict,
    meanOverallDiff: analysis.meanOverallDiff,
    itemDiffs: analysis.itemDiffs,
    summary: abVerdictSummary(analysis),
  };
}
