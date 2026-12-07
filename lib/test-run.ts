import { SensitivitySearch } from "./sensitivity-engine";
import { virtualSensitivityScale, virtualSensitivityScaleY } from "./mouse-math";
import { splitHalfFlickDifference } from "./scoring";
import { scenePlanFor, type ScenePlan } from "./test-plan";
import type {
  CalibrationSummary,
  FlickMeasurement,
  FlickResult,
  MicroResult,
  PlayerSettings,
  RecordedTest,
  SceneKind,
  TestProgress,
  TrackingMeasurement,
  TrackingResult,
} from "@/types";

export interface TestPosition {
  round: number;
  roundCandidates: number[];
  candidateIndex: number;
  currentSensitivity: number;
  multiplier: number;
  /** 纵向 px/count（按垂直视场角换算，见 virtualSensitivityScaleY） */
  multiplierY: number;
  testIndex: RecordedTest["testIndex"];
  plan?: ScenePlan;
}

export interface TestPositionProgress extends TestPosition {
  completedTests: number;
  remainingInRound: number;
}

export type SceneResult = FlickResult | TrackingResult | MicroResult;

/**
 * Round 8 之前构造的场景结果没有 kind 字段（见 resolveSceneKind）。
 * 只用于兼容旧数据：新代码一律用 SceneResult（带 kind）。
 * 注意：已落盘的 TestProgress.tests 从不经过这里——restore() 按
 * testIndex 重放，所以存储格式不受本次改动影响。
 */
export type LegacySceneResult =
  | Omit<FlickResult, "kind">
  | Omit<TrackingResult, "kind">
  | Omit<MicroResult, "kind">;

/** kind 对应的测试序号：flick 0、tracking 1、micro 2（与 testIndex 一致）。 */
const TEST_INDEX_BY_KIND: { flick: 0; tracking: 1; micro: 2 } = {
  flick: 0,
  tracking: 1,
  micro: 2,
};

function isSceneKind(value: unknown): value is SceneKind {
  return value === "flick" || value === "tracking" || value === "micro";
}

/**
 * Round 8：按结果自带的 kind 分派，不再用 `in` 探查字段。
 * - kind 是三个合法值之一 → 以 kind 为准，哪怕形状字段被改名/缺失
 *   也不影响分派；kind 与形状不一致时同样以 kind 为准（调用方保证
 *   kind 与形状一致：kind 由 compute*Score 在构造结果时打上，场景
 *   组件只负责透传，见 components/tests/*）。
 * - kind 缺失 → Round 8 之前构造的旧结果，按旧规则从形状推断，
 *   仅作兼容；新结果缺 kind 是 bug，不应依赖这条回退。
 * - kind 存在但不是合法值 → 返回 null，recordResult 拒绝记录，
 *   宁可不记也不把未知结果默默记到某一项。
 */
export function resolveSceneKind(result: SceneResult | LegacySceneResult): SceneKind | null {
  if ("kind" in result) return isSceneKind(result.kind) ? result.kind : null;
  if ("avgReactionTime" in result) return "flick";
  if ("sampleCount" in result) return "tracking";
  return "micro";
}

/** 本分支要读的数值字段齐全才记录：kind 与形状不一致时拒绝，而非记入 undefined。 */
function allNumbers(values: readonly unknown[]): boolean {
  return values.every((value) => typeof value === "number");
}

/** 完成的项目按原顺序重放，恢复时仍由同一个搜索策略决定下一项。 */
export class TestRun {
  readonly search: SensitivitySearch;
  private current: TestPosition | null;
  private checkpoint: TestProgress;
  private flick: FlickMeasurement | null = null;
  private tracking: TrackingMeasurement | null = null;

  constructor(id: string, settings: PlayerSettings, calibration: CalibrationSummary) {
    // Round 18：旧进度（v1–v5）已在 parseTestProgress 迁移到 v10，
    // 这里不再按版本分派——搜索一律用连续区域推荐，场景一律用计划。
    this.search = new SensitivitySearch(
      settings.baseSensitivity, settings.dpi, settings.mode,
    );
    this.checkpoint = { version: 10, id, settings, calibration, tests: [] };
    this.current = this.positionAt(this.search.initialCandidates(), 0);
  }

  static restore(progress: TestProgress): TestRun | null {
    const run = new TestRun(progress.id, progress.settings, progress.calibration);
    for (const test of progress.tests) {
      if (!run.record(test)) return null;
    }
    return run;
  }

  get position(): TestPositionProgress | null {
    const current = this.current;
    if (!current) return null;
    return {
      ...current,
      completedTests: this.checkpoint.tests.length,
      remainingInRound: (current.roundCandidates.length - current.candidateIndex) * 3 - current.testIndex,
    };
  }

  get progress(): TestProgress {
    return this.checkpoint;
  }

  recordResult(result: SceneResult | LegacySceneResult): boolean {
    const sensitivity = this.current?.currentSensitivity;
    if (sensitivity === undefined) return false;

    // 只保存评分和分析使用的指标，避免把逐帧轨迹写入存储。
    // kind 已由 resolveSceneKind 校验；分派后 record() 再校验 testIndex
    // 与当前应测项目一致，kind 与进度不一致的结果会被拒绝。
    const kind = resolveSceneKind(result);
    if (kind === null) return false;

    switch (kind) {
      case "flick": {
        const flick = result as FlickResult;
        const { score, overshootRate, undershootRate, misses, attempts, avgCorrections, avgTimeToTarget, accuracy } = flick;
        // records 缺失或数值字段缺失时无法得到有效测量：拒绝而非记入
        // undefined（空数组合法：0 条记录的 Flick 仍可记录，得分为 0）。
        if (
          !Array.isArray(flick.records) ||
          !allNumbers([score, overshootRate, undershootRate, misses, attempts, avgCorrections, avgTimeToTarget, accuracy])
        ) {
          return false;
        }
        // B9：Split-half 前后半段分差随 Flick 成绩一起保存，供推荐置信度使用；
        // 原始逐条记录不写入存储（见上）。
        const splitHalfDifference = splitHalfFlickDifference(
          flick.records, flick.records[0]?.targetRadius ?? 36, flick.durationMs);
        return this.record({
          sensitivity,
          testIndex: TEST_INDEX_BY_KIND.flick,
          measurement: {
            score, overshootRate, undershootRate, misses, attempts, avgCorrections, avgTimeToTarget, accuracy,
            ...(splitHalfDifference === null ? {} : { splitHalfDifference }),
          },
        });
      }
      case "tracking": {
        const tracking = result as TrackingResult;
        if (!allNumbers([tracking.score])) return false;
        return this.record({ sensitivity, testIndex: TEST_INDEX_BY_KIND.tracking, measurement: { score: tracking.score } });
      }
      case "micro": {
        const micro = result as MicroResult;
        if (!allNumbers([micro.score, micro.avgCorrections])) return false;
        return this.record({
          sensitivity,
          testIndex: TEST_INDEX_BY_KIND.micro,
          measurement: { score: micro.score, avgCorrections: micro.avgCorrections },
        });
      }
    }
  }

  private record(test: RecordedTest): boolean {
    const position = this.current;
    if (!position || test.testIndex !== position.testIndex || test.sensitivity !== position.currentSensitivity) {
      return false;
    }

    switch (test.testIndex) {
      case 0:
        this.flick = test.measurement;
        this.current = { ...position, testIndex: 1 };
        break;
      case 1:
        this.tracking = test.measurement;
        this.current = { ...position, testIndex: 2 };
        break;
      case 2: {
        if (!this.flick || !this.tracking) return false;
        this.search.completeCandidate(test.sensitivity, {
          flick: this.flick,
          tracking: this.tracking,
          micro: test.measurement,
        });
        this.flick = null;
        this.tracking = null;
        const nextIndex = position.candidateIndex + 1;
        if (nextIndex < position.roundCandidates.length) {
          this.current = this.positionAt(position.roundCandidates, nextIndex);
        } else {
          const nextRound = this.search.nextRound();
          this.current = nextRound ? this.positionAt(nextRound, 0) : null;
        }
        break;
      }
    }

    this.checkpoint = { ...this.checkpoint, tests: [...this.checkpoint.tests, test] };
    return true;
  }

  private positionAt(candidates: number[], index: number): TestPosition {
    const sensitivity = candidates[index];
    const { dpi, screenWidth, screenHeight } = this.checkpoint.settings;
    return {
      round: this.search.currentRound,
      roundCandidates: candidates,
      candidateIndex: index,
      currentSensitivity: sensitivity,
      multiplier: virtualSensitivityScale(sensitivity, dpi, screenWidth, screenHeight),
      multiplierY: virtualSensitivityScaleY(sensitivity, dpi, screenWidth, screenHeight),
      testIndex: 0,
      plan: scenePlanFor(this.checkpoint.id, this.search.candidates.length),
    };
  }
}
