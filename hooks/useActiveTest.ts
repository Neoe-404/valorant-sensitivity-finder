"use client";

import { useEffect, useRef } from "react";
import { useAim, type ActiveTestApi } from "@/components/aim/AimArena";

/**
 * 统一的测试场景注册逻辑：
 * 四个测试组件（Flick / Tracking / Micro / Calibration）原本各自重复
 * apiRef + registerActive 的样板。这里集中处理，组件只需提供每帧的
 * onFrame / onPointerMove / onPointerDown / onReset 回调。
 */
export function useActiveTest(api: ActiveTestApi): void {
  const { registerActive } = useAim();
  const apiRef = useRef(api);
  const acceptsClicks = api.onPointerDown !== undefined;
  const capturesPath = api.onPointerMove !== undefined;
  // 渲染期写 ref 会触发 react-hooks/refs；改为 effect 同步。回调只在
  // rAF / 指针事件里读取 apiRef.current，effect 一定先于它们执行。
  useEffect(() => {
    apiRef.current = api;
  });

  useEffect(() => {
    registerActive({
      onFrame: (f, scene) => apiRef.current.onFrame(f, scene),
      onPointerMove: capturesPath ? (x, y, time, rawDx, rawDy) => apiRef.current.onPointerMove?.(x, y, time, rawDx, rawDy) : undefined,
      onPointerDown: acceptsClicks ? (x, y, scene, time) => apiRef.current.onPointerDown?.(x, y, scene, time) : undefined,
      onReset: () => apiRef.current.onReset?.(),
    });
    return () => {
      registerActive(null);
    };
  }, [acceptsClicks, capturesPath, registerActive]);
}
