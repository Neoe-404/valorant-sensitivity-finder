/**
 * 测试通用配置与工具
 */

import { useCallback } from "react";
import type { TrailPoint } from "@/components/aim/AimArena";
import type { TestMode } from "@/types";
export { mulberry32 } from "@/lib/test-plan";

export const FLICK_RADIUS = 36;
export const TRACKING_RADIUS = 26;
export const MICRO_RADIUS = 8;
export const CAL_RADIUS = 46;

export const TEST_CONFIG = {
  standard: {
    flickTargets: 20,
    trackingDurationMs: 20000,
    microTargets: 12,
    microHoldMs: 400,
    calTargets: 8,
  },
  quick: {
    flickTargets: 12,
    trackingDurationMs: 15000,
    microTargets: 8,
    microHoldMs: 250,
    calTargets: 6,
  },
} as const;

export function configFor(mode: TestMode) {
  return TEST_CONFIG[mode];
}

/**
 * 反应判定：累计原始鼠标增量超过该值（counts）视为“开始移动”。
 * 16 counts ≈ 0.5mm @800DPI，远高于传感器噪声（1–2 counts），且与
 * 虚拟灵敏度倍率无关。旧的 12 虚拟像素阈值在低灵敏度下需要更多物理
 * 移动、在高灵敏度下更少，造成候选间的系统偏差。未提供原始增量时
 * （旧会话/单元测试）回退到 12 虚拟像素。
 * Flick 与 Calibration 共用同一判定（FlickTest.recordPath、
 * CalibrationTest.noteFirstMove），故阈值集中在此，勿各自改动。
 * Step 3：事件路径经 useActiveTest 转发原始增量后，两路都按 16 counts
 * 判定；事件与帧聚合是同一批增量（AimArena.advanceCursor 先按样本逐
 * 个调 onPointerMove，再把聚合放进帧数据），Flick 靠 sampleFrame 的
 * 位置守卫去重、Calibration 靠 eventRawSeen 标记去重，去重后有效阈值
 * 仍是恰好 16 个真实 counts，故阈值保持 16 不变（见 AB_WORK_LOG Step 3
 * 的新旧对照数字：旧事件路径 12 虚拟像素在 sens 0.2–1.6 下相当于
 * 46–5.7 counts，新路径统一为 16 counts）。
 */
export const REACTION_RAW_COUNT_THRESHOLD = 16;
export const REACTION_VIRTUAL_PX_THRESHOLD = 12;

/**
 * 修正判定速度阈值（px/s）：按每帧 px 判定会在 144Hz 下把同样速度算成
 * 2.4 倍的帧位移，修正计数随刷新率变化，故统一换算成 px/s。
 * 两值按场景移动尺度不同，不能统一：Flick 是大幅快速甩枪
 * （5 px/帧 @60Hz → 300 px/s），Micro 是小幅微调
 * （1.2 px/帧 @60Hz → 72 px/s）。
 */
export const FLICK_CORRECTION_SPEED_PX_PER_S = 300;
export const MICRO_CORRECTION_SPEED_PX_PER_S = 72;

/**
 * 修正判定反向因子：当前与上一采样速度向量的夹角余弦小于 -factor
 * 时视为明显反向。Flick 用 0.4（夹角 > ~114°），Micro 用 0.3
 * （夹角 > ~108°）：两值自最早版本起就按场景各自设定，未见统一的
 * 依据记录；统一任一值都会改变对应场景的修正计数，故保持不同，
 * 不静默统一。
 */
export const FLICK_CORRECTION_REVERSAL_FACTOR = 0.4;
export const MICRO_CORRECTION_REVERSAL_FACTOR = 0.3;

/**
 * 修正判定：当前与上一采样的速度都超过阈值，且移动方向明显反向。
 * Flick 与 Micro 共用同一判定逻辑，仅阈值不同（见上）。
 */
export function shouldCountCorrection(
  vx: number,
  vy: number,
  lastVx: number,
  lastVy: number,
  speedPxPerSec: number,
  lastSpeedPxPerSec: number,
  speedThresholdPxPerSec: number,
  reversalFactor: number,
): boolean {
  const spd = Math.hypot(vx, vy);
  return (
    speedPxPerSec > speedThresholdPxPerSec &&
    lastSpeedPxPerSec > speedThresholdPxPerSec &&
    vx * lastVx + vy * lastVy < -spd * Math.hypot(lastVx, lastVy) * reversalFactor
  );
}

/**
 * 轨迹保留点数（纯视觉，不影响计分）：约 1 秒 @60fps 的绘制历史。
 * Flick 与 Tracking 共用 60；Micro 目标始终在准星附近、移动幅度小，
 * 40 点已覆盖完整微调路径，统一成 60 会拉长绘制的轨迹，故保持不同。
 */
export const TRAIL_LIMIT = 60;
export const MICRO_TRAIL_LIMIT = 40;

/** 向轨迹追加一点并按上限裁剪旧点（原地修改，与原 push+splice 行为一致）。 */
export function pushTrail(trail: TrailPoint[], point: TrailPoint, limit: number): void {
  trail.push(point);
  if (trail.length > limit) trail.splice(0, trail.length - limit);
}

/**
 * 返回向场景轨迹追加点的稳定回调（上限固定为 limit），供 onFrame 使用：
 * const pushTrail = useTrail(TRAIL_LIMIT); pushTrail(scene, f.x, f.y, f.now);
 */
export function useTrail(limit: number): (scene: { trail: TrailPoint[] }, x: number, y: number, t: number) => void {
  return useCallback((scene: { trail: TrailPoint[] }, x: number, y: number, t: number) => {
    pushTrail(scene.trail, { x, y, t }, limit);
  }, [limit]);
}

/**
 * 注意：这里刻意没有 useTestState(initializer) 懒初始化 helper。
 * Round 14 尝试过两种实现，均与 Round 13 恢复的 hooks 规则冲突：
 * useState 懒初始化——immutability 规则不允许原地修改 state 返回值，
 * 而场景状态是每帧原地读写的 ref 型数据；useRef + null 守卫——refs
 * 规则不允许渲染期读取 ref.current。useRef({...}).current 每轮重建
 * 对象字面量只是一次无副作用的分配（Round 13 已把 Math.random() 种子
 * 移出字面量），语义无害，故保留原写法，不为此放宽规则或加 disable。
 */

export function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export interface SpawnOptions {
  w: number;
  h: number;
  fromX: number;
  fromY: number;
  minFromCursor: number;
  avoidX?: number;
  avoidY?: number;
  minFromAvoid?: number;
  rng: () => number;
}

/** 在画布内随机生成目标位置，尽量远离当前准星（有限尝试后宽松兜底） */
export function randomSpawnPoint(opts: SpawnOptions): { x: number; y: number } {
  const { w, h, fromX, fromY, minFromCursor, rng } = opts;
  const margin = Math.min(120, Math.max(50, Math.min(w, h) * 0.12));
  for (let i = 0; i < 40; i++) {
    const x = margin + rng() * (w - 2 * margin);
    const y = margin + rng() * (h - 2 * margin);
    if (dist(x, y, fromX, fromY) < minFromCursor) continue;
    if (opts.avoidX !== undefined && opts.avoidY !== undefined) {
      const minAvoid = opts.minFromAvoid ?? 150;
      if (dist(x, y, opts.avoidX, opts.avoidY) < minAvoid) continue;
    }
    return { x, y };
  }
  return { x: w * (0.5 + (opts.rng() - 0.5) * 0.5), y: h * (0.5 + (opts.rng() - 0.5) * 0.5) };
}
