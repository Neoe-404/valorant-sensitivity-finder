"use client";

import { useEffect, useState } from "react";
import { Crosshair, ChartColumn } from "lucide-react";
import { RangePreview, DrillCards } from "@/components/home/RangePreview";
import Link from "next/link";
import { loadHistory, loadSettings, loadTestProgress } from "@/lib/storage";
import { SensitivityRulerDemo } from "@/components/home/SensitivityRulerDemo";
import type { HistoryRecord } from "@/types";

const STEPS = [
  {
    num: "01",
    title: "建立基准与三项专项测试",
    desc: "锁定鼠标指针并读取原始位移，在暗室靶场依次完成甩枪（Flick）、跟枪（Tracking）与微调（Micro）实测。",
  },
  {
    num: "02",
    title: "虚拟倍率横向对比候选",
    desc: "按当前设置生成 0.8× 到 1.2× 多组虚拟灵敏度，在相同轨迹模板下对比每组的命中速度、稳定性与过冲率。",
  },
  {
    num: "03",
    title: "逐轮收敛输出个人区间",
    desc: "搜索算法淘汰弱势档位并细化高分区间，输出推荐灵敏度、推荐区间、eDPI、置信度与六维瞄准画像。",
  },
];

export default function HomePage() {
  const [latest, setLatest] = useState<HistoryRecord | null>(null);
  const [dpi, setDpi] = useState(800);
  const [hasDraft, setHasDraft] = useState(false);

  useEffect(() => {
    setDpi(loadSettings()?.dpi ?? 800);
    const history = loadHistory();
    if (history.length > 0) {
      const sorted = [...history].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      );
      setLatest(sorted[0]);
    }
    setHasDraft(Boolean(loadTestProgress()));
  }, []);

  return (
    <main className="pb-16">
      <section className="range-hero">
        <div className="frame">
          <div className="range-copy">
            <div className="eyebrow">VALORANT 灵敏度测试</div>
            <h1>
              找到你的
              <br />
              <span>最佳灵敏度</span>
            </h1>
            <p>通过甩枪、跟枪和微调三项测试，分析你的鼠标轨迹，找到适合你的灵敏度区间。</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/setup" className="btn-primary">
                <Crosshair size={18} />
                开始测试
              </Link>
              <Link href="/results?demo=1" className="btn-secondary">
                <ChartColumn size={18} />
                查看示例报告
              </Link>
            </div>
            <a href="#protocol" className="my-3 inline-block text-xs text-dim hover:text-accent">
              查看测试流程 ↓
            </a>
            <div>
              {hasDraft ? (
                <div className="surface inline-flex flex-wrap items-center gap-3 px-3.5 py-2.5 text-xs">
                  <span className="h-2 w-2 rounded-full bg-warn" aria-hidden="true" />
                  <span className="text-dim">检测到上次未完成的测试进度</span>
                  <Link
                    href="/test"
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    继续测试
                  </Link>
                </div>
              ) : latest ? (
                <div className="surface inline-flex flex-wrap items-center gap-3.5 px-3.5 py-2.5 text-xs">
                  <span className="text-dim">上次实测推荐</span>
                  <span className="font-mono text-base font-bold text-accent metric-num">
                    {latest.recommendedSensitivity.toFixed(3)}
                  </span>
                  <span className="font-mono text-muted metric-num">
                    {Math.round(latest.snapshot.recommendation.eDpi)} eDPI
                  </span>
                  <Link
                    href={`/results?id=${latest.id}`}
                    className="font-medium text-fg underline-offset-4 hover:text-accent hover:underline"
                  >
                    查看报告
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
          <RangePreview dpi={dpi} />
        </div>
      </section>
      <div className="frame">
        <DrillCards />
        <details className="mt-6">
          <summary className="mb-3 text-sm font-semibold text-dim hover:text-accent">
            展开 360° 鼠标垫行程标尺与首轮候选预估
          </summary>
          <SensitivityRulerDemo />
        </details>
        {/* ===== 三步测绘流程 ===== */}
        <section id="protocol" className="mt-16 scroll-mt-20 border-t border-line pt-10">
          <h2 className="text-xl font-bold tracking-tight text-fg sm:text-[22px]">三步测绘流程</h2>
          <ol className="mt-6 grid gap-8 md:grid-cols-3">
            {STEPS.map((step) => (
              <li key={step.num} className="border-t-2 border-line-strong pt-4">
                <span className="font-mono text-xs font-bold text-accent metric-num">
                  {step.num}
                </span>
                <h3 className="mt-2 text-base font-bold text-fg">{step.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-dim">{step.desc}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ===== 方法论与技术边界 ===== */}
        <section className="surface mt-14 grid gap-8 p-6 sm:p-7 md:grid-cols-2 md:gap-10">
          <div>
            <h2 className="text-[15px] font-bold text-fg">为什么不直接复制职业选手参数？</h2>
            <p className="mt-2 max-w-[52ch] text-[13px] leading-relaxed text-dim">
              每位选手的灵敏度都建立在自身握姿、鼠标重量、垫面阻力与肌肉记忆上。本工具不套用任何职业选手参数库，只以你自己的鼠标控制表现作为依据，在多轮候选对照中找到稳定高分区间。
            </p>
          </div>
          <div>
            <h2 className="text-[15px] font-bold text-fg">技术说明与隐私边界</h2>
            <p className="mt-2 max-w-[52ch] text-[13px] leading-relaxed text-dim">
              网页无法改写 Windows 或游戏内的物理灵敏度。测试通过 Pointer Lock 读取 movementX/Y
              并按虚拟灵敏度倍率模拟相对控制体验；所有配置与历史记录仅保存在本机浏览器。
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
