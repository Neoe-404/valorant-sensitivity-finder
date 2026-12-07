import { DEFAULT_SETTINGS } from "../types/settings";
import type { ABArm, ABRoundResult, ABVerification, CalibrationSummary, CandidateScore, ConfidenceLabel, HistoryRecord, PlayerSettings, RecordedTest, SessionSnapshot, TestMode, TestProgress } from "../types";
import { MAX_SENS, MIN_SENS } from "./mouse-math";

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): value is ObjectValue =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const between = (value: unknown, min: number, max: number): value is number =>
  number(value) && value >= min && value <= max;
const sensitivity = (value: unknown): value is number => between(value, MIN_SENS, MAX_SENS);
const score = (value: unknown) => between(value, 0, 100);
const mode = (value: unknown): value is TestMode => value === "quick" || value === "standard";
const label = (value: unknown): value is ConfidenceLabel =>
  typeof value === "string" && ["Low", "Medium", "Medium-High", "High"].includes(value);
const nonNegative = (value: unknown): value is number => number(value) && value >= 0;
const fraction = (value: unknown) => between(value, 0, 1);
/**
 * 存储里可接受的旧进度版本（1–9，见 TestProgress.version 的注释）。
 * 读取时一律迁移到 10，见 parseTestProgress。
 */
const storedProgressVersion = (value: unknown): value is 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 =>
  value === 1 || value === 2 || value === 3 || value === 4 || value === 5 || value === 6 || value === 7 || value === 8 || value === 9 || value === 10;
/** 校准速度分母定义：缺省为 Round 5 之前的旧定义（点击延迟作分母） */
const validMoveSpeedBasis = (value: unknown) =>
  value === undefined || value === "movement" || value === "click-delay";

export function parsePlayerSettings(value: unknown): PlayerSettings | null {
  if (!object(value) || !between(value.dpi, 50, 20000) || !Number.isInteger(value.dpi) ||
      !sensitivity(value.baseSensitivity)) return null;
  // 屏幕尺寸缺省时沿用默认值（兼容旧存档）；一旦提供就必须合法。
  // 非法值说明存档已损坏，整体拒绝而不是悄悄回退到 1920x1080 掩盖脏数据。
  const screenWidth = value.screenWidth;
  const screenHeight = value.screenHeight;
  if ((screenWidth !== undefined && !between(screenWidth, 1, 30000)) ||
      (screenHeight !== undefined && !between(screenHeight, 1, 30000))) return null;
  // 老版本缺少可选偏好时使用默认值，不信任无效枚举。
  return {
    ...DEFAULT_SETTINGS,
    dpi: value.dpi,
    baseSensitivity: value.baseSensitivity,
    mode: mode(value.mode) ? value.mode : DEFAULT_SETTINGS.mode,
    screenWidth: screenWidth ?? DEFAULT_SETTINGS.screenWidth,
    screenHeight: screenHeight ?? DEFAULT_SETTINGS.screenHeight,
    crosshairColor: typeof value.crosshairColor === "string" && /^#[0-9a-f]{6}$/i.test(value.crosshairColor)
      ? value.crosshairColor : DEFAULT_SETTINGS.crosshairColor,
  };
}

export function isABVerification(value: unknown): value is ABVerification {
  if (!object(value)) return false;
  const v = value as Record<string, unknown>;
  if (!number(v.completedAt) || v.completedAt < 0) return false;
  if (!sensitivity(v.originalSensitivity) || !sensitivity(v.recommendedSensitivity)) return false;
  // 交错顺序：4 个臂次，每侧恰好两次；只校验形状，不锁死具体次序。
  if (!Array.isArray(v.armOrder) || v.armOrder.length !== 4 ||
      !v.armOrder.every((arm: unknown): arm is ABArm => arm === "A" || arm === "B") ||
      v.armOrder.filter((arm) => arm === "A").length !== 2) return false;
  if (!Array.isArray(v.rounds) || v.rounds.length !== 2 ||
      !v.rounds.every((round: unknown) => isABRoundResult(round))) return false;
  if (v.verdict !== "try" && v.verdict !== "keep" && v.verdict !== "uncertain") return false;
  if (!number(v.meanOverallDiff) || Math.abs(v.meanOverallDiff) > 100) return false;
  const diffs = v.itemDiffs;
  if (!object(diffs) || !["flick", "tracking", "micro", "overall"].every(
    (key) => number(diffs[key]) && Math.abs(diffs[key] as number) <= 100)) return false;
  return typeof v.summary === "string" && v.summary.length > 0;
}

function isABRoundResult(value: unknown): value is ABRoundResult {
  if (!object(value)) return false;
  const r = value as Record<string, unknown>;
  if (r.round !== 1 && r.round !== 2) return false;
  if (r.firstArm !== "A" && r.firstArm !== "B") return false;
  if (!isABArmScores(r.a) || !isABArmScores(r.b)) return false;
  return number(r.overallDiff) && Math.abs(r.overallDiff) <= 100;
}

function isABArmScores(value: unknown): boolean {
  return object(value) && ["flick", "tracking", "micro", "overall"].every((key) => score(value[key]));
}

export function isSessionSnapshot(value: unknown): value is SessionSnapshot {
  if (!object(value) || typeof value.id !== "string" || !value.id || !number(value.createdAt) ||
      !between(value.rounds, 1, 4) || !object(value.settings) ||
      !between(value.settings.dpi, 50, 20000) || !sensitivity(value.settings.baseSensitivity) ||
      !mode(value.settings.mode)) return false;
  const rec = value.recommendation;
  if (!object(rec)) return false;
  const recSensitivity = rec.sensitivity;
  const recRangeMin = rec.rangeMin;
  const recRangeMax = rec.rangeMax;
  if (!sensitivity(recSensitivity) || !sensitivity(recRangeMin) || !sensitivity(recRangeMax) ||
      recRangeMin > recSensitivity || recRangeMax < recSensitivity ||
      !between(rec.dpi, 50, 20000) || !number(rec.eDpi) || !score(rec.confidence) || !label(rec.confidenceLabel) ||
      !number(rec.basisCount) || !Array.isArray(rec.basis) || !rec.basis.every(sensitivity) || typeof rec.reason !== "string" ||
      (rec.hasSeparatedHighScores !== undefined && typeof rec.hasSeparatedHighScores !== "boolean")) return false;
  const profile = value.profile;
  if (!object(profile) || !["flick", "tracking", "micro", "stability", "speed", "precision"].every((key) => score(profile[key]))) return false;
  if (!Array.isArray(value.analysis) || !value.analysis.every((item) => object(item) &&
      typeof item.severity === "string" && ["info", "warn", "good"].includes(item.severity) &&
      typeof item.title === "string" && typeof item.text === "string")) return false;
  if (!Array.isArray(value.candidates) || !value.candidates.every((item) => object(item) &&
      sensitivity(item.sensitivity) && number(item.multiplier) && between(item.round, 1, 4) &&
      typeof item.finished === "boolean" && ["flickScore", "trackingScore", "microScore", "overallScore", "consistencyScore"].every((key) => item[key] === null || score(item[key])))) return false;
  const cal = value.calibration;
  const calValid = cal === null || (object(cal) &&
    ["avgMoveSpeed", "avgClickDelay", "clicks"].every((key) => nonNegative(cal[key])) && between(cal.hitRate, 0, 1) &&
    validMoveSpeedBasis(cal.moveSpeedBasis));
  // 盲测结果是可选字段：旧快照没有它仍合法；有则必须完整合法。
  return calValid && (value.abVerification === undefined || isABVerification(value.abVerification));
}

export function isHistoryRecord(value: unknown): value is HistoryRecord {
  return object(value) && typeof value.id === "string" && typeof value.date === "string" &&
    Number.isFinite(Date.parse(value.date)) && sensitivity(value.recommendedSensitivity) &&
    sensitivity(value.baseSensitivity) && sensitivity(value.rangeMin) && sensitivity(value.rangeMax) &&
    between(value.dpi, 50, 20000) && number(value.eDpi) && between(value.rounds, 1, 4) &&
    ["flick", "tracking", "micro", "overall", "confidence"].every((key) => score(value[key])) &&
    label(value.confidenceLabel) && isSessionSnapshot(value.snapshot) && value.snapshot.id === value.id;
}

function validCandidateMetrics(metrics: unknown): boolean {
  return metrics === null || (object(metrics) &&
    [metrics.overshootRate, metrics.undershootRate, metrics.missRate, metrics.flickAccuracy].every(fraction) &&
    nonNegative(metrics.avgCorrections) && nonNegative(metrics.avgTimeToTarget) &&
    (metrics.flickSplitHalfDifference === undefined || metrics.flickSplitHalfDifference === null ||
      (typeof metrics.flickSplitHalfDifference === "number" && metrics.flickSplitHalfDifference >= 0 && metrics.flickSplitHalfDifference <= 100)));
}

export function isBackupRecord(value: unknown): value is HistoryRecord {
  return isHistoryRecord(value) && /^[a-zA-Z0-9_-]{1,120}$/.test(value.id) &&
    value.snapshot.candidates.every((candidate) => validCandidateMetrics(candidate.metrics ?? null));
}

function validImportedCandidate(candidate: CandidateScore, rounds: number): boolean {
  const { round, metrics, finished, flickScore, trackingScore, microScore, overallScore } = candidate;
  return Number.isInteger(round) && round <= rounds && candidate.multiplier > 0 &&
    (!finished || [flickScore, trackingScore, microScore, overallScore].every(score)) &&
    validCandidateMetrics(metrics);
}

export function parseResultExport(json: string): SessionSnapshot | null {
  let value: unknown;
  try {
    value = JSON.parse(json.replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
  if (!isSessionSnapshot(value)) return null;
  const { id, createdAt, rounds, settings, recommendation, candidates } = value;
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(id) || !Number.isInteger(createdAt) ||
      createdAt < 0 || !Number.isFinite(new Date(createdAt).getTime()) || !Number.isInteger(rounds) ||
      !Number.isInteger(settings.dpi) || recommendation.dpi !== settings.dpi ||
      recommendation.eDpi !== Math.round(recommendation.sensitivity * settings.dpi)) return null;
  if (!candidates.every((candidate) => validImportedCandidate(candidate, rounds))) return null;
  const uniqueRows = new Set(candidates.map((candidate) => `${candidate.round}-${candidate.sensitivity}`));
  if (uniqueRows.size !== candidates.length) return null;
  const measured = new Set(candidates.filter((candidate) => candidate.finished).map((candidate) => candidate.sensitivity));
  const { basis, basisCount } = recommendation;
  if (!basis.length || basis.length !== basisCount || new Set(basis).size !== basis.length ||
      !basis.every((sensitivity) => measured.has(sensitivity))) return null;
  return value;
}

function isCalibrationSummary(value: unknown): value is CalibrationSummary {
  return object(value) && nonNegative(value.avgMoveSpeed) && nonNegative(value.avgClickDelay) &&
    nonNegative(value.clicks) && Number.isInteger(value.clicks) && fraction(value.hitRate) &&
    validMoveSpeedBasis(value.moveSpeedBasis);
}

function isRecordedTest(value: unknown): value is RecordedTest {
  if (!object(value) || !sensitivity(value.sensitivity) || !object(value.measurement) ||
      !score(value.measurement.score)) return false;
  const m = value.measurement;
  if (value.testIndex === 1) return true;
  if (value.testIndex === 2) return nonNegative(m.avgCorrections);
  return value.testIndex === 0 && fraction(m.overshootRate) && fraction(m.undershootRate) &&
    fraction(m.accuracy) && nonNegative(m.avgCorrections) && nonNegative(m.avgTimeToTarget) &&
    nonNegative(m.attempts) && Number.isInteger(m.attempts) &&
    between(m.misses, 0, m.attempts) && Number.isInteger(m.misses);
}

export function parseTestProgress(value: unknown): TestProgress | null {
  if (!object(value) || !storedProgressVersion(value.version) || typeof value.id !== "string" || !value.id ||
      !object(value.settings) || !mode(value.settings.mode) || !isCalibrationSummary(value.calibration) ||
      !Array.isArray(value.tests) || !value.tests.every(isRecordedTest)) return null;
  const settings = parsePlayerSettings(value.settings);
  if (!settings) return null;
  /**
   * Round 18 版本兼容日落：存储的旧进度（v1–v9）在这里迁移到 v10 语义。
   * - 已记录的单项分数（tests 里的 measurement）原样保留：恢复后重放的是
   *   已算好的分数，不按旧规则重算，所以旧成绩与 v10 下算出的分一致。
   * - 续测与推荐改按 v10 规则：甩枪全尝试计分、跟枪按时间计分且覆盖率按
   *   事件采样、微调按事件采样、连续区域推荐、场景计划、固定测试坐标。
   *   旧规则的唯一可见差异是推荐：例如 v5 的 all-high 推荐会跨过低分点
   *   平均两侧高分，迁移后按连续区域只取最高分一侧（见
   *   tests/version-migration.test.ts 的 split-high-scores 用例）。
   * 返回的 version 恒为 10，调用方按此写入存储即完成存储重写
   * （saveTestProgress 总是写 parseTestProgress 的返回值）。
   */
  return { version: 10, id: value.id, settings, calibration: value.calibration, tests: value.tests };
}

/**
 * 设置表单校验（与 parsePlayerSettings 共享同一套边界规则）。
 * 返回错误消息列表，空数组表示通过。
 */
export function validateSettingsInput(input: { dpi: number; baseSensitivity: number }): string[] {
  const errs: string[] = [];
  const dpi = Number(input.dpi);
  const sens = Number(input.baseSensitivity);
  if (!input.dpi || String(input.dpi).trim() === "" || Number.isNaN(dpi)) {
    errs.push("请输入鼠标 DPI（正整数）");
  } else if (!Number.isInteger(dpi) || dpi < 50 || dpi > 20000) {
    errs.push("DPI 应为 50 ~ 20000 之间的整数");
  }
  if (!input.baseSensitivity || String(input.baseSensitivity).trim() === "" || Number.isNaN(sens)) {
    errs.push("请输入当前 VALORANT 灵敏度");
  } else if (sens < MIN_SENS || sens > MAX_SENS) {
    errs.push(`灵敏度应在 ${MIN_SENS} ~ ${MAX_SENS} 之间`);
  }
  return errs;
}
