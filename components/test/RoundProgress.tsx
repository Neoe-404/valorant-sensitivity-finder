import { Check } from "lucide-react";
import type { TestPositionProgress } from "@/lib/test-run";

export const TEST_LABELS = ["甩枪", "跟枪", "微调"] as const;

export function RoundProgress({ position }: { position: TestPositionProgress }) {
  return (
    <div className="rounded-[2px] border border-line bg-panel-2 p-3 text-left">
      <p className="text-xs text-fg">
        第 {position.round} 轮 · 候选 {position.candidateIndex + 1}/
        {position.roundCandidates.length}
      </p>
      <ol aria-label="当前候选的测试进度" className="mt-2 flex flex-wrap gap-2 text-xs">
        {TEST_LABELS.map((label, index) => {
          const done = index < position.testIndex;
          const current = index === position.testIndex;
          return (
            <li
              key={label}
              aria-current={current ? "step" : undefined}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 ${
                done
                  ? "border-good/30 text-good"
                  : current
                    ? "border-accent/60 text-fg"
                    : "border-line text-dim"
              }`}
            >
              {done ? <Check size={12} aria-hidden="true" /> : null}
              {label}
              {done ? <span className="sr-only">已完成</span> : null}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-dim">
        累计完成 {position.completedTests} 项 · 本轮还剩 {position.remainingInRound} 项
      </p>
    </div>
  );
}
