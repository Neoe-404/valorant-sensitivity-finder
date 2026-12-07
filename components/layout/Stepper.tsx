"use client";

import { Check } from "lucide-react";

const STEPS = [
  { id: "setup", label: "设置", en: "Setup" },
  { id: "test", label: "测试", en: "Test" },
  { id: "results", label: "结果", en: "Results" },
] as const;

export type StepperStep = (typeof STEPS)[number]["id"];

/** Persistent 3-step progress: Setup → Test → Results. */
export function Stepper({ current }: { current: StepperStep }) {
  const currentIndex = STEPS.findIndex((s) => s.id === current);
  return (
    <ol aria-label="测试进度" className="flex flex-wrap items-center gap-2 sm:gap-3">
      {STEPS.map((step, i) => {
        const done = i < currentIndex;
        const active = i === currentIndex;
        return (
          <li
            key={step.id}
            className="flex items-center gap-2 sm:gap-3"
            aria-current={active ? "step" : undefined}
          >
            {i > 0 ? <span aria-hidden="true" className="h-px w-6 bg-line sm:w-10" /> : null}
            <span
              className={`flex items-center gap-2 rounded-[2px] border px-2.5 py-1.5 text-xs font-bold uppercase tracking-[0.12em] ${
                active
                  ? "border-accent/60 bg-accent/10 text-accent"
                  : done
                    ? "border-good/40 bg-good/5 text-good"
                    : "border-line bg-panel text-dim"
              }`}
            >
              <span className="grid h-4 w-4 place-items-center font-mono text-[11px]">
                {done ? <Check size={12} aria-hidden="true" /> : i + 1}
              </span>
              <span className="hidden sm:inline">{step.en}</span>
              <span>{step.label}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
