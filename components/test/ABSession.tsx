"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArenaScreen } from "@/components/test/ArenaScreen";
import { TopHud } from "@/components/test/TopHud";
import { ReadyOverlay } from "@/components/test/ReadyOverlay";
import { PauseOverlay } from "@/components/test/PauseOverlay";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { FlickTest } from "@/components/tests/FlickTest";
import { TrackingTest } from "@/components/tests/TrackingTest";
import { MicroAdjustmentTest } from "@/components/tests/MicroAdjustmentTest";
import { useABVerificationSession } from "@/hooks/useABVerificationSession";
import { AB_VERDICT_LABELS } from "@/lib/ab-verification";
import { loadSettings } from "@/lib/storage";
import { DEFAULT_SETTINGS, type SessionSnapshot } from "@/types";

const TEST_NAMES = ["FLICK TEST", "TRACKING TEST", "MICRO TEST"] as const;

/**
 * 盲测 A/B 复测界面。
 *
 * 盲测保证：界面上只出现“方案 A / 方案 B”，不显示任何一方的灵敏度、
 * eDPI 或 cm/360° 数值；两臂的对应关系只存在于内存里的 ABTestRun，
 * 测试完成前不进入任何渲染内容。ReadyOverlay 的文案同样不透露数字。
 */
export function ABSession({ snapshot }: { snapshot: SessionSnapshot }) {
  const router = useRouter();
  const [epoch, setEpoch] = useState(0);
  const [quitTarget, setQuitTarget] = useState<string | null>(null);
  const flow = useABVerificationSession(snapshot);
  const settings = snapshot.settings;

  useEffect(() => {
    if (flow.state.stage === "done") {
      router.push(`/results?id=${snapshot.id}`);
    }
  }, [flow.state.stage, snapshot.id, router]);

  const restartTest = useCallback(() => setEpoch((e) => e + 1), []);

  const quitDialog = (
    <ConfirmDialog
      open={quitTarget !== null}
      title="退出盲测？"
      message="盲测进度只保存在当前页面，退出后需要从头开始。确定退出？"
      confirmLabel="退出"
      onConfirm={() => {
        if (quitTarget) router.push(quitTarget);
        setQuitTarget(null);
      }}
      onCancel={() => setQuitTarget(null)}
    />
  );

  if (flow.state.stage === "error") {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="text-2xl font-bold">盲测未能完成</h1>
        <p role="alert" className="mt-4 text-dim">
          {flow.state.message}
        </p>
        <button
          className="btn-primary mt-6"
          onClick={() => router.push(`/results?id=${snapshot.id}`)}
        >
          返回结果
        </button>
      </main>
    );
  }

  if (flow.state.stage === "done") {
    // 正常情况下这里只闪一下就跳转到结果页；只有保存失败时才停留，
    // 把结论当场展示出来，避免结果静默丢失。
    return (
      <main className="flex min-h-[60vh] items-center justify-center px-4">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-line border-t-accent" />
          <p className="mt-4 text-sm text-dim">正在保存盲测结果…</p>
          {flow.saveFailed && flow.verification ? (
            <div
              role="alert"
              className="panel mx-auto mt-6 max-w-md border-warn/50 p-4 text-sm text-warn"
            >
              <p className="font-medium text-fg">
                盲测已完成：{AB_VERDICT_LABELS[flow.verification.verdict]}
              </p>
              <p className="mt-2 text-dim">{flow.verification.summary}</p>
              <p className="mt-2 text-xs text-dim">
                结果未能保存到本地历史（浏览器存储可能已满或被禁用），请记下结论后返回结果页。
              </p>
              <button
                className="btn-primary mt-4"
                onClick={() => router.push(`/results?id=${snapshot.id}`)}
              >
                返回结果
              </button>
            </div>
          ) : null}
        </div>
      </main>
    );
  }

  const s = flow.state;
  const screenWidth = typeof window === "undefined" ? 1920 : window.innerWidth;
  const screenHeight = typeof window === "undefined" ? 1080 : window.innerHeight;
  // 快照里不存准星颜色：沿用当前已保存的设置（与搜索时同一份）。
  const crosshairColor = loadSettings()?.crosshairColor ?? DEFAULT_SETTINGS.crosshairColor;
  return (
    <>
      <ArenaScreen
        key={`${s.armRunIndex}-${s.testIndex}-${epoch}`}
        multiplier={s.multiplier}
        multiplierY={s.multiplierY}
        referenceWidth={screenWidth}
        referenceHeight={screenHeight}
        crosshairColor={crosshairColor}
        beforeStart={() => true}
        onQuit={() => setQuitTarget(`/results?id=${snapshot.id}`)}
      >
        {s.testIndex === 0 && (
          <FlickTest mode={settings.mode} plan={s.plan} onComplete={flow.recordTestResult} />
        )}
        {s.testIndex === 1 && (
          <TrackingTest mode={settings.mode} plan={s.plan} onComplete={flow.recordTestResult} />
        )}
        {s.testIndex === 2 && (
          <MicroAdjustmentTest
            mode={settings.mode}
            plan={s.plan}
            onComplete={flow.recordTestResult}
          />
        )}
        <TopHud
          title="盲测复测"
          subtitle={`第 ${s.round} 轮 · ${s.armLabel} · 第 ${s.completedItems + 1}/12 项`}
          round="BLIND A/B"
          progressLabel={s.testIndex === 1 ? "跟枪时间" : "目标"}
          candidate={s.armLabel}
        />
        <ReadyOverlay
          title={TEST_NAMES[s.testIndex]}
          description={`现在测试的是${s.armLabel}。两个方案的灵敏度不同，但界面不会告诉你哪个是原值、哪个是推荐值——请凭手感正常发挥。第 ${s.round} 轮 · 第 ${s.completedItems + 1}/12 项。`}
          hint={testHint(s.testIndex)}
          cta="锁定鼠标并开始"
        />
        <PauseOverlay
          onRestart={restartTest}
          onQuit={() => setQuitTarget(`/results?id=${snapshot.id}`)}
        />
      </ArenaScreen>
      {quitDialog}
    </>
  );
}

function testHint(idx: number): string {
  if (idx === 0) return "甩枪：快速点击随机目标，命中和未命中都计入成绩。";
  if (idx === 1) return "跟枪：持续跟随移动目标，无需点击。";
  return "微调：将准星移入圈内并保持一小段时间。";
}
