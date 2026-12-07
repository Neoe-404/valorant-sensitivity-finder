"use client";

import { useEffect, useRef, useState } from "react";
import { useAim, type FrameData, type Scene } from "@/components/aim/AimArena";
import {
  CAL_RADIUS,
  REACTION_RAW_COUNT_THRESHOLD,
  REACTION_VIRTUAL_PX_THRESHOLD,
  configFor,
  dist,
  mulberry32,
} from "./shared";
import { useActiveTest } from "@/hooks/useActiveTest";
import type { CalibrationResult, TestMode } from "@/types";
import type { SceneTarget } from "@/components/aim/Target";

interface CalibrationTestProps {
  mode: TestMode;
  onComplete: (result: CalibrationResult) => void;
}

const CALIBRATION_LIMIT_MS = 20_000;

/**
 * 首次移动判定见 shared.ts 的 REACTION_*（与 FlickTest 共用同一阈值）。
 * 事件采样与帧采样看到的是同一批原始增量（AimArena.advanceCursor
 * 先按样本逐个调 onPointerMove，再把聚合放进帧数据），故两路去重：
 * 事件收到原始增量后帧聚合不再累计（eventRawSeen），否则同一批增量
 * 会被算两次、16-count 阈值实际只剩约 8 counts。FlickTest 靠
 * sampleFrame 的位置守卫去重（事件已移动过的位置帧采样不再记），
 * 这里帧采样没有位置守卫，改用该标记。
 */

/**
 * 校准在 20 秒或达到模式规定的点击次数后结束，不计入正式得分。
 */
export function CalibrationTest({ mode, onComplete }: CalibrationTestProps) {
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
  const [rng] = useState(() => mulberry32(Math.floor(Math.random() * 1e9)));

  const s = useRef({
    rng,
    total: cfg.calTargets,
    target: null as SceneTarget | null,
    targetPos: null as { x: number; y: number } | null,
    spawnTime: 0,
    startX: 0,
    startY: 0,
    clickDelays: [] as number[],
    reachDistances: [] as number[],
    hits: 0,
    elapsedMs: 0,
    completedDistance: 0,
    /** 已点击目标的纯移动时间（首次移动 -> 点击）之和 ms */
    moveTimes: [] as number[],
    idCounter: 1,
    moveDist: 0,
    prevX: 0,
    prevY: 0,
    finished: false,
    /** 本目标首次出现明显移动的时间（0 表示尚未移动） */
    firstMoveTime: 0,
    /** 本目标累计原始鼠标增量（counts） */
    rawMoveDistance: 0,
    /**
     * 本目标是否已通过事件收到过原始增量。AimArena.advanceCursor
     * 先按样本逐个调 onPointerMove，再把同一批增量的聚合放进
     * f.rawDx/f.rawDy：事件已送过时帧聚合是重复计数，见 onFrame。
     */
    eventRawSeen: false,
  }).current;

  const noteFirstMove = (now: number, rawDx?: number, rawDy?: number, x?: number, y?: number) => {
    if (s.firstMoveTime || !s.targetPos) return;
    if (rawDx !== undefined && rawDy !== undefined) {
      s.rawMoveDistance += Math.hypot(rawDx, rawDy);
      if (s.rawMoveDistance > REACTION_RAW_COUNT_THRESHOLD) {
        s.firstMoveTime = Math.max(now, s.spawnTime);
      }
      return;
    }
    if (x !== undefined && y !== undefined && dist(x, y, s.startX, s.startY) > REACTION_VIRTUAL_PX_THRESHOLD) {
      s.firstMoveTime = Math.max(now, s.spawnTime);
    }
  };

  const spawnTarget = (f: FrameData, scene: Scene) => {
    const cur = aim.getCursor();
    const margin = Math.min(120, Math.max(50, Math.min(f.w, f.h) * 0.12));
    const pos = {
      x: margin + s.rng() * (f.w - 2 * margin),
      y: margin + s.rng() * (f.h - 2 * margin),
    };
    const id = s.idCounter++;
    const now = performance.now();
    s.target = { id, x: pos.x, y: pos.y, r: CAL_RADIUS, kind: "cal", born: now };
    s.targetPos = pos;
    s.spawnTime = now;
    s.startX = cur.x;
    s.startY = cur.y;
    s.moveDist = 0;
    s.prevX = cur.x;
    s.prevY = cur.y;
    s.firstMoveTime = 0;
    s.rawMoveDistance = 0;
    s.eventRawSeen = false;
    scene.targets = [s.target];
  };

  const finish = () => {
    const clicks = s.clickDelays.length;
    if (clicks === 0) {
      s.elapsedMs = 0;
      aim.pause("calibration-idle");
      return;
    }

    s.finished = true;
    const totalClickDelay = s.clickDelays.reduce((sum, delay) => sum + delay, 0);
    const totalMoveTime = s.moveTimes.reduce((sum, time) => sum + time, 0);
    onCompleteRef.current({
      durationMs: s.elapsedMs,
      clicks,
      // 平均移动速度 = 已点击目标的累计移动距离 / 累计纯移动时间（首次移动 -> 点击）。
      // 分母不再含目标出现 -> 首次移动的反应时间，故反应变慢不会拉低速度；
      // 未检测到首次移动的目标不进入分子分母（见 onPointerDown）。
      // 旧纪录没有逐目标首次移动时间，无法重算，只能按原定义解读（见 moveSpeedBasis）。
      moveSpeedBasis: "movement",
      avgMoveSpeed: (s.completedDistance * 1000) / Math.max(1, totalMoveTime),
      avgClickDelay: totalClickDelay / clicks,
      avgReachDistance: s.reachDistances.reduce((sum, distance) => sum + distance, 0) / clicks,
      hitRate: s.hits / clicks,
      timestamp: Date.now(),
    });
  };

  const onFrame = (f: FrameData, scene: Scene) => {
    if (s.finished) return;
    s.elapsedMs = Math.min(CALIBRATION_LIMIT_MS, s.elapsedMs + f.dt);
    if (s.elapsedMs === CALIBRATION_LIMIT_MS) {
      finish();
      return;
    }
    if (!s.target || !s.targetPos) {
      spawnTarget(f, scene);
      return;
    }
    // 首次移动判定（事件采样未覆盖时由帧采样补上，含原始增量与虚拟位移两路）。
    // 事件已送过原始增量时不再用帧聚合判定：帧聚合与事件样本是同一批
    // 增量（见 eventRawSeen），重复累计会把 16-count 阈值实际压到约
    // 8 counts；此时也不回退虚拟位移——虚拟 12px 随灵敏度变化，会把
    // 刚去掉的候选间偏差重新引进来。
    if (!s.eventRawSeen) noteFirstMove(f.now, f.rawDx, f.rawDy, f.x, f.y);
    // 累计移动距离（基准速度）
    const seg = dist(s.prevX, s.prevY, f.x, f.y);
    s.moveDist += seg;
    s.prevX = f.x;
    s.prevY = f.y;
    scene.progress = {
      done: s.clickDelays.length,
      total: s.total,
      label: `${s.clickDelays.length} / ${s.total}`,
    };
  };

  const onPointerMove = (x: number, y: number, time: number, rawDx?: number, rawDy?: number) => {
    if (s.finished || !s.target || !s.targetPos) return;
    // 事件收到原始增量即标记：同一帧的帧聚合是同一批增量的重复，
    // onFrame 不再用它判定（见 eventRawSeen 与 onFrame 注释）。
    if (rawDx !== undefined && rawDy !== undefined) s.eventRawSeen = true;
    // 帧之间的首次移动：事件时间比下一帧更准，与 FlickTest 同款判定。
    noteFirstMove(time, rawDx, rawDy, x, y);
  };

  const onPointerDown = (x: number, y: number, scene: Scene) => {
    if (s.finished || !s.target || !s.targetPos) return;
    const now = performance.now();
    const hit = dist(x, y, s.targetPos.x, s.targetPos.y) <= CAL_RADIUS;
    if (hit) s.hits++;
    s.clickDelays.push(now - s.spawnTime);
    s.reachDistances.push(dist(s.startX, s.startY, s.targetPos.x, s.targetPos.y));
    // 速度基线只用检测到首次移动的目标：首次移动 -> 点击才是纯移动时间。
    // 未检测到移动就点击的目标（如目标恰好生成在准星上）不进入速度基线，
    // 避免把反应时间混进移动速度。
    if (s.firstMoveTime) {
      s.moveTimes.push(now - s.firstMoveTime);
      s.completedDistance += s.moveDist + dist(s.prevX, s.prevY, x, y);
    }
    s.moveDist = 0;
    s.target = null;
    s.targetPos = null;
    scene.targets = [];
    if (s.clickDelays.length >= s.total) finish();
  };

  const onReset = () => {
    s.target = null;
    s.targetPos = null;
    s.moveDist = 0;
    s.firstMoveTime = 0;
    s.rawMoveDistance = 0;
    s.eventRawSeen = false;
    aim.resetScene();
  };

  useActiveTest({ onFrame, onPointerMove, onPointerDown, onReset });

  return null;
}
