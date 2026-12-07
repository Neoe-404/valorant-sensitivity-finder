"use client";

import { useEffect, useRef, useState } from "react";
import { useAim, type FrameData, type Scene } from "@/components/aim/AimArena";
import { computeMicroScore } from "@/lib/scoring";
import { clamp } from "@/lib/statistics";
import { matchedSpawnPoint, type ScenePlan } from "@/lib/test-plan";
import {
  MICRO_CORRECTION_REVERSAL_FACTOR,
  MICRO_CORRECTION_SPEED_PX_PER_S,
  MICRO_RADIUS,
  MICRO_TRAIL_LIMIT,
  configFor,
  dist,
  mulberry32,
  shouldCountCorrection,
  useTrail,
} from "./shared";
import { useActiveTest } from "@/hooks/useActiveTest";
import type { MicroResult, MicroTargetRecord, TestMode } from "@/types";
import type { SceneTarget } from "@/components/aim/Target";

interface MicroAdjustmentTestProps {
  mode: TestMode;
  plan?: ScenePlan;
  onComplete: (result: MicroResult) => void;
}

function randomMicroPosition(f: FrameData, cursor: { x: number; y: number }, rng: () => number) {
  const angle = rng() * Math.PI * 2;
  const radius = 90 + rng() * 100;
  const margin = Math.min(120, Math.max(50, Math.min(f.w, f.h) * 0.12));
  let x = clamp(cursor.x + Math.cos(angle) * radius, margin, f.w - margin);
  let y = clamp(cursor.y + Math.sin(angle) * radius, margin, f.h - margin);
  if (dist(cursor.x, cursor.y, x, y) < 45) {
    const alternateAngle = angle + Math.PI / 1.6;
    x = clamp(cursor.x + Math.cos(alternateAngle) * radius, margin, f.w - margin);
    y = clamp(cursor.y + Math.sin(alternateAngle) * radius, margin, f.h - margin);
  }
  return { x, y };
}

/**
 * Micro Adjustment Test：
 * 小目标出现在准星附近；需要“进入半径并稳定 hold 一小段时间”才算命中，
 * 用于检测微调精度与稳定性（而非大范围 Flick）。
 * Hold 与修正一律按指针事件采样（Round 18：旧的逐帧采样与时间加权采样
 * 随 v1–v7 进度的迁移而删除）。
 */
export function MicroAdjustmentTest({ mode, onComplete, plan }: MicroAdjustmentTestProps) {
  const aim = useAim();
  const cfg = configFor(mode);
  const onCompleteRef = useRef(onComplete);
  // 渲染期写 ref 会触发 react-hooks/refs；改为 effect 同步。回调只在
  // rAF / 指针事件里读取 onCompleteRef.current，effect 一定先于它们执行。
  useEffect(() => {
    onCompleteRef.current = onComplete;
  });

  // 随机种子只在挂载时生成一次：useState 懒初始化是 purity 规则接受的
  // 位置，useRef 对象字面量里直接调 Math.random() 则不允许。
  const [rng] = useState(() => mulberry32(plan?.seed ?? Math.floor(Math.random() * 1e9)));

  const pushTrail = useTrail(MICRO_TRAIL_LIMIT);

  const s = useRef({
    rng,
    total: cfg.microTargets,
    holdMs: cfg.microHoldMs,
    target: null as SceneTarget | null,
    rec: null as MicroTargetRecord | null,
    records: [] as MicroTargetRecord[],
    elapsedMs: 0,
    finished: false,
    idCounter: 1,
    // hold 状态
    holding: false,
    holdStart: 0,
    holdErrSum: 0,
    holdMax: 0,
    completedAt: null as number | null,
    previousTime: 0,
    previousError: 0,
    prevX: 0,
    prevY: 0,
    lastVx: 0,
    lastVy: 0,
    /** 上一次修正采样的速度（px/s）与时间（ms），见 MICRO_CORRECTION_SPEED_PX_PER_S */
    lastSpeedPxPerSec: 0,
    lastCorrectionTime: 0,
  }).current;

  const spawnTarget = (f: FrameData) => {
    const cur = aim.getCursor();
    const position = plan ? matchedSpawnPoint({
      w: f.w, h: f.h, fromX: cur.x, fromY: cur.y,
      targetRadius: MICRO_RADIUS, targetIndex: s.records.length, kind: "micro", plan,
    }) : randomMicroPosition(f, cur, s.rng);
    const id = s.idCounter++;
    const now = f.now;
    s.target = { id, ...position, r: MICRO_RADIUS, kind: "micro", born: now };
    s.rec = {
      targetId: id,
      targetX: position.x,
      targetY: position.y,
      targetRadius: MICRO_RADIUS,
      spawnTime: now,
      hitTime: 0,
      holdStartTime: 0,
      avgHoldError: 0,
      maxHoldError: 0,
      corrections: 0,
      holdMs: 0,
      completionTime: 0,
    };
    s.holding = false;
    s.completedAt = null;
    s.previousTime = f.now;
    s.previousError = dist(cur.x, cur.y, position.x, position.y);
    s.prevX = cur.x;
    s.prevY = cur.y;
    s.lastVx = 0;
    s.lastVy = 0;
    s.lastSpeedPxPerSec = 0;
    s.lastCorrectionTime = 0;
  };

  const startHold = (time: number) => {
    s.holding = true;
    s.holdStart = time;
    s.holdErrSum = 0;
    s.holdMax = 0;
  };

  const sampleCorrection = (x: number, y: number, rec: MicroTargetRecord, nowMs: number, dtMs = 16.7, motionFraction = 1) => {
    const vx = (x - s.prevX) * motionFraction;
    const vy = (y - s.prevY) * motionFraction;
    const spd = Math.hypot(vx, vy);
    // 速度按 px/s 计：位移除以实际经过的时间（部分帧按 motionFraction
    // 折算），避免 144Hz 下同样速度被算成 60Hz 的 2.4 倍。
    const effectiveDtMs = Math.max(dtMs * (motionFraction > 0 ? motionFraction : 1), 1);
    const speedPxPerSec = spd / effectiveDtMs * 1000;
    // 修正计数：明显反向（判定见 shared.ts shouldCountCorrection）
    if (shouldCountCorrection(vx, vy, s.lastVx, s.lastVy, speedPxPerSec, s.lastSpeedPxPerSec, MICRO_CORRECTION_SPEED_PX_PER_S, MICRO_CORRECTION_REVERSAL_FACTOR)) {
      rec.corrections++;
    }
    s.prevX = x;
    s.prevY = y;
    s.lastVx = vx;
    s.lastVy = vy;
    s.lastSpeedPxPerSec = speedPxPerSec;
    s.lastCorrectionTime = nowMs;
  };

  const sampleEvent = (x: number, y: number, time: number): number | null => {
    if (!s.target || !s.rec || s.completedAt !== null) return s.completedAt;
    // 准星在输入事件之间保持在最近一次测得的位置。先计入这段时间，再应用新位置。
    const at = Math.max(s.previousTime, time);
    if (s.holding) {
      const deadline = s.holdStart + s.holdMs;
      const end = Math.min(at, deadline);
      s.holdErrSum += s.previousError * (end - s.previousTime);
      if (end >= deadline) {
        s.completedAt = deadline;
        return deadline;
      }
    }

    const moved = x !== s.prevX || y !== s.prevY;
    if (moved) sampleCorrection(x, y, s.rec, at, s.lastCorrectionTime ? at - s.lastCorrectionTime : 16.7);
    const error = moved ? dist(x, y, s.target.x, s.target.y) : s.previousError;
    if (error <= s.target.r) {
      if (!s.holding) startHold(at);
      s.holdMax = Math.max(s.holdMax, error);
    } else if (s.holding) {
      s.holding = false;
      s.rec.corrections++;
    }
    s.previousTime = at;
    s.previousError = error;
    return null;
  };

  const onFrame = (f: FrameData, scene: Scene) => {
    if (s.finished) return;
    s.elapsedMs += f.dt;
    if (!s.target || !s.rec) {
      spawnTarget(f);
      if (s.target) scene.targets = [s.target];
      return;
    }
    const hitTime = sampleEvent(f.x, f.y, f.now);
    if (hitTime !== null) {
      hit(hitTime, f.now, scene);
      scene.targets = [];
      return;
    }
    scene.targets = [s.target];
    pushTrail(scene, f.x, f.y, f.now);
    scene.progress = {
      done: s.records.length,
      total: s.total,
      label: `${s.records.length} / ${s.total}`,
    };
  };

  const hit = (hitTime: number, frameTime: number, scene: Scene) => {
    const rec = s.rec!;
    rec.hitTime = hitTime;
    rec.holdStartTime = s.holdStart;
    rec.holdMs = hitTime - s.holdStart;
    rec.avgHoldError = s.holdErrSum / rec.holdMs;
    rec.maxHoldError = s.holdMax;
    rec.completionTime = hitTime - rec.spawnTime;
    rec.corrections = Math.min(8, rec.corrections);
    s.records.push({ ...rec });
    // 命中反馈：目标处短暂淡出的绿色标记
    if (!scene.hitMarks) scene.hitMarks = [];
    scene.hitMarks.push({ x: rec.targetX, y: rec.targetY, t: frameTime, hit: true });
    s.target = null;
    s.rec = null;

    if (s.records.length >= s.total) {
      s.finished = true;
      const result = computeMicroScore({
        records: s.records,
        targetRadius: MICRO_RADIUS,
        durationMs: s.elapsedMs,
      });
      onCompleteRef.current(result);
    }
  };

  const onReset = () => {
    s.target = null;
    s.rec = null;
    s.holding = false;
    s.completedAt = null;
    aim.resetScene();
  };

  useActiveTest({ onFrame, onPointerMove: sampleEvent, onReset });

  return null;
}
