import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../types";
import type { TestProgress } from "../types";
import { parseTestProgress } from "../lib/validation";
import { TestRun } from "../lib/test-run";
import { computeFlickScore, computeMicroScore, computeTrackingScore } from "../lib/scoring";
import { loadTestProgress, saveTestProgress } from "../lib/storage";

/**
 * Round 18 版本兼容日落的迁移测试：localStorage 里的旧进度（v1–v9）
 * 在读取时迁移到 v10 语义，下一次保存时以 v10 写回存储。
 * 迁移必须保证：已记录的单项分数原样保留（与 v10 下算出的分一致），
 * 续测的新场景与最终推荐按 v10 规则计算。
 */

const settings = { ...DEFAULT_SETTINGS, mode: "quick" as const };
const calibration = { avgMoveSpeed: 600, avgClickDelay: 300, hitRate: 1, clicks: 6 };

function baseProgress(): TestProgress {
  return {
    version: 10,
    id: "migration-fixture",
    settings,
    calibration,
    tests: [],
  };
}

describe("version migration: parse", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9] as const)("migrates stored version %s to v10, keeping id and tests", (version) => {
    const stored = parseTestProgress({ ...baseProgress(), version });
    expect(stored?.version).toBe(10);
    expect(stored?.id).toBe("migration-fixture");
    expect(stored?.tests).toEqual([]);
    expect(stored?.settings).toEqual(settings);
  });

  it("keeps version 10 and rejects unsupported versions", () => {
    expect(parseTestProgress(baseProgress())?.version).toBe(10);
    expect(parseTestProgress({ ...baseProgress(), version: 11 })).toBeNull();
    expect(parseTestProgress({ ...baseProgress(), version: 0 })).toBeNull();
  });
});

describe("version migration: recorded scores are preserved", () => {
  it("restores a v3 fixture with the same candidate scores as its v10 equivalent", () => {
    const run = new TestRun("migration-scores", settings, calibration);
    const flick = computeFlickScore({
      targetRadius: 36,
      durationMs: 1000,
      records: [{
        targetId: 1, targetX: 300, targetY: 100, targetRadius: 36, startX: 0, startY: 100,
        spawnTime: 0, firstMoveTime: 160, hitTime: 380, hitX: 300, hitY: 100, hit: true,
        pathSampleCount: 20, totalMouseDistance: 300, idealDistance: 300, correctionCount: 0,
        overshoot: false, overshootDistance: 0, undershoot: false, reactionTime: 160, timeToTarget: 380,
      }],
    });
    const tracking = computeTrackingScore({
      targetRadius: 26, seed: 1,
      samples: [0, 16].map((t) => ({ t, cursorX: t, cursorY: 0, targetX: t, targetY: 0 })),
    });
    const micro = computeMicroScore({
      targetRadius: 8, durationMs: 1000,
      records: [{
        targetId: 1, targetX: 100, targetY: 100, targetRadius: 8, spawnTime: 0, hitTime: 700,
        holdStartTime: 300, avgHoldError: 1, maxHoldError: 2, corrections: 0, holdMs: 400, completionTime: 700,
      }],
    });
    expect(run.recordResult(flick)).toBe(true);
    expect(run.recordResult(tracking)).toBe(true);
    expect(run.recordResult(micro)).toBe(true);
    const original = run.progress;
    expect(original.tests).toHaveLength(3);

    // 模拟 localStorage 里存的 v3 记录：读取即迁移到 v10。
    const stored = parseTestProgress({ ...original, version: 3 })!;
    expect(stored.version).toBe(10);
    expect(stored.tests).toEqual(original.tests);

    const restored = TestRun.restore(stored)!;
    // 已记录的分数原样保留：候选卡与 v10 原始运行完全一致。
    expect(restored.search.candidates).toEqual(run.search.candidates);
    expect(restored.progress).toEqual(original);
    expect(restored.position).toEqual(run.position);
  });
});

describe("version migration: storage rewrite", () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, value: string) => { store.set(key, value); },
          removeItem: (key: string) => { store.delete(key); },
        },
      },
    });
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("reads a stored v2 draft as v10 and rewrites it as v10 on the next save", () => {
    store.set("vsf:testProgress:v1", JSON.stringify({ ...baseProgress(), version: 2 }));
    const loaded = loadTestProgress()!;
    expect(loaded.version).toBe(10);
    expect(loaded.id).toBe("migration-fixture");

    expect(saveTestProgress(loaded, loaded)).toBe("saved");
    expect(JSON.parse(store.get("vsf:testProgress:v1")!).version).toBe(10);
    expect(loadTestProgress()).toEqual(loaded);
  });
});
