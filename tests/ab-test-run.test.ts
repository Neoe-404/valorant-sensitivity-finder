import { describe, expect, it } from "vitest";
import { ABTestRun } from "../lib/ab-test-run";
import { computeFlickScore, computeMicroScore, computeTrackingScore } from "../lib/scoring";
import { DEFAULT_SETTINGS } from "../types";
import type { FlickResult, MicroResult, TrackingResult } from "../types";

const settings = { ...DEFAULT_SETTINGS, mode: "quick" as const };

function flickResult(good: boolean): FlickResult {
  return computeFlickScore({
    targetRadius: 36,
    durationMs: 20000,
    records: Array.from({ length: 10 }, (_, i) => ({
      targetId: i + 1,
      targetX: 300,
      targetY: 100,
      targetRadius: 36,
      startX: 0,
      startY: 100,
      spawnTime: i * 1000,
      firstMoveTime: i * 1000 + (good ? 160 : 350),
      hitTime: i * 1000 + (good ? 380 : 900),
      hitX: 300,
      hitY: 100,
      hit: true,
      pathSampleCount: 20,
      totalMouseDistance: good ? 300 : 600,
      idealDistance: 300,
      correctionCount: good ? 0 : 3,
      overshoot: false,
      overshootDistance: 0,
      undershoot: false,
      reactionTime: good ? 160 : 350,
      timeToTarget: good ? 380 : 900,
    })),
  });
}

function trackingResult(good: boolean): TrackingResult {
  const samples = [0, 16, 32, 48, 64].map((t) => ({
    t,
    cursorX: good ? t : t + 30,
    cursorY: 0,
    targetX: t,
    targetY: 0,
  }));
  return computeTrackingScore({ targetRadius: 26, seed: 1, samples });
}

function microResult(good: boolean): MicroResult {
  return computeMicroScore({
    targetRadius: 8,
    durationMs: 20000,
    records: Array.from({ length: 10 }, (_, i) => ({
      targetId: i + 1,
      targetX: 100,
      targetY: 100,
      targetRadius: 8,
      spawnTime: i * 1000,
      hitTime: i * 1000 + (good ? 700 : 1600),
      holdStartTime: i * 1000 + 300,
      avgHoldError: good ? 1 : 7,
      maxHoldError: good ? 2 : 9,
      corrections: good ? 0 : 3,
      holdMs: 400,
      completionTime: good ? 700 : 1600,
    })),
  });
}

function makeRun() {
  return new ABTestRun("ab-test", settings, 0.35, 0.32);
}

/** 按臂次序喂结果：good/bad 指该臂该轮的表现（ABBA 次序为 A、B、B、A）。 */
function runArms(run: ABTestRun, qualities: [boolean, boolean, boolean, boolean]) {
  for (const good of qualities) {
    expect(run.recordResult(flickResult(good))).toBe(true);
    expect(run.recordResult(trackingResult(good))).toBe(true);
    expect(run.recordResult(microResult(good))).toBe(true);
  }
}

describe("ABTestRun positions", () => {
  it("walks ABBA arms with three items each and never exposes a sensitivity value", () => {
    const run = makeRun();
    const seen: string[] = [];
    let guard = 0;
    while (run.position && guard++ < 20) {
      const pos = run.position;
      seen.push(`${pos.arm}-${pos.testIndex}`);
      // 盲测：位置对象里没有任何灵敏度数值，只有方案标签与倍率。
      expect(pos).not.toHaveProperty("sensitivity");
      expect(pos).not.toHaveProperty("currentSensitivity");
      expect(pos).not.toHaveProperty("eDpi");
      expect(pos.armLabel).toBe(`方案 ${pos.arm}`);
      expect(JSON.stringify(pos)).not.toContain("0.35");
      expect(JSON.stringify(pos)).not.toContain("0.32");
      const result =
        pos.testIndex === 0
          ? flickResult(true)
          : pos.testIndex === 1
            ? trackingResult(true)
            : microResult(true);
      expect(run.recordResult(result)).toBe(true);
    }
    expect(guard).toBeLessThan(20);
    expect(seen).toEqual([
      "A-0",
      "A-1",
      "A-2",
      "B-0",
      "B-1",
      "B-2",
      "B-0",
      "B-1",
      "B-2",
      "A-0",
      "A-1",
      "A-2",
    ]);
    expect(run.position).toBeNull();
    expect(run.isComplete).toBe(true);
  });

  it("shares the same scene plan between arms in one round, different across rounds", () => {
    const run = makeRun();
    const plans: unknown[] = [];
    let guard = 0;
    while (run.position && guard++ < 20) {
      const pos = run.position;
      if (pos.testIndex === 0) plans.push({ round: pos.round, plan: pos.plan });
      const result =
        pos.testIndex === 0
          ? flickResult(true)
          : pos.testIndex === 1
            ? trackingResult(true)
            : microResult(true);
      run.recordResult(result);
    }
    expect(plans).toHaveLength(4);
    const [r1a, r1b, r2a, r2b] = plans as { round: number; plan: unknown }[];
    expect(r1a.round).toBe(1);
    expect(r1b.round).toBe(1);
    expect(r1a.plan).toEqual(r1b.plan);
    expect(r2a.round).toBe(2);
    expect(r2b.round).toBe(2);
    expect(r2a.plan).toEqual(r2b.plan);
    expect(r1a.plan).not.toEqual(r2a.plan);
  });

  it("rejects out-of-order results and results after completion", () => {
    const run = makeRun();
    expect(run.recordResult(trackingResult(true))).toBe(false);
    expect(run.recordResult(flickResult(true))).toBe(true);
    expect(run.recordResult(flickResult(true))).toBe(false);
    expect(run.recordResult(trackingResult(true))).toBe(true);
    expect(run.recordResult(microResult(true))).toBe(true);
    // 喂满剩余 3 个臂次后拒绝任何结果。
    for (let i = 0; i < 3; i++) {
      run.recordResult(flickResult(true));
      run.recordResult(trackingResult(true));
      run.recordResult(microResult(true));
    }
    expect(run.isComplete).toBe(true);
    expect(run.recordResult(flickResult(true))).toBe(false);
  });

  it("result() is null until all 12 items are done", () => {
    const run = makeRun();
    expect(run.result()).toBeNull();
    run.recordResult(flickResult(true));
    expect(run.result()).toBeNull();
  });
});

describe("ABTestRun verdicts", () => {
  it("identical results on both arms -> keep with zero diff", () => {
    const run = makeRun();
    runArms(run, [true, true, true, true]);
    const verification = run.result();
    expect(verification).not.toBeNull();
    expect(verification!.verdict).toBe("keep");
    expect(verification!.meanOverallDiff).toBeCloseTo(0, 6);
    expect(verification!.originalSensitivity).toBe(0.35);
    expect(verification!.recommendedSensitivity).toBe(0.32);
    expect(verification!.armOrder).toEqual(["A", "B", "B", "A"]);
  });

  it("candidate better in both rounds -> try", () => {
    // 臂次序 A、B、B、A：A 差、B 好、 B 好、A 差 → 两轮都是 B 更好。
    const run = makeRun();
    runArms(run, [false, true, true, false]);
    const verification = run.result();
    expect(verification).not.toBeNull();
    expect(verification!.rounds[0].overallDiff).toBeGreaterThan(0);
    expect(verification!.rounds[1].overallDiff).toBeGreaterThan(0);
    expect(verification!.meanOverallDiff).toBeGreaterThanOrEqual(5);
    expect(verification!.verdict).toBe("try");
    expect(verification!.summary).toContain("建议尝试候选值");
  });

  it("candidate worse in both rounds -> keep", () => {
    const run = makeRun();
    runArms(run, [true, false, false, true]);
    const verification = run.result();
    expect(verification).not.toBeNull();
    expect(verification!.rounds[0].overallDiff).toBeLessThan(0);
    expect(verification!.rounds[1].overallDiff).toBeLessThan(0);
    expect(verification!.verdict).toBe("keep");
  });

  it("rounds disagree -> uncertain", () => {
    // 第 1 轮 B 好（A 差、B 好），第 2 轮 A 好（B 差、A 好）。
    const run = makeRun();
    runArms(run, [false, true, false, true]);
    const verification = run.result();
    expect(verification).not.toBeNull();
    expect(verification!.rounds[0].overallDiff).toBeGreaterThan(0);
    expect(verification!.rounds[1].overallDiff).toBeLessThan(0);
    expect(verification!.verdict).toBe("uncertain");
    expect(verification!.summary).toContain("暂不确定，建议复测");
  });
});
