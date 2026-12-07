import { describe, expect, it } from "vitest";
import type { FlickResult, MicroResult, TrackingResult } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import { computeFlickScore, computeMicroScore, computeTrackingScore } from "../lib/scoring";
import { TestRun, type LegacySceneResult, type SceneResult } from "../lib/test-run";

const settings = { ...DEFAULT_SETTINGS, mode: "quick" as const };
const calibration = { durationMs: 2000, clicks: 6, avgMoveSpeed: 600, avgClickDelay: 300, avgReachDistance: 100, hitRate: 1, timestamp: 1 };

function samples(): [FlickResult, TrackingResult, MicroResult] {
  return [
    computeFlickScore({ targetRadius: 36, durationMs: 1000, records: [{
      targetId: 1, targetX: 300, targetY: 100, targetRadius: 36, startX: 0, startY: 100,
      spawnTime: 0, firstMoveTime: 160, hitTime: 380, hitX: 300, hitY: 100, hit: true,
      pathSampleCount: 20, totalMouseDistance: 300, idealDistance: 300, correctionCount: 0,
      overshoot: false, overshootDistance: 0, undershoot: false, reactionTime: 160, timeToTarget: 380,
    }] }),
    computeTrackingScore({ targetRadius: 26, seed: 1, samples: [0, 16].map((t) => ({
      t, cursorX: t, cursorY: 0, targetX: t, targetY: 0,
    })) }),
    computeMicroScore({ targetRadius: 8, durationMs: 1000, records: [{
      targetId: 1, targetX: 100, targetY: 100, targetRadius: 8, spawnTime: 0, hitTime: 700,
      holdStartTime: 300, avgHoldError: 1, maxHoldError: 2, corrections: 0, holdMs: 400, completionTime: 700,
    }] }),
  ];
}

function newRun() {
  return new TestRun("kind-test", settings, calibration);
}

/** 去掉 kind，模拟 Round 8 之前构造的旧结果。 */
function stripKind(result: SceneResult): LegacySceneResult {
  const copy = { ...result } as Record<string, unknown>;
  delete copy.kind;
  return copy as unknown as LegacySceneResult;
}

describe("recordResult kind dispatch (Round 8)", () => {
  it("tags each computed result with its kind", () => {
    const [flick, tracking, micro] = samples();
    expect(flick.kind).toBe("flick");
    expect(tracking.kind).toBe("tracking");
    expect(micro.kind).toBe("micro");
  });

  it("records each kind under its own testIndex with the right measurement", () => {
    const run = newRun();
    const sensitivity = run.position!.currentSensitivity;
    const [flick, tracking, micro] = samples();

    expect(run.recordResult(flick)).toBe(true);
    expect(run.position?.testIndex).toBe(1);
    expect(run.progress.tests[0]).toMatchObject({ sensitivity, testIndex: 0 });
    expect(run.progress.tests[0].measurement).toMatchObject({
      score: flick.score, overshootRate: flick.overshootRate, avgCorrections: flick.avgCorrections,
    });
    expect(run.progress.tests[0].measurement).not.toHaveProperty("records");
    expect(run.progress.tests[0].measurement).not.toHaveProperty("splitHalfDifference");

    expect(run.recordResult(tracking)).toBe(true);
    expect(run.position?.testIndex).toBe(2);
    expect(run.progress.tests[1]).toEqual({ sensitivity, testIndex: 1, measurement: { score: tracking.score } });

    expect(run.recordResult(micro)).toBe(true);
    expect(run.progress.tests[2]).toMatchObject({
      sensitivity, testIndex: 2, measurement: { score: micro.score, avgCorrections: micro.avgCorrections },
    });
    // Micro 完成一个候选，下一项回到 testIndex 0。
    expect(run.position?.testIndex).toBe(0);
  });

  it("treats a Flick-shaped result with kind micro as Micro: kind wins over shape", () => {
    const run = newRun();
    const [flick, tracking] = samples();
    expect(run.recordResult(flick)).toBe(true);
    expect(run.recordResult(tracking)).toBe(true);

    const mismatched = { ...flick, kind: "micro" } as unknown as SceneResult;
    expect(run.recordResult(mismatched)).toBe(true);
    expect(run.progress.tests[2]).toMatchObject({
      testIndex: 2,
      measurement: { score: flick.score, avgCorrections: flick.avgCorrections },
    });
    expect(run.position?.testIndex).toBe(0);
  });

  it("still records a Flick result whose old dispatch field was renamed", () => {
    const run = newRun();
    const [flick] = samples();
    const renamed = { ...flick } as Record<string, unknown>;
    delete renamed.avgReactionTime; // 旧 duck-typing 的分派键
    expect(run.recordResult(renamed as unknown as SceneResult)).toBe(true);
    expect(run.progress.tests[0].testIndex).toBe(0);
    expect(run.position?.testIndex).toBe(1);
  });

  it("still records a Tracking result with sampleCount missing", () => {
    const run = newRun();
    const [flick, tracking] = samples();
    expect(run.recordResult(flick)).toBe(true);
    const renamed = { ...tracking } as Record<string, unknown>;
    delete renamed.sampleCount; // 旧 duck-typing 的分派键
    expect(run.recordResult(renamed as unknown as SceneResult)).toBe(true);
    expect(run.progress.tests[1].testIndex).toBe(1);
    expect(run.position?.testIndex).toBe(2);
  });

  it("rejects a result whose kind is not one of the three", () => {
    const run = newRun();
    const [flick] = samples();
    const bogus = { ...flick, kind: "calibration" } as unknown as SceneResult;
    expect(run.recordResult(bogus)).toBe(false);
    expect(run.progress.tests).toHaveLength(0);
    expect(run.position?.testIndex).toBe(0);
  });

  it("rejects a result whose kind does not match the scheduled test", () => {
    const run = newRun();
    const [, tracking] = samples();
    expect(run.recordResult(tracking)).toBe(false);
    expect(run.progress.tests).toHaveLength(0);
    expect(run.position?.testIndex).toBe(0);
  });

  it("rejects a Micro-shaped result with kind flick instead of recording undefined metrics", () => {
    const run = newRun();
    const [, , micro] = samples();
    const mismatched = { ...micro, kind: "flick" } as unknown as SceneResult;
    expect(run.recordResult(mismatched)).toBe(false);
    expect(run.progress.tests).toHaveLength(0);
  });

  it("rejects a kind-flick result with no records array instead of crashing", () => {
    const run = newRun();
    const [flick] = samples();
    const noRecords = { ...flick, records: undefined } as unknown as SceneResult;
    let accepted: boolean | undefined;
    expect(() => { accepted = run.recordResult(noRecords); }).not.toThrow();
    expect(accepted).toBe(false);
    expect(run.progress.tests).toHaveLength(0);
  });

  it("accepts legacy kind-less results by inferring kind from shape", () => {
    const run = newRun();
    const [flick, tracking, micro] = samples();
    expect(run.recordResult(stripKind(flick))).toBe(true);
    expect(run.recordResult(stripKind(tracking))).toBe(true);
    expect(run.recordResult(stripKind(micro))).toBe(true);
    expect(run.progress.tests.map((test) => test.testIndex)).toEqual([0, 1, 2]);
  });

  it("accepts a legacy kind-less Micro result through the old else branch", () => {
    const run = newRun();
    const [flick, tracking, micro] = samples();
    expect(run.recordResult(flick)).toBe(true);
    expect(run.recordResult(tracking)).toBe(true);
    // Micro 旧形状既无 avgReactionTime 也无 sampleCount，旧代码走 else 分支。
    expect(run.recordResult(stripKind(micro))).toBe(true);
    expect(run.progress.tests[2]).toMatchObject({
      testIndex: 2, measurement: { score: micro.score, avgCorrections: micro.avgCorrections },
    });
  });
});
