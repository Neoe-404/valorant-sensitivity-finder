"use client";

import { useCallback, useState } from "react";
import { ABTestRun, type ABTestPositionProgress } from "@/lib/ab-test-run";
import { saveABVerification } from "@/lib/storage";
import type { SceneResult } from "@/lib/test-run";
import type { ABVerification, SessionSnapshot } from "@/types";

type ABSessionState =
  | ({ stage: "testing" } & ABTestPositionProgress)
  | { stage: "done" }
  | { stage: "error"; message: string };

function stateFor(run: ABTestRun): ABSessionState {
  const position = run.position;
  return position ? { stage: "testing", ...position } : { stage: "done" };
}

/**
 * 盲测 A/B 复测会话：12 项（2 轮 × 2 臂 × 3 项），进度只在内存里。
 * 完成后把 ABVerification 写入该次结果的历史记录；写入失败时把结论
 * 留在内存里，由界面当场展示，不静默丢失。
 *
 * 屏幕尺寸取当前窗口：快照里不存屏幕尺寸，而 A/B 对照只要求两臂在
 * 同一次复测内用同一基准——当前窗口正是用户实际测试的尺寸。
 */
export function useABVerificationSession(snapshot: SessionSnapshot) {
  const [run] = useState(() => {
    const screenWidth = typeof window === "undefined" ? 1920 : window.innerWidth;
    const screenHeight = typeof window === "undefined" ? 1080 : window.innerHeight;
    return new ABTestRun(
      snapshot.id,
      {
        dpi: snapshot.settings.dpi,
        baseSensitivity: snapshot.settings.baseSensitivity,
        mode: snapshot.settings.mode,
        screenWidth,
        screenHeight,
      },
      snapshot.settings.baseSensitivity,
      snapshot.recommendation.sensitivity,
    );
  });
  const [state, setState] = useState<ABSessionState>(() => stateFor(run));
  const [verification, setVerification] = useState<ABVerification | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  const recordTestResult = useCallback(
    (result: SceneResult) => {
      if (state.stage !== "testing" || !run.recordResult(result)) return;
      const next = stateFor(run);
      if (next.stage === "done") {
        const done = run.result();
        if (!done) {
          setState({ stage: "error", message: "盲测结果不完整，请重新开始复测。" });
          return;
        }
        setVerification(done);
        setSaveFailed(!saveABVerification(snapshot.id, done));
      }
      setState(next);
    },
    [run, snapshot.id, state.stage],
  );

  return { state, recordTestResult, verification, saveFailed };
}
