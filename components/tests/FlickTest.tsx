"use client";

import { useEffect, useRef } from "react";
import { useAim, type FrameData, type Scene } from "@/components/aim/AimArena";
import { computeFlickScore } from "@/lib/scoring";
import { matchedSpawnPoint, type ScenePlan } from "@/lib/test-plan";
import {
  FLICK_CORRECTION_REVERSAL_FACTOR,
  FLICK_CORRECTION_SPEED_PX_PER_S,
  FLICK_RADIUS,
  REACTION_RAW_COUNT_THRESHOLD,
  REACTION_VIRTUAL_PX_THRESHOLD,
  TRAIL_LIMIT,
  configFor,
  dist,
  randomSpawnPoint,
  shouldCountCorrection,
  useTrail,
} from "./shared";
import { useActiveTest } from "@/hooks/useActiveTest";
import type { FlickResult, FlickTargetRecord, TestMode } from "@/types";
import type { SceneTarget } from "@/components/aim/Target";

interface FlickTestProps {
  mode: TestMode;
  plan?: ScenePlan;
  onComplete: (result: FlickResult) => void;
}

interface FlickState {
  rng: () => number;
  total: number;
  target: SceneTarget | null;
  rec: FlickTargetRecord | null;
  records: FlickTargetRecord[];
  elapsedMs: number;
  finished: boolean;
  idCounter: number;
  // 每目标临时量
  prevX: number;
  prevY: number;
  pathX: number;
  pathY: number;
  lastPathDistance: number;
  lastVx: number;
  lastVy: number;
  /** 上一帧移动速度（px/s，见 FLICK_CORRECTION_SPEED_PX_PER_S） */
  lastSpeedPxPerSec: number;
  /** 本目标累计原始鼠标增量（counts，见 REACTION_RAW_COUNT_THRESHOLD） */
  rawMoveDistance: number;
  stallStart: number;
  entered: boolean;
  lastTargetPos: { x: number; y: number } | null;
}

/**
 * Flick Test：20 个随机目标，记录每个目标的
 * 起点/命中点/路径/总距离/理想距离/反应/修正/过冲/欠冲。
 * 反应与修正阈值见 shared.ts（REACTION_* / FLICK_CORRECTION_*）。
 * 移动一律按指针事件采样（Round 18：旧的逐帧采样随 v1–v6 进度迁移删除），
 * 计分一律按全尝试（未命中计入成绩）。
 */
export function FlickTest({ mode, onComplete, plan }: FlickTestProps) {
  const aim = useAim();
  const cfg = configFor(mode);
  const onCompleteRef = useRef(onComplete);
  // 渲染期写 ref 会触发 react-hooks/refs；改为 effect 同步。回调只在
  // rAF / 指针事件里读取 onCompleteRef.current，effect 一定先于它们执行。
  useEffect(() => {
    onCompleteRef.current = onComplete;
  });

  const pushTrail = useTrail(TRAIL_LIMIT);

  const s = useRef<FlickState>({
    rng: Math.random,
    total: cfg.flickTargets,
    target: null,
    rec: null,
    records: [],
    elapsedMs: 0,
    finished: false,
    idCounter: 1,
    prevX: 0,
    prevY: 0,
    pathX: 0,
    pathY: 0,
    lastPathDistance: 0,
    lastVx: 0,
    lastVy: 0,
    lastSpeedPxPerSec: 0,
    rawMoveDistance: 0,
    stallStart: 0,
    entered: false,
    lastTargetPos: null,
  }).current;

  const spawnTarget = (f: FrameData, scene: Scene) => {
    const cur = aim.getCursor();
    const pos = plan ? matchedSpawnPoint({
      w: f.w, h: f.h, fromX: cur.x, fromY: cur.y,
      targetRadius: FLICK_RADIUS, targetIndex: s.records.length, kind: "flick", plan,
    }) : randomSpawnPoint({
      w: f.w,
      h: f.h,
      fromX: cur.x,
      fromY: cur.y,
      minFromCursor: Math.min(Math.max(f.w, f.h) * 0.25, 320),
      avoidX: s.lastTargetPos?.x,
      avoidY: s.lastTargetPos?.y,
      rng: s.rng,
    });
    const id = s.idCounter++;
    const now = performance.now();
    const target: SceneTarget = { id, x: pos.x, y: pos.y, r: FLICK_RADIUS, kind: "flick", born: now };
    s.target = target;
    s.rec = {
      targetId: id,
      targetX: pos.x,
      targetY: pos.y,
      targetRadius: FLICK_RADIUS,
      startX: cur.x,
      startY: cur.y,
      spawnTime: now,
      firstMoveTime: 0,
      hitTime: 0,
      hitX: 0,
      hitY: 0,
      hit: false,
      pathSampleCount: 0,
      totalMouseDistance: 0,
      idealDistance: dist(cur.x, cur.y, pos.x, pos.y),
      correctionCount: 0,
      overshoot: false,
      overshootDistance: 0,
      undershoot: false,
      reactionTime: 0,
      timeToTarget: 0,
    };
    s.prevX = cur.x;
    s.prevY = cur.y;
    s.pathX = cur.x;
    s.pathY = cur.y;
    s.lastPathDistance = 0;
    s.lastVx = 0;
    s.lastVy = 0;
    s.lastSpeedPxPerSec = 0;
    s.rawMoveDistance = 0;
    s.stallStart = 0;
    s.entered = false;
    s.lastTargetPos = { x: pos.x, y: pos.y };
    scene.targets = [target];
  };

  const recordPath = (x: number, y: number, now: number, target: SceneTarget, rec: FlickTargetRecord, raw?: { dx: number; dy: number }) => {
    rec.totalMouseDistance += dist(x, y, s.pathX, s.pathY);
    rec.pathSampleCount++;

    // 反应时间：累计原始鼠标增量超过阈值视为“开始移动”，与虚拟倍率无关；
    // 未提供原始增量时回退到旧的虚拟位移阈值（见 REACTION_RAW_COUNT_THRESHOLD）。
    if (!rec.firstMoveTime) {
      if (raw) {
        s.rawMoveDistance += Math.hypot(raw.dx, raw.dy);
        if (s.rawMoveDistance > REACTION_RAW_COUNT_THRESHOLD) {
          rec.firstMoveTime = Math.max(now, rec.spawnTime);
        }
      } else if (rec.totalMouseDistance > REACTION_VIRTUAL_PX_THRESHOLD) {
        rec.firstMoveTime = Math.max(now, rec.spawnTime);
      }
    }

    // 过冲可以发生在两次绘制之间，逐个检查已经采集的位置。
    const dToT = dist(x, y, target.x, target.y);
    if (dToT <= target.r) s.entered = true;
    if (s.entered && dToT > target.r * 1.6) {
      rec.overshoot = true;
      rec.overshootDistance = Math.max(rec.overshootDistance, dToT - target.r);
    }
    s.pathX = x;
    s.pathY = y;
  };

  const onPointerMove = (x: number, y: number, time: number, rawDx?: number, rawDy?: number) => {
    if (s.target && s.rec && (x !== s.pathX || y !== s.pathY)) {
      recordPath(x, y, time, s.target, s.rec,
        rawDx !== undefined && rawDy !== undefined ? { dx: rawDx, dy: rawDy } : undefined);
    }
  };

  const sampleFrame = (x: number, y: number, now: number, target: SceneTarget, rec: FlickTargetRecord, dtMs = 16.7, raw?: { dx: number; dy: number }) => {
    // 位置守卫同时是原始增量的去重：事件路径已把本帧样本的位移记进
    // recordPath（并更新了 pathX/pathY），帧聚合 raw 是同一批增量，
    // 位置未变时跳过，避免同一批增量被算两次（见 shared.ts Step 3）。
    if (x !== s.pathX || y !== s.pathY) {
      recordPath(x, y, now, target, rec, raw);
    }
    const vx = x - s.prevX;
    const vy = y - s.prevY;
    const spd = Math.hypot(vx, vy);
    // 速度按 px/s 计：spd 是每帧位移，除以帧间隔换算，避免 144Hz 下
    // 同样速度被算成 60Hz 的 2.4 倍。方向判定用的点积与帧率无关，仍用每帧向量。
    const speedPxPerSec = spd / Math.max(dtMs, 1) * 1000;
    const movement = rec.totalMouseDistance - s.lastPathDistance;
    s.lastPathDistance = rec.totalMouseDistance;

    // 修正计数：明显反向（判定见 shared.ts shouldCountCorrection）
    if (shouldCountCorrection(vx, vy, s.lastVx, s.lastVy, speedPxPerSec, s.lastSpeedPxPerSec, FLICK_CORRECTION_SPEED_PX_PER_S, FLICK_CORRECTION_REVERSAL_FACTOR)) {
      rec.correctionCount++;
    }

    const dToT = dist(x, y, target.x, target.y);

    // 欠冲：明显停滞在目标半径之外 (>120ms)，之后需要再次移动
    if (movement < 0.05 && dToT > target.r * 1.4) {
      if (!s.stallStart) s.stallStart = now;
      if (now - s.stallStart > 120 && rec.totalMouseDistance > rec.idealDistance * 0.35 && !rec.undershoot) {
        rec.undershoot = true;
        rec.correctionCount++;
      }
    } else {
      s.stallStart = 0;
    }

    s.prevX = x;
    s.prevY = y;
    s.lastVx = vx;
    s.lastVy = vy;
    s.lastSpeedPxPerSec = speedPxPerSec;
  };

  const onFrame = (f: FrameData, scene: Scene) => {
    if (s.finished) return;
    s.elapsedMs += f.dt;
    if (!s.target || !s.rec) {
      spawnTarget(f, scene);
      return;
    }
    sampleFrame(f.x, f.y, f.now, s.target, s.rec, f.dt,
      f.rawDx !== undefined && f.rawDy !== undefined ? { dx: f.rawDx, dy: f.rawDy } : undefined);

    pushTrail(scene, f.x, f.y, f.now);
    scene.progress = {
      done: s.records.length,
      total: s.total,
      label: `${s.records.length} / ${s.total}`,
    };
  };

  const onPointerDown = (x: number, y: number, scene: Scene, time?: number) => {
    const rec = s.rec;
    if (s.finished || !rec || !s.target) return;
    const feedbackAt = performance.now();
    const now = Math.max(time ?? feedbackAt, rec.firstMoveTime, rec.spawnTime);
    if (x !== s.prevX || y !== s.prevY || x !== s.pathX || y !== s.pathY) sampleFrame(x, y, now, s.target, rec);
    rec.hit = dist(x, y, s.target.x, s.target.y) <= s.target.r;
    rec.hitTime = now;
    rec.hitX = x;
    rec.hitY = y;
    rec.reactionTime = rec.firstMoveTime ? rec.firstMoveTime - rec.spawnTime : 0;
    rec.timeToTarget = rec.hitTime - rec.spawnTime;
    rec.correctionCount = Math.min(8, rec.correctionCount);
    // 命中/未命中视觉反馈：在点击处画一个短暂淡出的标记
    if (!scene.hitMarks) scene.hitMarks = [];
    scene.hitMarks.push({ x, y, t: feedbackAt, hit: rec.hit });
    s.records.push({ ...rec });
    s.target = null;
    s.rec = null;
    scene.targets = [];

    if (s.records.length >= s.total) {
      s.finished = true;
      const result = computeFlickScore({
        records: s.records,
        targetRadius: FLICK_RADIUS,
        durationMs: s.elapsedMs,
      });
      onCompleteRef.current(result);
    }
  };

  const onReset = () => {
    // 暂停恢复：丢弃当前目标的未完成数据，重新生成
    s.target = null;
    s.rec = null;
    s.stallStart = 0;
    aim.resetScene();
  };

  useActiveTest({ onFrame, onPointerMove, onPointerDown, onReset });

  return null;
}
