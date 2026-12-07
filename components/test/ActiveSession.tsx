"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArenaScreen } from "@/components/test/ArenaScreen";
import { TopHud } from "@/components/test/TopHud";
import { ReadyOverlay } from "@/components/test/ReadyOverlay";
import { PauseOverlay } from "@/components/test/PauseOverlay";
import { TEST_LABELS } from "@/components/test/RoundProgress";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { FlickTest } from "@/components/tests/FlickTest";
import { TrackingTest } from "@/components/tests/TrackingTest";
import { MicroAdjustmentTest } from "@/components/tests/MicroAdjustmentTest";
import { CalibrationTest } from "@/components/tests/CalibrationTest";
import { configFor } from "@/components/tests/shared";
import { DebugPanel } from "@/components/DebugPanel";
import { ExportResultButton } from "@/components/results/ExportResultButton";
import { useSensitivitySession } from "@/hooks/useSensitivitySession";
import { TestRun } from "@/lib/test-run";
import { virtualSensitivityScale, virtualSensitivityScaleY, cmPer360, eDpi } from "@/lib/mouse-math";
import type { PlayerSettings } from "@/types";

const TEST_NAMES = ["FLICK TEST", "TRACKING TEST", "MICRO TEST"] as const;

export function ActiveSession({ settings, initialRun }: { settings: PlayerSettings; initialRun: TestRun | null }) {
  const router = useRouter();
  const [epoch, setEpoch] = useState(0);
  // Pending quit destination: set by the exit button / pause overlay, and
  // only navigated to after the in-app confirm dialog is confirmed.
  const [quitTarget, setQuitTarget] = useState<string | null>(null);
  const flow = useSensitivitySession(settings, initialRun);

  useEffect(() => {
    if (flow.state.stage === "finalizing" && flow.finalHistory) {
      router.push(`/results?id=${flow.finalHistory.id}`);
    }
  }, [flow.state.stage, flow.finalHistory, router]);

  const restartTest = useCallback(() => setEpoch((e) => e + 1), []);

  const quitDialog = (
    <ConfirmDialog
      open={quitTarget !== null}
      title="退出测试？"
      message={
        flow.progressSaved === true
          ? "已完成的项目会保留。返回后可以从这一项重新开始。确定退出？"
          : "最近的测试进度未保存，退出后需要重做。确定退出？"
      }
      confirmLabel="退出"
      onConfirm={() => {
        if (quitTarget) router.push(quitTarget);
        setQuitTarget(null);
      }}
      onCancel={() => setQuitTarget(null)}
    />
  );

  if (flow.state.stage === "calibration") {
    const skipCalibration = () => flow.finishCalibration(null);
    const calScale = virtualSensitivityScale(
      settings.baseSensitivity,
      settings.dpi,
      settings.screenWidth,
      settings.screenHeight
    );
    const calScaleY = virtualSensitivityScaleY(
      settings.baseSensitivity,
      settings.dpi,
      settings.screenWidth,
      settings.screenHeight
    );
    const baseEDpi = Math.round(eDpi(settings.dpi, settings.baseSensitivity));
    return (
      <>
        <ArenaScreen
          key={`cal-${epoch}`}
          multiplier={calScale}
          multiplierY={calScaleY}
          referenceWidth={settings.screenWidth}
          referenceHeight={settings.screenHeight}
          crosshairColor={settings.crosshairColor}
          beforeStart={flow.checkCurrentProgress}
          onQuit={() => setQuitTarget("/setup")}
        >
          <CalibrationTest mode={settings.mode} onComplete={flow.finishCalibration} />
          <TopHud
            title="CALIBRATION"
            subtitle={`模拟你当前灵敏度 ${settings.baseSensitivity.toFixed(3)} · eDPI ${baseEDpi}`}
            round="SPEED BASELINE"
            candidate={settings.baseSensitivity.toFixed(3)}
            eDpi={baseEDpi}
          />
          <ReadyOverlay
            title="CALIBRATION"
            description={`先熟悉虚拟准星：它现在按你的真实参数模拟 —— 灵敏度 ${settings.baseSensitivity.toFixed(3)} @ DPI ${settings.dpi}（eDPI ${baseEDpi}，约 ${cmPer360(settings.dpi, settings.baseSensitivity).toFixed(1)} cm/360°）。快速点击随机目标，建立移动与点击基线，不计入正式成绩。`}
            cta="开始校准（锁定鼠标）"
            onSkipCalibration={skipCalibration}
          />
          <PauseOverlay onRestart={restartTest} onQuit={() => setQuitTarget("/setup")} onSkipCalibration={skipCalibration} />
          <DebugPanel />
        </ArenaScreen>
        {quitDialog}
      </>
    );
  }

  if (flow.state.stage === "testing") {
    const s = flow.state;
    const candEDpi = Math.round(eDpi(settings.dpi, s.currentSensitivity));
    return (
      <>
        <ArenaScreen
          key={`${s.round}-${s.candidateIndex}-${s.testIndex}-${epoch}`}
          multiplier={s.multiplier}
          multiplierY={s.multiplierY}
          referenceWidth={settings.screenWidth}
          referenceHeight={settings.screenHeight}
          crosshairColor={settings.crosshairColor}
          beforeStart={flow.checkCurrentProgress}
          onQuit={() => setQuitTarget("/history")}
        >
          {s.testIndex === 0 && (
            <FlickTest
              mode={settings.mode}
              plan={s.plan}
              onComplete={flow.recordTestResult}
            />
          )}
          {s.testIndex === 1 && (
            <TrackingTest
              mode={settings.mode}
              plan={s.plan}
              onComplete={flow.recordTestResult}
            />
          )}
          {s.testIndex === 2 && (
            <MicroAdjustmentTest
              mode={settings.mode}
              plan={s.plan}
              onComplete={flow.recordTestResult}
            />
          )}
          <TopHud
            title={TEST_NAMES[s.testIndex]}
            subtitle={`第 ${s.round} 轮 · 候选 ${s.candidateIndex + 1}/${s.roundCandidates.length}`}
            round={TEST_LABELS[s.testIndex]}
            progressLabel={s.testIndex === 1 ? "跟枪时间" : "目标"}
            candidate={s.currentSensitivity.toFixed(3)}
            eDpi={candEDpi}
          />
          <ReadyOverlay
            title={TEST_NAMES[s.testIndex]}
            description={`候选灵敏度 ${s.currentSensitivity.toFixed(3)} · eDPI ${candEDpi} · 约 ${cmPer360(settings.dpi, s.currentSensitivity).toFixed(1)} cm/360°`}
            hint={testHint(s.testIndex, settings.mode)}
            position={s}
            cta="锁定鼠标并开始"
            progressSaved={flow.progressSaved}
          />
          <PauseOverlay onRestart={restartTest} onQuit={() => setQuitTarget("/history")} position={s} progressSaved={flow.progressSaved} />
          <DebugPanel />
        </ArenaScreen>
        {quitDialog}
      </>
    );
  }

  if (flow.state.stage === "conflict") {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="text-2xl font-bold">测试进度已变更</h1>
        <p role="alert" className="mt-4 text-dim">浏览器中保存的进度与本页不同。重新载入以查看最新状态。</p>
        <button className="btn-primary mt-6" onClick={() => window.location.reload()}>重新载入进度</button>
      </main>
    );
  }

  if (flow.state.stage === "error") {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="text-2xl font-bold">未获得有效推荐</h1>
        <p role="alert" className="mt-4 text-dim">{flow.error}</p>
        <button className="btn-primary mt-6" onClick={() => router.push("/setup")}>返回设置重新测试</button>
      </main>
    );
  }

  // finalizing
  return (
    <main className="flex min-h-[60vh] items-center justify-center">
      <div className="text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-line border-t-accent" />
        <p className="mt-4 text-sm text-dim">正在计算推荐结果…</p>
        {flow.storageSaved === false && flow.finalSnapshot ? (
          <div role="alert" className="panel mx-auto mt-6 max-w-sm border-warn/50 p-4 text-sm text-warn">
            结果未能保存到本地历史（浏览器存储可能已满或被禁用）。
            <div className="mt-3"><ExportResultButton snapshot={flow.finalSnapshot} /></div>
            <p className="mt-2 text-xs text-dim">刷新或关闭页面前请先导出。</p>
          </div>
        ) : null}
      </div>
    </main>
  );
}

function testHint(idx: number, mode: PlayerSettings["mode"]): string {
  const config = configFor(mode);
  if (idx === 0) return `共 ${config.flickTargets} 个目标。每次点击都会换目标，命中和未命中都计入成绩。`;
  if (idx === 1) return `跟随移动目标 ${config.trackingDurationMs / 1000} 秒，无需点击。`;
  return `共 ${config.microTargets} 个目标。将准星移入圈内并保持 ${config.microHoldMs / 1000} 秒。`;
}
