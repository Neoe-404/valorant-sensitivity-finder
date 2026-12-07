import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { ActiveTestApi, AimContextValue, FrameData, Scene } from "../components/aim/AimArena";
import type { CalibrationResult, FlickResult, MicroResult, TrackingResult } from "../types";

// Exercise the real Canvas callbacks with a deterministic clock and hook host.
// Browser input and React rendering are checked separately; these tests cover scene transitions.
type SceneAim = Pick<AimContextValue, "getCursor" | "registerActive" | "sceneRef" | "pause" | "resetScene">;
const host = vi.hoisted(() => ({ aim: null as SceneAim | null }));
vi.mock("react", () => ({
  useRef: (current: unknown) => ({ current }),
  useEffect: (effect: () => void) => { effect(); },
  // 懒初始化只调用一次，返回固定 setter（场景组件不更新这些 state）。
  useState: (init: unknown) => [typeof init === "function" ? (init as () => unknown)() : init, () => {}],
  // useTrail 的 useCallback 在测试里直接返回原回调（无重渲染可言）。
  useCallback: (fn: unknown) => fn,
}));
vi.mock("../components/aim/AimArena", () => ({ useAim: () => host.aim }));

import { TrackingTest } from "../components/tests/TrackingTest";
import { CalibrationTest } from "../components/tests/CalibrationTest";
import { MicroAdjustmentTest } from "../components/tests/MicroAdjustmentTest";
import { FlickTest } from "../components/tests/FlickTest";
import { drawTarget } from "../components/aim/Target";
import { scenePlanFor } from "../lib/test-plan";

let now: number;
let active: ActiveTestApi;
let scene: Scene;
let cursor: { x: number; y: number };
let pause: ReturnType<typeof vi.fn<SceneAim["pause"]>>;

beforeEach(() => {
  now = 100;
  cursor = { x: 960, y: 540 };
  scene = { targets: [], trail: [] };
  pause = vi.fn<SceneAim["pause"]>(() => active.onReset?.());
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  host.aim = {
    getCursor: () => cursor,
    registerActive: (api: ActiveTestApi | null) => { if (api) active = api; },
    sceneRef: { current: scene },
    pause,
    resetScene: () => {
      scene.targets = [];
      scene.trail = [];
      scene.progress = undefined;
    },
  };
});
afterEach(() => vi.restoreAllMocks());

function frame(dt = 16, x = cursor.x, y = cursor.y, rawDx?: number, rawDy?: number) {
  now += dt;
  cursor = { x, y };
  const f: FrameData = { now, dt, x, y, dx: 0, dy: 0, w: 1920, h: 1080, dpr: 1, fps: 60 };
  if (rawDx !== undefined && rawDy !== undefined) {
    f.rawDx = rawDx;
    f.rawDy = rawDy;
  }
  active.onFrame(f, scene);
}

function click(x = cursor.x, y = cursor.y, time?: number) {
  if (!active.onPointerDown) throw new Error("Scene does not accept clicks");
  cursor = { x, y };
  active.onPointerDown(x, y, scene, time);
}

describe("tracking timing", () => {
  it("counts time outside the target even when the pointer returns before the next frame", () => {
    const plan = scenePlanFor("tracking-between-frames", 0);
    TrackingTest({ mode: "quick", plan, onComplete: vi.fn() });
    frame(0);
    const trajectory = [scene.targets[0]];
    for (let index = 1; index < 938; index++) {
      frame(16);
      trajectory.push(scene.targets[0]);
    }

    const measure = (excursions: boolean) => {
      const complete = vi.fn<(result: TrackingResult) => void>();
      TrackingTest({ mode: "quick", plan, onComplete: complete });
      frame(0, trajectory[0].x, trajectory[0].y);
      for (let index = 1; index <= trajectory.length; index++) {
        const previous = trajectory[index - 1];
        const next = trajectory[index] ?? previous;
        if (excursions && index < trajectory.length) {
          active.onPointerMove?.(previous.x + 100, previous.y, now + 4);
          active.onPointerMove?.(previous.x, previous.y, now + 12);
        }
        frame(16, next.x, next.y);
      }
      return complete.mock.calls[0][0];
    };

    const steady = measure(false);
    const returning = measure(true);
    expect(steady.coverage).toBeCloseTo(1, 7);
    expect(returning.coverage).toBeCloseTo(0.5, 2);
    expect(returning.velocityDiffRatio).toBeCloseTo(steady.velocityDiffRatio, 7);
    expect(returning.score).toBeLessThan(steady.score);
  });

  it.each([0, 1])("asks to retry when the cursor only varies by %s px", (jitter) => {
    const complete = vi.fn<(result: TrackingResult) => void>();
    TrackingTest({ mode: "quick", onComplete: complete });
    frame();
    for (let i = 0; i < 150; i++) frame(100, 960 + (i % 2) * jitter, 540);
    expect(complete).not.toHaveBeenCalled();
    expect(pause).toHaveBeenCalledExactlyOnceWith("tracking-idle");
    expect(scene.targets).toEqual([]);

    // The same scene can be retried with measured movement.
    frame(100, 960, 540);
    for (let i = 0; i < 150; i++) frame(100, 960 + i, 540);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].durationMs).toBe(15000);
  });

  it("mirrors the same trajectory without changing the movement speed for another candidate", () => {
    const positions = (candidate: number) => {
      TrackingTest({ mode: "quick", plan: scenePlanFor("matched-session", candidate), onComplete: vi.fn() });
      const points: { x: number; y: number }[] = [];
      for (let i = 0; i < 30; i++) {
        frame(100);
        points.push({ x: scene.targets[0].x, y: scene.targets[0].y });
      }
      return points;
    };
    const normal = positions(0);
    const mirrored = positions(1);
    const vertical = positions(2);
    for (let i = 0; i < normal.length; i++) {
      expect(normal[i].x + mirrored[i].x).toBeCloseTo(1920, 7);
      expect(normal[i].y).toBeCloseTo(mirrored[i].y, 7);
      expect(normal[i].x).toBeCloseTo(vertical[i].x, 7);
      expect(normal[i].y + vertical[i].y).toBeCloseTo(1080, 7);
    }
    active.onReset?.();
    frame(100);
    expect(scene.targets[0].x).toBeCloseTo(vertical[0].x, 7);
    expect(scene.targets[0].y).toBeCloseTo(vertical[0].y, 7);
  });

  it("starts on the first running frame, not when the ready screen mounts", () => {
    const complete = vi.fn<(result: TrackingResult) => void>();
    TrackingTest({ mode: "standard", onComplete: complete });
    now += 60000;
    frame();
    expect(complete).not.toHaveBeenCalled();
    for (let i = 0; i < 1250; i++) frame(16, 960 + (i % 200), 540);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].sampleCount).toBeGreaterThan(1200);
    expect(complete.mock.calls[0][0].durationMs).toBe(20000);
    frame();
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("restarts the tracking segment after pause without retaining old samples", () => {
    const complete = vi.fn<(result: TrackingResult) => void>();
    TrackingTest({ mode: "quick", onComplete: complete });
    for (let i = 0; i < 300; i++) frame();
    active.onReset?.();
    now += 60000;
    frame();
    expect(complete).not.toHaveBeenCalled();
    for (let i = 0; i < 938; i++) frame(16, 960 + (i % 200), 540);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].sampleCount).toBeLessThan(950);
    expect(complete.mock.calls[0][0].durationMs).toBe(15000);
  });
});

describe("calibration", () => {
  it("includes movement between the last frame and each click", () => {
    const complete = vi.fn<(result: CalibrationResult) => void>();
    CalibrationTest({ mode: "quick", onComplete: complete });
    now += 60000;
    for (let i = 0; i < 6; i++) {
      frame(16, 960, 540); // 生成目标
      frame(16, 1060, 540); // 首次移动：100px，反应 16ms
      frame(100, 1060, 540); // 移动后停留 100ms 再点击
      click(1080, 540);
    }
    expect(complete).toHaveBeenCalledTimes(1);
    const result = complete.mock.calls[0][0];
    expect(result.clicks).toBe(6);
    expect(result.durationMs).toBe(792);
    // 每目标：移动 120px（帧内 100px + 点击前 20px），纯移动时间 100ms；
    // 点击延迟 116ms（含 16ms 反应），速度只按纯移动时间算。
    expect(result.avgClickDelay).toBe(116);
    expect(result.avgMoveSpeed).toBeCloseTo(1200, 5);
    frame();
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("keeps the same move speed when only the reaction delay grows", () => {
    const measure = (reactionMs: number) => {
      const complete = vi.fn<(result: CalibrationResult) => void>();
      CalibrationTest({ mode: "quick", onComplete: complete });
      now += 60000;
      for (let i = 0; i < 6; i++) {
        frame(16, 960, 540); // 生成目标
        // 反应期内准星不动
        for (let waited = 0; waited < reactionMs; waited += 100) frame(100, 960, 540);
        frame(16, 1060, 540); // 首次移动
        frame(100, 1060, 540); // 移动后 100ms 点击
        click(1080, 540);
      }
      expect(complete).toHaveBeenCalledTimes(1);
      return complete.mock.calls[0][0];
    };

    const fast = measure(0);
    const slow = measure(500);
    // 同样的移动（120px / 100ms），反应从 16ms 拖到 516ms，速度不变；
    // 点击延迟如实变长，证明分母不再含反应时间。
    expect(fast.avgMoveSpeed).toBeCloseTo(1200, 5);
    expect(slow.avgMoveSpeed).toBeCloseTo(fast.avgMoveSpeed, 5);
    expect(slow.avgClickDelay).toBeCloseTo(616, 5);
    expect(slow.avgClickDelay).toBeGreaterThan(fast.avgClickDelay + 400);
  });

  it("records the first move from pointer events between frames", () => {
    const complete = vi.fn<(result: CalibrationResult) => void>();
    CalibrationTest({ mode: "quick", onComplete: complete });
    now += 60000;
    for (let i = 0; i < 6; i++) {
      frame(16, 960, 540);
      const spawn = now;
      // 帧之间先移动 100px（事件时间 spawn+50），再于 spawn+150 点击；
      // 帧采样看不到这次移动，速度仍按事件时间算。
      active.onPointerMove?.(1060, 540, spawn + 50);
      now = spawn + 150;
      click(1080, 540);
    }
    expect(complete).toHaveBeenCalledTimes(1);
    const result = complete.mock.calls[0][0];
    expect(result.avgClickDelay).toBe(150);
    expect(result.avgMoveSpeed).toBeCloseTo(1200, 5);
  });

  it("counts each raw increment once when events and the frame aggregate carry the same movement", () => {
    // Step 3：事件与帧聚合是同一批原始增量。9 counts 事件 + 同一批的
    // 9 counts 帧聚合若重复累计，16-count 阈值会在 spawn+16 就触发
    // （纯移动时间 34ms，速度约 294px/s）；去重后只在第二个 9 counts
    // 事件到达时触发（spawn+30，纯移动时间 20ms，速度 500px/s）。
    const complete = vi.fn<(result: CalibrationResult) => void>();
    CalibrationTest({ mode: "quick", onComplete: complete });
    now += 60000;
    for (let i = 0; i < 6; i++) {
      frame(16, 960, 540); // 生成目标
      const spawn = now;
      active.onPointerMove?.(965, 540, spawn + 10, 9, 0); // 9 counts，未过阈值
      frame(6, 965, 540, 9, 0); // 同一批增量的帧聚合：只应被算一次
      active.onPointerMove?.(970, 540, spawn + 30, 9, 0); // 累计 18 counts，首次移动
      now = spawn + 50;
      click(970, 540);
    }
    expect(complete).toHaveBeenCalledTimes(1);
    const result = complete.mock.calls[0][0];
    expect(result.avgClickDelay).toBe(50);
    // 每目标：移动 10px（帧内 5px + 点击前 5px），纯移动时间 20ms。
    expect(result.avgMoveSpeed).toBeCloseTo(500, 5);
  });

  it("excludes targets clicked without any detected movement from the speed baseline", () => {
    const complete = vi.fn<(result: CalibrationResult) => void>();
    CalibrationTest({ mode: "quick", onComplete: complete });
    now += 60000;
    for (let i = 0; i < 6; i++) {
      frame(16, 960, 540);
      click(960, 540);
    }
    expect(complete).toHaveBeenCalledTimes(1);
    const result = complete.mock.calls[0][0];
    expect(result.clicks).toBe(6);
    // 未移动就点击：没有可计的纯移动时间，速度记 0 而不是拿点击延迟充数。
    expect(result.avgMoveSpeed).toBe(0);
  });

  it("does not count paused wall-clock time toward the limit", () => {
    const complete = vi.fn<(result: CalibrationResult) => void>();
    CalibrationTest({ mode: "quick", onComplete: complete });
    frame();
    active.onReset?.();
    now += 60000;
    frame();
    expect(complete).not.toHaveBeenCalled();
    expect(scene.targets).toHaveLength(1);
  });

  it("asks to retry when calibration times out without a click", () => {
    const complete = vi.fn<(result: CalibrationResult) => void>();
    CalibrationTest({ mode: "quick", onComplete: complete });
    frame(0);
    for (let index = 0; index < 200; index++) frame(100, 960 + index, 540);

    expect(complete).not.toHaveBeenCalled();
    expect(pause).toHaveBeenCalledExactlyOnceWith("calibration-idle");
    expect(scene.targets).toEqual([]);

    for (let index = 0; index < 6; index++) {
      frame(0);
      frame(100, scene.targets[0].x, scene.targets[0].y);
      frame(100, scene.targets[0].x, scene.targets[0].y);
      click();
    }
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0]).toMatchObject({ clicks: 6, durationMs: 1200, hitRate: 1 });
  });

  it("uses completed attempts for speed after timing out on a later target", () => {
    const complete = vi.fn<(result: CalibrationResult) => void>();
    CalibrationTest({ mode: "quick", onComplete: complete });
    frame(0);
    frame(100, 1060, 540);
    frame(100, 1060, 540);
    click();
    for (let index = 0; index < 200; index++) frame(100, 1060 + index, 540);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0]).toMatchObject({
      clicks: 1, durationMs: 20000, avgMoveSpeed: 1000, avgClickDelay: 200,
    });
  });
});

describe("micro target completion", () => {
  it("uses the same event timing at different display rates", () => {
    const measure = (refreshMs: number) => {
      const complete = vi.fn<(result: MicroResult) => void>();
      MicroAdjustmentTest({ mode: "quick", onComplete: complete });
      for (let targetIndex = 0; targetIndex < 8; targetIndex++) {
        frame();
        const target = scene.targets[0];
        const spawn = now;
        const moves = [
          { time: spawn + 25, x: target.x + 4 },
          { time: spawn + 125, x: target.x },
        ];
        const limit = spawn + 330;
        while (now < limit) {
          const next = now + refreshMs;
          while (moves.length && moves[0].time <= next) {
            const move = moves.shift()!;
            cursor = { x: move.x, y: target.y };
            active.onPointerMove?.(cursor.x, cursor.y, move.time);
          }
          frame(refreshMs);
          if (!scene.targets.length) break;
        }
      }
      return complete.mock.calls[0][0];
    };

    const fast = measure(8);
    const slow = measure(80);
    for (const result of [fast, slow]) {
      expect(result.records[0]).toMatchObject({ completionTime: 275, holdMs: 250 });
      expect(result.avgHoldError).toBeCloseTo(1.6, 7);
    }
    expect(slow.score).toBeCloseTo(fast.score, 7);
  });

  it("restarts the hold when two movement events leave and reenter before the next frame", () => {
    MicroAdjustmentTest({ mode: "quick", onComplete: vi.fn() });
    frame();
    const target = scene.targets[0];
    active.onPointerMove?.(target.x, target.y, now + 8);
    frame(16, target.x, target.y);
    frame(224, target.x, target.y);
    active.onPointerMove?.(target.x + 12, target.y, now + 4);
    active.onPointerMove?.(target.x, target.y, now + 6);
    frame(50, target.x, target.y);
    expect(scene.hitMarks).toBeUndefined();
    frame(205, target.x, target.y);
    expect(scene.hitMarks).toBeUndefined();
    frame(1, target.x, target.y);
    expect(scene.hitMarks).toHaveLength(1);
  });

  it("finishes the hold at the deadline before applying a later exit event", () => {
    MicroAdjustmentTest({ mode: "quick", onComplete: vi.fn() });
    frame();
    const target = scene.targets[0];
    active.onPointerMove?.(target.x, target.y, now + 8);
    frame(240, target.x, target.y);
    active.onPointerMove?.(target.x + 12, target.y, now + 24);
    frame(40, target.x + 12, target.y);
    expect(scene.targets).toEqual([]);
    expect(scene.hitMarks).toHaveLength(1);
  });

  it("recognizes a completed hold before an exit measured by the next frame", () => {
    MicroAdjustmentTest({ mode: "quick", onComplete: vi.fn() });
    frame();
    const target = scene.targets[0];
    frame(16, target.x + 8, target.y);
    frame(240, target.x + 4, target.y);
    frame(40, target.x + 12, target.y);
    expect(scene.targets).toEqual([]);
    expect(scene.hitMarks).toHaveLength(1);
  });

  it("restarts the hold if the cursor leaves before the deadline", () => {
    MicroAdjustmentTest({ mode: "quick", onComplete: vi.fn() });
    frame();
    const target = scene.targets[0];
    frame(16, target.x + 8, target.y);
    frame(200, target.x + 4, target.y);
    frame(20, target.x + 12, target.y);
    frame(20, target.x + 8, target.y);
    frame(249, target.x + 8, target.y);
    expect(scene.hitMarks).toBeUndefined();
    frame(1, target.x + 8, target.y);
    expect(scene.hitMarks).toHaveLength(1);
  });

  it("keeps the planned distance after pausing and for the next candidate at an edge", () => {
    const plan = scenePlanFor("matched-micro", 0);
    MicroAdjustmentTest({ mode: "quick", plan, onComplete: vi.fn() });
    frame();
    const first = { ...scene.targets[0] };
    const distance = Math.hypot(first.x - cursor.x, first.y - cursor.y);
    active.onReset?.();
    frame();
    expect(scene.targets[0].x).toBe(first.x);
    expect(scene.targets[0].y).toBe(first.y);

    cursor = { x: 0, y: 1080 };
    MicroAdjustmentTest({ mode: "quick", plan: scenePlanFor("matched-micro", 1), onComplete: vi.fn() });
    frame();
    const next = scene.targets[0];
    expect(Math.hypot(next.x - cursor.x, next.y - cursor.y)).toBeCloseTo(distance, 7);
  });

  // Round 18：逐帧 / 时间加权采样已随旧进度迁移而删除，只保留事件采样。
  it("completes only once and clears the scene with event sampling", () => {
    const complete = vi.fn<(result: MicroResult) => void>();
    MicroAdjustmentTest({ mode: "quick", onComplete: complete });
    for (let i = 0; i < 8; i++) {
      frame();
      expect(scene.targets).toHaveLength(1);
      const target = scene.targets[0];
      frame(16, target.x, target.y);
      frame(251, target.x, target.y);
      expect(scene.targets).toEqual([]);
      expect(() => scene.targets.forEach((t) => drawTarget({} as CanvasRenderingContext2D, t, now))).not.toThrow();
    }
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].hits).toBe(8);
    const first = complete.mock.calls[0][0].records[0];
    expect(first.holdMs).toBeCloseTo(250, 7);
    frame();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(scene.targets).toEqual([]);
  });

  it("spawns around the cursor and clamps the target inside the canvas", () => {
    const complete = vi.fn<(result: MicroResult) => void>();
    MicroAdjustmentTest({ mode: "quick", onComplete: complete });
    // 准星贴近画布左上角：目标仍应落在边距内，且距准星 ≥45px
    cursor = { x: 60, y: 60 };
    frame();
    expect(scene.targets).toHaveLength(1);
    const t = scene.targets[0];
    const margin = 120;
    expect(t.x).toBeGreaterThanOrEqual(margin);
    expect(t.x).toBeLessThanOrEqual(1920 - margin);
    expect(t.y).toBeGreaterThanOrEqual(margin);
    expect(t.y).toBeLessThanOrEqual(1080 - margin);
    expect(Math.hypot(t.x - cursor.x, t.y - cursor.y)).toBeGreaterThanOrEqual(45);
  });
});

describe("flick target completion", () => {
  it("keeps the planned target distance when another candidate begins from a corner", () => {
    FlickTest({ mode: "quick", plan: scenePlanFor("matched-flick", 0), onComplete: vi.fn() });
    frame();
    const first = { ...scene.targets[0] };
    const distance = Math.hypot(first.x - cursor.x, first.y - cursor.y);
    active.onReset?.();
    frame();
    expect(scene.targets[0].x).toBe(first.x);
    expect(scene.targets[0].y).toBe(first.y);

    cursor = { x: 1920, y: 0 };
    FlickTest({ mode: "quick", plan: scenePlanFor("matched-flick", 1), onComplete: vi.fn() });
    frame();
    const next = scene.targets[0];
    expect(Math.hypot(next.x - cursor.x, next.y - cursor.y)).toBeCloseTo(distance, 7);
  });

  it("records movement and hits when clicks arrive before the next frame", () => {
    vi.mocked(Math.random).mockReturnValue(0.25);
    const complete = vi.fn<(result: FlickResult) => void>();
    FlickTest({ mode: "quick", onComplete: complete }); // 12 targets
    for (let i = 0; i < 12; i++) {
      frame(); // 生成目标
      const t = scene.targets[0];
      expect(t).toBeDefined();
      // 命中反馈标记应被写入场景，由绘制层消费
      now += 25;
      click(t.x, t.y);
      expect(scene.hitMarks).toHaveLength(1);
      expect(scene.hitMarks![0].hit).toBe(true);
      scene.hitMarks = [];
    }
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].hits).toBe(12);
    expect(complete.mock.calls[0][0].misses).toBe(0);
    const first = complete.mock.calls[0][0].records[0];
    expect(first.idealDistance).toBeGreaterThan(320);
    expect(first.totalMouseDistance).toBeCloseTo(first.idealDistance, 5);
    expect(first.reactionTime).toBe(25);
    frame();
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("records a miss when clicking outside the target radius", () => {
    const complete = vi.fn<(result: FlickResult) => void>();
    FlickTest({ mode: "quick", onComplete: complete });
    frame();
    const t = scene.targets[0];
    // 点击目标外 200px（远超半径 36）
    click(t.x + 200, t.y);
    expect(scene.hitMarks![0].hit).toBe(false);
    // 首个目标未命中 → 记录 1 miss，尚未完成（共 12 个）
    expect(complete).not.toHaveBeenCalled();
  });

  // Round 18：逐帧采样已随旧进度迁移而删除，只保留事件采样。
  // 事件采样会记录帧间往返的全部路径（过冲 + 多余距离），逐帧采样只看到
  // 每帧的静止位置（反应时间按帧计时、无过冲、无多余距离）。
  it("uses event sampling when the cursor returns before the next frame", () => {
    const complete = vi.fn<(result: FlickResult) => void>();
    FlickTest({ mode: "quick", plan: scenePlanFor("ordered-motion", 0), onComplete: complete });
    for (let index = 0; index < 12; index++) {
      frame();
      const target = scene.targets[0];
      const spawn = now;
      active.onPointerMove?.(target.x, target.y, spawn + 15);
      active.onPointerMove?.(target.x + 90, target.y, spawn + 21);
      active.onPointerMove?.(target.x, target.y, spawn + 24);
      now = spawn + 40;
      click(target.x, target.y, spawn + 25);
    }
    const first = complete.mock.calls[0][0].records[0];
    expect(first).toMatchObject({ hit: true, reactionTime: 15, timeToTarget: 25, overshoot: true, pathSampleCount: 3 });
    expect(first.totalMouseDistance).toBeCloseTo(first.idealDistance + 180, 5);
  });

  // Step 3：事件路径经 useActiveTest 转发原始增量。9 counts 事件 +
  // 同一批的 9 counts 帧聚合若重复累计，16-count 阈值会在 spawn+16
  // 就触发（reactionTime 16）；去重后只在第二个 9 counts 事件到达时
  // 触发（reactionTime 30）。事件每次只挪 5 虚拟像素，虚拟回退
  // （12px）也不会提前触发，测的就是原始增量路径本身。
  it("detects the first move from event raw counts without double-counting the frame aggregate", () => {
    vi.mocked(Math.random).mockReturnValue(0.25);
    const complete = vi.fn<(result: FlickResult) => void>();
    FlickTest({ mode: "quick", onComplete: complete }); // 12 targets
    for (let i = 0; i < 12; i++) {
      frame(16, 960, 540); // 生成目标，准星回到 (960, 540)
      const t = scene.targets[0];
      const spawn = now;
      active.onPointerMove?.(965, 540, spawn + 10, 9, 0); // 9 counts，未过阈值
      frame(6, 965, 540, 9, 0); // 同一批增量的帧聚合：只应被算一次
      active.onPointerMove?.(970, 540, spawn + 30, 9, 0); // 累计 18 counts，首次移动
      now = spawn + 60;
      click(t.x, t.y, spawn + 50);
      scene.hitMarks = [];
    }
    expect(complete).toHaveBeenCalledTimes(1);
    const first = complete.mock.calls[0][0].records[0];
    expect(first).toMatchObject({ hit: true, reactionTime: 30, timeToTarget: 50 });
  });

  it("falls back to the 12 virtual-px threshold when event samples carry no raw increments", () => {
    vi.mocked(Math.random).mockReturnValue(0.25);
    const complete = vi.fn<(result: FlickResult) => void>();
    FlickTest({ mode: "quick", onComplete: complete }); // 12 targets
    for (let i = 0; i < 12; i++) {
      frame(16, 960, 540); // 生成目标，准星回到 (960, 540)
      const t = scene.targets[0];
      const spawn = now;
      active.onPointerMove?.(975, 540, spawn + 10); // 15px，无原始增量 → 虚拟回退触发
      now = spawn + 40;
      click(t.x, t.y, spawn + 25);
      scene.hitMarks = [];
    }
    expect(complete).toHaveBeenCalledTimes(1);
    const first = complete.mock.calls[0][0].records[0];
    expect(first).toMatchObject({ hit: true, reactionTime: 10, timeToTarget: 25 });
  });

  it("does not classify ongoing back-and-forth movement as a stall", () => {
    const complete = vi.fn<(result: FlickResult) => void>();
    FlickTest({ mode: "quick", plan: scenePlanFor("moving-away-from-target", 0), onComplete: complete });
    for (let index = 0; index < 12; index++) {
      frame();
      const target = scene.targets[0];
      const x = (target.x + cursor.x) / 2;
      const y = (target.y + cursor.y) / 2;
      frame(16, x, y);
      for (let motion = 0; motion < 12; motion++) {
        active.onPointerMove?.(x + 6, y, now + 5);
        active.onPointerMove?.(x, y, now + 10);
        frame(16, x, y);
      }
      click(target.x, target.y);
    }
    expect(complete.mock.calls[0][0].records[0]).toMatchObject({ hit: true, undershoot: false });
  });
});
