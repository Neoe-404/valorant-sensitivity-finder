import { describe, expect, it } from "vitest";
import {
  FLICK_CORRECTION_REVERSAL_FACTOR,
  FLICK_CORRECTION_SPEED_PX_PER_S,
  MICRO_CORRECTION_REVERSAL_FACTOR,
  MICRO_CORRECTION_SPEED_PX_PER_S,
  MICRO_TRAIL_LIMIT,
  REACTION_RAW_COUNT_THRESHOLD,
  REACTION_VIRTUAL_PX_THRESHOLD,
  TRAIL_LIMIT,
  pushTrail,
  shouldCountCorrection,
} from "../components/tests/shared";
import type { TrailPoint } from "../components/aim/AimArena";

function trailOf(count: number): TrailPoint[] {
  return Array.from({ length: count }, (_, i) => ({ x: i, y: i, t: i }));
}

describe("pushTrail", () => {
  it("caps the trail at the limit and drops the oldest points", () => {
    const trail = trailOf(60);
    pushTrail(trail, { x: 60, y: 60, t: 60 }, TRAIL_LIMIT);
    expect(trail).toHaveLength(60);
    expect(trail[0].t).toBe(1);
    expect(trail.at(-1)?.t).toBe(60);
  });

  it("keeps every point while under the limit", () => {
    const trail = trailOf(39);
    pushTrail(trail, { x: 39, y: 39, t: 39 }, TRAIL_LIMIT);
    expect(trail).toHaveLength(40);
    expect(trail[0].t).toBe(0);
  });

  it("caps the micro trail at 40, not the shared 60", () => {
    const trail = trailOf(40);
    pushTrail(trail, { x: 40, y: 40, t: 40 }, MICRO_TRAIL_LIMIT);
    expect(trail).toHaveLength(40);
    expect(trail[0].t).toBe(1);
    expect(trail.at(-1)?.t).toBe(40);
  });
});

describe("shouldCountCorrection", () => {
  // 当前速度 (400, 0) px/s、上一采样同样 400 px/s；只改上一采样的方向。
  const check = (lastVx: number, lastVy: number, speed = 400, lastSpeed = 400, threshold = 300, factor = 0.4) =>
    shouldCountCorrection(400, 0, lastVx, lastVy, speed, lastSpeed, threshold, factor);

  it("counts a clear reversal above the speed threshold", () => {
    expect(check(-400, 0)).toBe(true);
  });

  it("ignores movement in the same direction", () => {
    expect(check(400, 0)).toBe(false);
  });

  it("ignores a perpendicular turn (not a reversal)", () => {
    expect(check(0, 400)).toBe(false);
  });

  it("ignores a reversal when either sample is at or below the speed threshold", () => {
    expect(check(-400, 0, 300)).toBe(false); // 当前速度恰为阈值：严格大于才算
    expect(check(-400, 0, 299)).toBe(false);
    expect(check(-400, 0, 400, 300)).toBe(false); // 上一采样恰为阈值
    expect(check(-400, 0, 400, 299)).toBe(false);
  });

  it("keeps the flick and micro reversal factors different", () => {
    // 上一采样方向与当前夹角余弦为 -0.35：介于两个因子之间。
    const lastVy = 400 * Math.sqrt(1 - 0.35 ** 2);
    expect(FLICK_CORRECTION_REVERSAL_FACTOR).toBe(0.4);
    expect(MICRO_CORRECTION_REVERSAL_FACTOR).toBe(0.3);
    expect(check(-140, lastVy, 400, 400, FLICK_CORRECTION_SPEED_PX_PER_S, FLICK_CORRECTION_REVERSAL_FACTOR)).toBe(false);
    expect(check(-140, lastVy, 400, 400, MICRO_CORRECTION_SPEED_PX_PER_S, MICRO_CORRECTION_REVERSAL_FACTOR)).toBe(true);
  });
});

describe("shared scene thresholds", () => {
  it("pins the values the scenes were verified against", () => {
    // 统一阈值会改变计分/轨迹：改动任一值都必须是有意的，并同步更新测试。
    expect(REACTION_RAW_COUNT_THRESHOLD).toBe(16);
    expect(REACTION_VIRTUAL_PX_THRESHOLD).toBe(12);
    expect(FLICK_CORRECTION_SPEED_PX_PER_S).toBe(300);
    expect(MICRO_CORRECTION_SPEED_PX_PER_S).toBe(72);
    expect(TRAIL_LIMIT).toBe(60);
    expect(MICRO_TRAIL_LIMIT).toBe(40);
  });
});
