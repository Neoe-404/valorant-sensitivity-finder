import Link from "next/link";
import {
  Crosshair,
  MousePointerClick,
  FlaskConical,
  LineChart,
  ShieldAlert,
  ArrowRight,
  Radar,
  Zap,
  Target,
  Gauge,
} from "lucide-react";
import { Reveal } from "@/components/layout/Reveal";

const STEPS = [
  {
    icon: MousePointerClick,
    num: "01",
    title: "Test",
    cn: "建立基线",
    desc: "Pointer Lock 捕获你真实的鼠标移动，完成 Flick、Tracking、Micro 三个专项测试。",
  },
  {
    icon: FlaskConical,
    num: "02",
    title: "Compare",
    cn: "对比候选",
    desc: "虚拟灵敏度倍率模拟 0.8× / 1.0× / 1.2×……多轮候选横向对比你的真实表现。",
  },
  {
    icon: LineChart,
    num: "03",
    title: "Optimize",
    cn: "收敛推荐",
    desc: "搜索算法逐轮缩小范围，输出推荐灵敏度、区间、eDPI 与置信度。",
  },
];

export default function HomePage() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      {/* 背景装饰 */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-[-10%] h-[500px] w-[900px] -translate-x-1/2 rounded-full bg-accent/10 blur-[120px]" />
        <div
          className="absolute inset-0 opacity-[0.25]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: "radial-gradient(ellipse 90% 60% at 50% 30%, black, transparent)",
          }}
        />
      </div>

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        {/* ===== Hero ===== */}
        <section className="flex min-h-[72vh] flex-col items-center justify-center py-20 text-center">
          <Reveal as="div" className="chip mb-8">
            <Radar size={13} className="text-accent" />
            Personal Optimization Tool · 不是 eDPI 计算器
          </Reveal>

          <Reveal
            as="h1"
            delay={0.05}
            className="max-w-4xl font-display text-[clamp(3rem,9vw,6rem)] font-bold uppercase leading-[0.95] tracking-wide"
          >
            找到真正适合你的
            <br />
            <span className="text-accent">Valorant</span> 灵敏度
          </Reveal>

          <Reveal
            as="p"
            delay={0.15}
            className="mt-6 max-w-xl text-base leading-relaxed text-dim sm:text-lg"
          >
            不是复制职业选手参数。
            <br className="hidden sm:block" />
            通过你的实际鼠标控制表现寻找答案。
          </Reveal>

          <Reveal
            as="p"
            variant="fade"
            delay={0.25}
            className="mt-2 font-mono text-xs tracking-wider text-dim"
          >
            Pointer Lock · movementX/Y · Virtual Sensitivity Multiplier
          </Reveal>

          <Reveal delay={0.3} className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link href="/setup" className="btn-primary btn-skew px-8 py-4 text-base">
              <span className="inline-flex items-center gap-2">
                <Crosshair size={16} />
                Find My Sensitivity
              </span>
            </Link>
            <a href="#how" className="btn-ghost">
              查看原理
            </a>
          </Reveal>

          <Reveal
            variant="fade"
            delay={0.45}
            className="mt-14 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 font-mono text-xs uppercase tracking-widest text-dim"
          >
            <span className="inline-flex items-center gap-1.5">
              <Zap size={13} className="text-accent" /> Flick Test
            </span>
            <span className="text-accent" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Target size={13} className="text-accent" /> Tracking Test
            </span>
            <span className="text-accent" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Gauge size={13} className="text-accent" /> Micro Adjustment
            </span>
          </Reveal>
        </section>

        {/* ===== How It Works ===== */}
        <section id="how" className="scroll-mt-16 py-16">
          <Reveal as="div">
            <p className="eyebrow">How it works · 三步</p>
            <h2 className="mt-2 font-display text-4xl font-semibold uppercase tracking-wide sm:text-5xl">
              Sensitivity is Personal.
            </h2>
            <p className="mt-2 text-dim">每个人的灵敏度都应该不同。三步找出你的答案。</p>
          </Reveal>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <Reveal
                key={s.title}
                delay={i * 0.12}
                className="panel group relative overflow-hidden p-6 transition duration-150 hover:-translate-y-0.5 hover:border-accent/60"
              >
                <div className="absolute right-0 top-0 h-24 w-24 -translate-y-1/2 translate-x-1/2 rounded-full bg-accent/10 blur-2xl transition group-hover:bg-accent/20" />
                <div className="flex items-start justify-between">
                  <s.icon size={22} className="text-accent" />
                  <span className="font-display text-4xl font-bold text-fg/10 transition group-hover:text-accent/25">
                    {s.num}
                  </span>
                </div>
                <div className="mt-4 font-display text-2xl font-semibold uppercase tracking-wide">
                  {s.title}{" "}
                  <span className="ml-1 font-sans text-sm font-normal normal-case tracking-normal text-dim">
                    {s.cn}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-dim">{s.desc}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ===== Result Demo ===== */}
        <section className="py-16">
          <Reveal as="div" className="panel-featured clip-slant p-8 sm:p-10">
            <div className="flex flex-wrap items-start justify-between gap-8">
              <div className="min-w-0">
                <div className="chip mb-5">
                  <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden="true" />
                  示例演示数据 · 每位玩家的结果都来自自己的测试
                </div>
                <div className="eyebrow">Your Sensitivity · 推荐灵敏度</div>
                <div className="mt-1 font-mono text-6xl font-bold tracking-tight text-fg sm:text-7xl">
                  0.325
                </div>
                <div className="mt-4 flex flex-wrap gap-2 font-mono text-sm text-dim">
                  <span className="rounded-[2px] border border-line bg-panel-2 px-2 py-1">
                    DPI 800
                  </span>
                  <span className="rounded-[2px] border border-line bg-panel-2 px-2 py-1">
                    eDPI 260
                  </span>
                  <span className="rounded-[2px] border border-line bg-panel-2 px-2 py-1">
                    ≈ 50.2 cm/360°
                  </span>
                </div>
              </div>
              <div className="w-full max-w-sm">
                <div className="flex items-baseline justify-between">
                  <div className="eyebrow">Recommended Range</div>
                  <div className="font-mono text-2xl font-bold text-fg">0.30 ~ 0.35</div>
                </div>
                {/* 区间条：0.20–0.50 刻度上的 0.30–0.35 区间 */}
                <div
                  className="relative mt-3 h-2 rounded-full bg-panel-2"
                  role="img"
                  aria-label="示例推荐区间 0.30 到 0.35"
                >
                  <div className="absolute inset-y-0 left-[33%] w-[17%] rounded-full bg-accent" />
                  <div className="absolute -top-1 left-[50%] h-4 w-0.5 bg-fg" aria-hidden="true" />
                </div>
                <div className="mt-1.5 flex justify-between font-mono text-[11px] text-dim">
                  <span>0.20</span>
                  <span className="text-fg">0.325</span>
                  <span>0.50</span>
                </div>
                <div className="mt-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-good">
                      <span className="h-1.5 w-1.5 rounded-full bg-good" aria-hidden="true" />
                      Confidence · High
                    </span>
                    <span className="font-mono text-dim">82%</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel-2">
                    <div className="h-full w-[82%] rounded-full bg-good" />
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ===== Why not copy pro settings ===== */}
        <section className="py-16 pb-28">
          <Reveal as="div" className="max-w-3xl">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 -skew-x-6 place-items-center bg-warn/15 text-warn">
                <span className="skew-x-6">
                  <ShieldAlert size={20} />
                </span>
              </span>
              <h2 className="font-display text-3xl font-semibold uppercase tracking-wide">
                Why not copy pro settings?
              </h2>
            </div>
            <p className="mt-4 leading-relaxed text-dim">
              每个职业选手的灵敏度都建立在自己的鼠标历史与肌肉记忆上。直接复制别人的参数，
              等于让一个左撇子用右手玩家的设置。本工具不查询任何职业选手数据库 —— 它通过
              <span className="text-fg"> 你自己的鼠标移动数据</span>
              ，找到你在五种灵敏度模拟条件下表现最优的那个区间。
            </p>
            <p className="mt-4 text-xs leading-relaxed text-dim">
              技术说明：网页无法修改 Windows / 游戏内的真实灵敏度。本工具使用 Pointer Lock 读取
              movementX/Y，通过 Virtual Sensitivity Multiplier 模拟不同灵敏度的相对控制体验，
              属于灵敏度推荐工具，而非物理级输入校准设备。
            </p>
            <Link href="/setup" className="btn-primary mt-8">
              开始测试 <ArrowRight size={16} />
            </Link>
          </Reveal>
        </section>
      </div>
    </main>
  );
}
