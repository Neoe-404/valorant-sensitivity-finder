/**
 * 盲测 A/B 复测的会话状态机（复用现有 Flick / Tracking / Micro
 * 场景与评分，不改评分权重、不加新测试项目、不改灵敏度搜索）。
 *
 * 结构：2 轮 × 2 臂 × 3 项 = 12 项。臂的顺序固定为 ABBA
 * （见 lib/ab-verification.ts 的 AB_ARM_ORDER）：A = 原灵敏度，
 * B = 推荐值；每臂在两轮里各有一次先测、一次后测，抵消热身与疲劳偏差。
 * 同一轮内两臂共用同一个场景方案（scenePlanFor），难度完全相同。
 *
 * 盲测由构造保证：ABTestPosition 只暴露“方案 A / 方案 B”与倍率，
 * 不含任何一方灵敏度的数值；对应关系只在 result() 产出的
 * ABVerification 里，测试完成前不存在于任何渲染内容中。
 * 复测进度只保存在内存里（12 项很短），中途退出需从头开始；
 * 完成的结果由调用方经 storage.saveABVerification 写入历史。
 */

import { AB_ARM_ORDER, buildABVerification } from "./ab-verification";
import { virtualSensitivityScale, virtualSensitivityScaleY } from "./mouse-math";
import { computeOverallScore, computePenalties } from "./scoring";
import { scenePlanFor, type ScenePlan } from "./test-plan";
import { resolveSceneKind, type SceneResult } from "./test-run";
import type {
  ABArm,
  ABArmScores,
  ABRoundResult,
  ABVerification,
  FlickMeasurement,
  FlickResult,
  MicroMeasurement,
  MicroResult,
  TestMode,
  TrackingMeasurement,
  TrackingResult,
} from "@/types";

/** ABTestRun 只需要这几项设置（不含准星颜色等展示偏好）。 */
export interface ABTestSettings {
  dpi: number;
  baseSensitivity: number;
  mode: TestMode;
  screenWidth: number;
  screenHeight: number;
}

export interface ABTestPosition {
  round: 1 | 2;
  /** 臂次序 0..3（ABBA 中的位置）。 */
  armRunIndex: number;
  arm: ABArm;
  /** 盲测标签：只显示“方案 A / 方案 B”，不透露对应灵敏度。 */
  armLabel: string;
  testIndex: 0 | 1 | 2;
  multiplier: number;
  /** 纵向 px/count（按垂直视场角换算，见 virtualSensitivityScaleY） */
  multiplierY: number;
  plan: ScenePlan;
  completedItems: number;
  totalItems: number;
  remainingItems: number;
}

export interface ABTestPositionProgress extends ABTestPosition {
  /** 本轮内该臂已完成几项（0..2），供 ReadyOverlay 之外的进度展示用。 */
  armTestsCompleted: number;
}

const TOTAL_ARM_RUNS = AB_ARM_ORDER.length;
const TOTAL_ITEMS = TOTAL_ARM_RUNS * 3;

function allNumbers(values: readonly unknown[]): boolean {
  return values.every((value) => typeof value === "number");
}

export class ABTestRun {
  readonly id: string;
  readonly settings: ABTestSettings;
  readonly originalSensitivity: number;
  readonly recommendedSensitivity: number;
  private armRunIndex = 0;
  private testIndex: 0 | 1 | 2 = 0;
  private flick: FlickMeasurement | null = null;
  private tracking: TrackingMeasurement | null = null;
  /** 按臂次序存放的每臂成绩（每臂一组 Flick + Tracking + Micro）。 */
  private armScores: ABArmScores[] = [];

  constructor(
    id: string,
    settings: ABTestSettings,
    originalSensitivity: number,
    recommendedSensitivity: number,
  ) {
    this.id = id;
    this.settings = settings;
    this.originalSensitivity = originalSensitivity;
    this.recommendedSensitivity = recommendedSensitivity;
  }

  get position(): ABTestPositionProgress | null {
    if (this.armRunIndex >= TOTAL_ARM_RUNS) return null;
    const arm = AB_ARM_ORDER[this.armRunIndex];
    const sensitivity = arm === "A" ? this.originalSensitivity : this.recommendedSensitivity;
    const { dpi, screenWidth, screenHeight } = this.settings;
    const round = (this.armRunIndex < 2 ? 1 : 2) as 1 | 2;
    const completedItems = this.armRunIndex * 3 + this.testIndex;
    return {
      round,
      armRunIndex: this.armRunIndex,
      arm,
      armLabel: `方案 ${arm}`,
      testIndex: this.testIndex,
      multiplier: virtualSensitivityScale(sensitivity, dpi, screenWidth, screenHeight),
      multiplierY: virtualSensitivityScaleY(sensitivity, dpi, screenWidth, screenHeight),
      // 同一轮内两臂共用场景方案：目标布局、距离组合、跟枪轨迹完全相同。
      plan: scenePlanFor(this.id, round - 1),
      completedItems,
      totalItems: TOTAL_ITEMS,
      remainingItems: TOTAL_ITEMS - completedItems,
      armTestsCompleted: this.testIndex,
    };
  }

  get completedArmRuns(): number {
    return this.armScores.length;
  }

  get isComplete(): boolean {
    return this.armScores.length === TOTAL_ARM_RUNS;
  }

  recordResult(result: SceneResult): boolean {
    if (this.armRunIndex >= TOTAL_ARM_RUNS) return false;
    const kind = resolveSceneKind(result);
    if (kind === null) return false;

    switch (kind) {
      case "flick": {
        if (this.testIndex !== 0) return false;
        const flick = result as FlickResult;
        const {
          score,
          overshootRate,
          undershootRate,
          misses,
          attempts,
          avgCorrections,
          avgTimeToTarget,
          accuracy,
        } = flick;
        if (
          !Array.isArray(flick.records) ||
          !allNumbers([
            score,
            overshootRate,
            undershootRate,
            misses,
            attempts,
            avgCorrections,
            avgTimeToTarget,
            accuracy,
          ])
        ) {
          return false;
        }
        this.flick = {
          score,
          overshootRate,
          undershootRate,
          misses,
          attempts,
          avgCorrections,
          avgTimeToTarget,
          accuracy,
        };
        this.testIndex = 1;
        return true;
      }
      case "tracking": {
        if (this.testIndex !== 1) return false;
        const tracking = result as TrackingResult;
        if (!allNumbers([tracking.score])) return false;
        this.tracking = { score: tracking.score };
        this.testIndex = 2;
        return true;
      }
      case "micro": {
        if (this.testIndex !== 2 || !this.flick || !this.tracking) return false;
        const micro = result as MicroResult;
        if (!allNumbers([micro.score, micro.avgCorrections])) return false;
        const microMeasurement: MicroMeasurement = {
          score: micro.score,
          avgCorrections: micro.avgCorrections,
        };
        // 与 SensitivitySearch.completeCandidate 完全相同的综合分算法
        // （computePenalties + computeOverallScore，权重不动）。
        const penalties = computePenalties({
          overshootRate: this.flick.overshootRate,
          undershootRate: this.flick.undershootRate,
          missRate: this.flick.misses / Math.max(1, this.flick.attempts),
          avgCorrections: (this.flick.avgCorrections + microMeasurement.avgCorrections) / 2,
        });
        const overall = computeOverallScore({
          flickScore: this.flick.score,
          trackingScore: this.tracking.score,
          microScore: microMeasurement.score,
          penalties,
        });
        this.armScores.push({
          flick: this.flick.score,
          tracking: this.tracking.score,
          micro: microMeasurement.score,
          overall,
        });
        this.flick = null;
        this.tracking = null;
        this.testIndex = 0;
        this.armRunIndex += 1;
        return true;
      }
    }
  }

  /**
   * 完成 12 项后产出盲测结果；未完成时返回 null。
   * 第 1 轮 = 臂次序 0（A）、1（B）；第 2 轮 = 臂次序 2（B）、3（A）。
   */
  result(): ABVerification | null {
    if (!this.isComplete) return null;
    const rounds: ABRoundResult[] = [1, 2].map((round) => {
      const first = this.armScores[(round - 1) * 2];
      const second = this.armScores[(round - 1) * 2 + 1];
      const firstArm = AB_ARM_ORDER[(round - 1) * 2];
      const a = firstArm === "A" ? first : second;
      const b = firstArm === "A" ? second : first;
      return {
        round: round as 1 | 2,
        firstArm,
        a,
        b,
        overallDiff: b.overall - a.overall,
      };
    });
    return buildABVerification({
      completedAt: Date.now(),
      originalSensitivity: this.originalSensitivity,
      recommendedSensitivity: this.recommendedSensitivity,
      rounds,
    });
  }
}
