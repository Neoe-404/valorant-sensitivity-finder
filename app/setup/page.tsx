"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { eDpi, cmPer360, virtualSensitivityScale, MIN_SENS, MAX_SENS } from "@/lib/mouse-math";
import { getSessionForResults, loadSettings, loadTestProgress, saveSettings } from "@/lib/storage";
import { parsePlayerSettings, validateSettingsInput } from "@/lib/validation";
import { DEFAULT_SETTINGS, TEST_MODES } from "@/types";
import type { PlayerSettings } from "@/types";
import { Monitor } from "lucide-react";

const DPI_PRESETS = [400, 800, 1600, 3200] as const;
const CROSSHAIR_SWATCHES = [
  { hex: "#52f485", name: "光学绿" },
  { hex: "#e84855", name: "信号红" },
  { hex: "#e8a838", name: "琥珀黄" },
  { hex: "#38bdf8", name: "天青蓝" },
  { hex: "#ffffff", name: "纯白" },
] as const;

export default function SetupPage() {
  return (
    <Suspense fallback={<SetupLoading />}>
      <SetupEntry />
    </Suspense>
  );
}

function SetupLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="h-[480px] animate-pulse rounded-[6px] border border-line bg-surface" />
    </main>
  );
}

function SetupEntry() {
  const params = useSearchParams();
  const retestId = params.get("fromResult");
  const presetDpi = params.get("dpi");
  const presetSens = params.get("sens");
  const key =
    retestId !== null
      ? `result:${retestId}`
      : presetDpi || presetSens
        ? `preset:${presetDpi ?? ""}:${presetSens ?? ""}`
        : "setup";
  return <SetupForm key={key} retestId={retestId} presetDpi={presetDpi} presetSens={presetSens} />;
}

function SetupForm({
  retestId,
  presetDpi,
  presetSens,
}: {
  retestId: string | null;
  presetDpi: string | null;
  presetSens: string | null;
}) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [form, setForm] = useState<PlayerSettings>({ ...DEFAULT_SETTINGS });
  // DPI / 灵敏度用字符串受控：清空输入框时显示占位符而不是 0
  const [dpiText, setDpiText] = useState(String(DEFAULT_SETTINGS.dpi));
  const [sensText, setSensText] = useState(String(DEFAULT_SETTINGS.baseSensitivity));
  const [errors, setErrors] = useState<string[]>([]);
  const [retestStatus, setRetestStatus] = useState<"loaded" | "missing" | null>(null);
  const [hasProgress, setHasProgress] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = loadSettings() ?? DEFAULT_SETTINGS;
    const source = retestId ? getSessionForResults(retestId) : null;
    const retest =
      source &&
      parsePlayerSettings({
        ...previous,
        dpi: source.recommendation.dpi,
        baseSensitivity: source.recommendation.sensitivity,
        mode: source.settings.mode,
      });
    const fromHomePreset =
      !retestId && (presetDpi !== null || presetSens !== null)
        ? parsePlayerSettings({
            ...previous,
            dpi: presetDpi !== null ? Number(presetDpi) : previous.dpi,
            baseSensitivity: presetSens !== null ? Number(presetSens) : previous.baseSensitivity,
          })
        : null;

    const initial = retest ?? fromHomePreset ?? previous;
    setForm({ ...initial, screenWidth: window.innerWidth, screenHeight: window.innerHeight });
    setDpiText(String(initial.dpi));
    setSensText(String(initial.baseSensitivity));
    if (retestId !== null) {
      setRetestStatus(retest ? "loaded" : "missing");
    }
    setHasProgress(Boolean(loadTestProgress()));
    setMounted(true);
  }, [retestId, presetDpi, presetSens]);

  if (!mounted) return <SetupLoading />;

  const set = <K extends keyof PlayerSettings>(key: K, value: PlayerSettings[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors([]);
  };

  const validate = (): string[] =>
    validateSettingsInput({ dpi: form.dpi, baseSensitivity: form.baseSensitivity });

  const dpiError = errors.find((e) => e.includes("DPI")) ?? null;
  const sensError = errors.find((e) => e.includes("灵敏度")) ?? null;

  const submit = () => {
    const errs = validate();
    setErrors(errs);
    if (errs.length > 0) {
      errorRef.current?.focus();
      return;
    }
    if (
      !saveSettings({ ...form, screenWidth: window.innerWidth, screenHeight: window.innerHeight })
    ) {
      setErrors(["设置保存失败。请检查浏览器存储是否可用，或清理空间后重试。"]);
      return;
    }
    router.push("/test");
  };

  const currentEDpi = eDpi(Number(form.dpi) || 0, Number(form.baseSensitivity) || 0);
  const currentCm360 = cmPer360(Number(form.dpi) || 0, Number(form.baseSensitivity) || 0);
  const previewScale = virtualSensitivityScale(
    Number(form.baseSensitivity) || 0,
    Number(form.dpi) || 0,
    form.screenWidth || 1920,
    form.screenHeight || 1080,
  );

  return (
    <main className="tactical-page setup-console pb-12">
      <header data-mark="SETUP // SENS">
        <div className="eyebrow">测试配置</div>
        <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-[30px]">
          {retestStatus === "loaded" ? "复测设置" : "玩家设置"}
        </h1>
        <p className="mt-1.5 text-sm text-dim">
          {retestStatus === "loaded"
            ? "已填入该次测试的 DPI、推荐灵敏度和测试模式。确认参数后即可开始。"
            : "输入你当前的真实鼠标 DPI 与游戏内灵敏度，作为首轮候选搜索的起点。"}
        </p>
        {retestStatus === "missing" ? (
          <p role="status" className="mt-3 text-sm text-warn">
            该测试结果已不可用，可以在下方手动设置参数。
          </p>
        ) : null}
        {hasProgress ? (
          <p className="mt-2.5 text-xs text-dim">
            浏览器中有可继续的测试进度。进入测试后，可以继续原进度或按新设置重新开始。
          </p>
        ) : null}
      </header>

      {errors.length > 0 && (
        <div
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="mb-6 rounded-[6px] border border-accent bg-accent-soft p-4 text-sm text-accent outline-none"
        >
          <div className="font-semibold">请修正以下问题后再继续：</div>
          <ul className="mt-1.5 list-inside list-disc space-y-1 text-xs">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 移动端紧凑遥测条 */}
      <div className="mb-5 flex items-center justify-between rounded-[4px] border border-accent bg-accent-soft px-4 py-3 lg:hidden">
        <div className="text-xs font-medium text-accent metric-num">
          eDPI {Number.isFinite(currentEDpi) ? Math.round(currentEDpi) : "—"}
          <span className="ml-3">
            {currentCm360 > 0 ? `${currentCm360.toFixed(1)} cm/360°` : "—"}
          </span>
        </div>
        <div className="font-mono text-base font-bold text-accent metric-num">
          {Number.isFinite(form.baseSensitivity) && form.baseSensitivity > 0
            ? form.baseSensitivity.toFixed(3)
            : "—"}
        </div>
      </div>

      <div className="grid items-start gap-7 lg:grid-cols-12">
        {/* 左侧配置表单 */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="surface-elevated space-y-6 p-5 sm:p-7 lg:col-span-7"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="dpi">
                鼠标 DPI
              </label>
              <input
                id="dpi"
                type="number"
                inputMode="numeric"
                className={`input-field font-mono text-base font-semibold metric-num ${
                  dpiError ? "border-accent" : ""
                }`}
                value={dpiText}
                aria-invalid={dpiError ? true : undefined}
                aria-describedby={dpiError ? "dpi-error" : undefined}
                onChange={(e) => {
                  setDpiText(e.target.value);
                  set("dpi", Number(e.target.value));
                }}
                onBlur={() => setErrors(validate())}
                placeholder="800"
              />
              <div
                className="mt-2 flex flex-wrap gap-1.5"
                role="group"
                aria-label="常用 DPI 快捷值"
              >
                {DPI_PRESETS.map((preset) => {
                  const active = Number(dpiText) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setDpiText(String(preset));
                        set("dpi", preset);
                      }}
                      className={`rounded-[2px] border px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors metric-num ${
                        active
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-line bg-subtle text-dim hover:border-line-strong hover:text-fg"
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              {dpiError ? (
                <p id="dpi-error" role="alert" className="mt-1.5 text-xs text-accent">
                  {dpiError}
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-muted">可在鼠标驱动中查看当前 DPI</p>
              )}
            </div>

            <div>
              <label className="field-label" htmlFor="sens">
                当前 VALORANT 灵敏度
              </label>
              <input
                id="sens"
                type="number"
                step="0.001"
                min={MIN_SENS}
                max={MAX_SENS}
                inputMode="decimal"
                className={`input-field font-mono text-base font-semibold metric-num ${
                  sensError ? "border-accent" : ""
                }`}
                value={sensText}
                aria-invalid={sensError ? true : undefined}
                aria-describedby={sensError ? "sens-error" : undefined}
                onChange={(e) => {
                  setSensText(e.target.value);
                  set("baseSensitivity", Number(e.target.value));
                }}
                onBlur={() => setErrors(validate())}
                placeholder="0.350"
              />
              {sensError ? (
                <p id="sens-error" role="alert" className="mt-1.5 text-xs text-accent">
                  {sensError}
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-muted">
                  游戏设置 → 鼠标 → 灵敏度，保留 3 位小数
                </p>
              )}
            </div>
          </div>

          {/* 测试模式 */}
          <div>
            <span className="field-label">测试模式</span>
            <div className="grid gap-3 sm:grid-cols-2">
              {TEST_MODES.map((m) => {
                const selected = form.mode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => set("mode", m.value)}
                    aria-pressed={selected}
                    className={`hud-cut mode-option p-4 text-left transition-colors ${
                      selected
                        ? "border-accent bg-accent-soft"
                        : "border-line bg-surface hover:border-line-strong"
                    }`}
                  >
                    <div className={`text-sm font-bold ${selected ? "text-accent" : "text-fg"}`}>
                      {m.label}
                    </div>
                    <div className="mt-1 text-xs text-dim">{m.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 虚拟准星颜色 */}
          <div>
            <span className="field-label">虚拟准星颜色</span>
            <div className="flex flex-wrap items-center gap-3">
              {CROSSHAIR_SWATCHES.map((swatch) => {
                const active = form.crosshairColor.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={`准星颜色 ${swatch.name}`}
                    aria-pressed={active}
                    onClick={() => set("crosshairColor", swatch.hex)}
                    className={`swatch grid h-9 w-9 place-items-center rounded-full border-2 p-0.5 transition-colors ${
                      active ? "border-accent" : "border-line hover:border-line-strong"
                    }`}
                  >
                    <span
                      className="grid h-full w-full place-items-center rounded-full border border-black/15"
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {active ? (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M5 12l5 5 9-11"
                            stroke={swatch.hex === "#ffffff" ? "#0f141a" : "#0e1218"}
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted">
            <Monitor size={14} aria-hidden="true" className="shrink-0" />
            <span className="metric-num">
              测试区域：{form.screenWidth} × {form.screenHeight}
              （自动读取当前屏幕，请使用桌面浏览器与鼠标）
            </span>
          </div>

          <button type="submit" className="btn-primary w-full py-3.5 text-[15px]">
            进入测试
          </button>
        </form>

        {/* 右侧实时遥测 + 暗室准星预览 */}
        <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
          <section className="surface-elevated space-y-4 p-5 sm:p-6">
            <h2 className="text-[15px] font-bold text-fg">实时手感预估</h2>

            <div className="flex items-center justify-between rounded-[4px] border border-accent bg-accent-soft px-4 py-3.5">
              <span className="font-mono text-xs font-medium text-dim">eDPI = DPI × 灵敏度</span>
              <span className="font-mono text-3xl font-bold text-accent metric-num">
                {Number.isFinite(currentEDpi) ? Math.round(currentEDpi) : "—"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[4px] border border-line bg-surface p-3.5">
                <div className="text-[11px] text-dim">360° 旋转距离</div>
                <div className="mt-1 font-mono text-lg font-semibold text-fg metric-num">
                  {currentCm360 > 0 ? `${currentCm360.toFixed(1)} cm` : "—"}
                </div>
              </div>
              <div className="rounded-[4px] border border-line bg-surface p-3.5">
                <div className="text-[11px] text-dim">准星速度（px/count）</div>
                <div className="mt-1 font-mono text-lg font-semibold text-fg metric-num">
                  {previewScale > 0 ? previewScale.toFixed(3) : "—"}
                </div>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-muted">
              进入测试后会尝试请求原始鼠标输入；不支持时会显示提示。准星速度按灵敏度与实际测试区域宽度近似换算，仅用于多候选相对对照，不替代游戏内校准。
            </p>
          </section>

          {/* 固定深暗室准星预览窗 */}
          <section
            data-surface="arena"
            className="rounded-[6px] border border-arena-border bg-arena-bg p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-arena-fg">暗室靶场准星预览</span>
              <span className="font-mono text-[11px] text-arena-dim">#0E1218 低眩光背景</span>
            </div>
            <div className="overflow-hidden rounded-[4px] border border-arena-border/60 bg-arena-bg">
              <svg
                viewBox="0 0 420 148"
                className="block h-[148px] w-full"
                role="img"
                aria-label="暗室靶场中的虚拟准星与目标预览"
              >
                <rect width="420" height="148" fill="#0E1218" />
                <path
                  d="M64 0V148M128 0V148M192 0V148M256 0V148M320 0V148M384 0V148M0 48H420M0 96H420"
                  stroke="#D8E2EE"
                  strokeOpacity="0.06"
                />
                {/* 甩枪参考目标 */}
                <circle
                  cx="302"
                  cy="64"
                  r="24"
                  fill="#E84855"
                  fillOpacity="0.14"
                  stroke="#E84855"
                  strokeWidth="2"
                />
                <circle cx="302" cy="64" r="2" fill="#E84855" />
                {/* 玩家选择的虚拟准星 */}
                <g stroke={form.crosshairColor} strokeWidth="2" strokeLinecap="square">
                  <line x1="210" y1="62" x2="210" y2="70" />
                  <line x1="210" y1="78" x2="210" y2="86" />
                  <line x1="198" y1="74" x2="206" y2="74" />
                  <line x1="214" y1="74" x2="222" y2="74" />
                </g>
                <circle cx="210" cy="74" r="1.5" fill={form.crosshairColor} />
              </svg>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
