/**
 * 灵敏度搜索 / 候选 / 推荐 / 历史 的数据模型
 */

import type { AimProfile, AnalysisItem } from "./analysis";
import type { CalibrationResult, FlickResult, MicroResult, TrackingResult } from "./aim";
import type { PlayerSettings, TestMode } from "./settings";

export type CalibrationSummary = Pick<CalibrationResult, "avgMoveSpeed" | "avgClickDelay" | "hitRate" | "clicks" | "moveSpeedBasis">;
export type FlickMeasurement = Pick<FlickResult,
  "score" | "overshootRate" | "undershootRate" | "misses" | "attempts" | "avgCorrections" | "avgTimeToTarget" | "accuracy"
> & {
  /** Split-half 前后半段 Flick 分差（B9），无足够记录时省略 */
  splitHalfDifference?: number;
};
export type TrackingMeasurement = Pick<TrackingResult, "score">;
export type MicroMeasurement = Pick<MicroResult, "score" | "avgCorrections">;

export type RecordedTest = { sensitivity: number } & (
  | { testIndex: 0; measurement: FlickMeasurement }
  | { testIndex: 1; measurement: TrackingMeasurement }
  | { testIndex: 2; measurement: MicroMeasurement }
);

export interface TestProgress {
  /**
   * 存储格式的版本。内存中的进度始终是 10：parseTestProgress 在读取时把
   * 旧版本（1–9）迁移到 10，TestRun 只生成 version 10；1–9 只出现在
   * localStorage 里的旧记录中。
   * 各版本引入的语义（“N 起”表示自该版本起启用）：2 跟枪按时间计分，
   * 3 匹配难度（场景计划），4 微调按时间加权计分，5 甩枪计入未命中，
   * 6 按连续区域推荐，7 甩枪按事件采样，8 微调按事件采样，9 跟枪覆盖率
   * 按事件采样，10 固定测试坐标。
   * （Round 18：旧版本兼容分支已删除；迁移见 parseTestProgress。）
   */
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  id: string;
  settings: PlayerSettings;
  calibration: CalibrationSummary;
  tests: RecordedTest[];
}

/** 从真实原始测试数据派生的关键指标（供规则分析引擎使用，非随机数） */
export interface CandidateMetrics {
  overshootRate: number;
  undershootRate: number;
  missRate: number;
  avgCorrections: number;
  avgTimeToTarget: number;
  flickAccuracy: number;
  /** Split-half 前后半段 Flick 分差（B9），无足够记录/旧快照时缺省 */
  flickSplitHalfDifference?: number | null;
}

export interface CandidateScore {
  sensitivity: number;
  multiplier: number;
  round: number;
  orderInRound: number;
  testsCompleted: 0 | 1 | 2 | 3;
  flickScore: number | null;
  trackingScore: number | null;
  microScore: number | null;
  consistencyScore: number | null;
  overallScore: number | null;
  /** 0~1，分数离群程度越低置信度越高 */
  confidence: number;
  finished: boolean;
  metrics: CandidateMetrics | null;
}

export type ConfidenceLabel = "Low" | "Medium" | "Medium-High" | "High";

export interface SensitivityRecommendation {
  sensitivity: number;
  rangeMin: number;
  rangeMax: number;
  dpi: number;
  eDpi: number;
  confidence: number; // 0~100
  confidenceLabel: ConfidenceLabel;
  /** 依据的候选数量 */
  basisCount: number;
  /** 参与计算推荐值的候选 */
  basis: number[];
  hasSeparatedHighScores?: boolean;
  reason: string;
}

export interface SessionSnapshot {
  id: string;
  createdAt: number;
  settings: {
    dpi: number;
    baseSensitivity: number;
    mode: TestMode;
  };
  rounds: number;
  candidates: CandidateScore[];
  recommendation: SensitivityRecommendation;
  profile: AimProfile;
  analysis: AnalysisItem[];
  calibration: CalibrationSummary | null;
  /** 盲测 A/B 复测结果（Step 2 起）。旧快照没有该字段，仍可正常读取。 */
  abVerification?: ABVerification;
}

/** 盲测臂：A = 原灵敏度，B = 推荐值。测试中只显示“方案 A / 方案 B”。 */
export type ABArm = "A" | "B";

export type ABVerdict = "try" | "keep" | "uncertain";

/** 一侧（一个方案）在单轮内的三项分 + 综合分。 */
export interface ABArmScores {
  flick: number;
  tracking: number;
  micro: number;
  overall: number;
}

/** 单轮 A/B 对照：两臂各测一组 Flick + Tracking + Micro（同难度、同场景方案）。 */
export interface ABRoundResult {
  round: 1 | 2;
  /** 本轮先测的方案（ABBA 交错：第一轮 A 先，第二轮 B 先）。 */
  firstArm: ABArm;
  a: ABArmScores;
  b: ABArmScores;
  /** 本轮综合分差：B − A（正数表示候选值更好）。 */
  overallDiff: number;
}

/** 逐项平均分差：B − A（正数表示候选值更好）。 */
export interface ABItemDiffs {
  flick: number;
  tracking: number;
  micro: number;
  overall: number;
}

/**
 * 盲测 A/B 复测的完整结果，随快照存入历史（见 SessionSnapshot.abVerification）。
 * mapping 在测试完成前只存在于内存：A = 原灵敏度，B = 推荐值，
 * 结果页才揭示对应关系。
 */
export interface ABVerification {
  completedAt: number;
  originalSensitivity: number;
  recommendedSensitivity: number;
  /** 交错顺序（ABBA）：每侧各有一次先测、一次后测，抵消热身与疲劳偏差。 */
  armOrder: ABArm[];
  rounds: ABRoundResult[];
  verdict: ABVerdict;
  /** 两轮综合分差（B − A）的平均值。 */
  meanOverallDiff: number;
  itemDiffs: ABItemDiffs;
  /** 一句话结论（含收益与代价），结果页直接展示。 */
  summary: string;
}

/** 历史记录（History Page 展示用） */
export interface HistoryRecord {
  id: string;
  date: string; // ISO
  dpi: number;
  baseSensitivity: number;
  recommendedSensitivity: number;
  rangeMin: number;
  rangeMax: number;
  eDpi: number;
  flick: number;
  tracking: number;
  micro: number;
  overall: number;
  confidence: number;
  confidenceLabel: ConfidenceLabel;
  rounds: number;
  snapshot: SessionSnapshot;
}
