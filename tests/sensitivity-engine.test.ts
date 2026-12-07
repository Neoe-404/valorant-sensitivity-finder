import { describe, it, expect } from "vitest";
import { SensitivitySearch, ROUND_STEPS } from "../lib/sensitivity-engine";
import { labelFor } from "../lib/sensitivity-engine";
import { clampSensitivity, roundSensitivity } from "../lib/mouse-math";

function fakeFlick(score: number, splitHalfDifference?: number) {
  return {
    score,
    overshootRate: 0.1,
    undershootRate: 0.1,
    misses: 0,
    attempts: 20,
    avgCorrections: 1,
    avgTimeToTarget: 500,
    accuracy: 0.9,
    ...(splitHalfDifference === undefined ? {} : { splitHalfDifference }),
  } as never;
}
function fakeTracking(score: number) {
  return { score } as never;
}
function fakeMicro(score: number) {
  return { score, avgCorrections: 1 } as never;
}

/** 进入下一轮候选（currentRound 为 0 时先初始化） */
function stepRound(search: SensitivitySearch): number[] | null {
  if (search.currentRound === 0) return search.initialCandidates();
  return search.nextRound();
}

describe("candidate generation", () => {
  it("round 1 = base × [0.8, 1, 1.2]", () => {
    const search = new SensitivitySearch(0.35, 800, "standard");
    const c = search.initialCandidates();
    expect(c).toHaveLength(3);
    expect(c[0]).toBeCloseTo(0.28, 3);
    expect(c[1]).toBeCloseTo(0.35, 3);
    expect(c[2]).toBeCloseTo(0.42, 3);
  });

  it("steps shrink over rounds", () => {
    expect(ROUND_STEPS).toEqual([0.2, 0.12, 0.08, 0.05, 0.03]);
    const search = new SensitivitySearch(0.35, 800, "standard");
    expect(search.stepFor(1)).toBe(0.2);
    expect(search.stepFor(2)).toBe(0.12);
    expect(search.stepFor(5)).toBe(0.03);
  });

  it("clamps candidates to valid range and dedupes", () => {
    expect(clampSensitivity(0.001)).toBe(0.05);
    expect(clampSensitivity(9)).toBe(5);
    expect(roundSensitivity(0.333333)).toBe(0.333);
  });
});

describe("search update", () => {
  /** 模拟一轮：完成所有候选，best 返回对应 sens */
  function completeRound(
    search: SensitivitySearch,
    sensList: number[],
    pickBest: (s: number) => number
  ): void {
    for (const s of sensList) {
      const f = pickBest(s);
      search.completeCandidate(s, {
        flick: fakeFlick(f),
        tracking: fakeTracking(f),
        micro: fakeMicro(f),
      });
    }
  }

  it("moves center toward the best candidate", () => {
    const search = new SensitivitySearch(0.35, 800, "standard");
    const r1 = search.initialCandidates(); // 0.28, 0.35, 0.42
    // 让 0.42 明显最好
    completeRound(search, r1, (s) => (s === 0.42 ? 95 : s === 0.35 ? 80 : 70));
    const best = search.bestCandidate();
    expect(best?.sensitivity).toBe(0.42);

    const next = search.nextRound();
    expect(next).not.toBeNull();
    if (!next) return;
    // 中心被拉向 0.42 一侧：中心 > base，且新候选上探 >0.4，步长缩小为 12%
    expect(next[1]).toBeGreaterThan(0.35);
    expect(next[2]).toBeGreaterThan(0.4);
    expect(search.stepFor(2)).toBe(0.12);
  });

  it("identifies direction when low sens is best and narrows over rounds", () => {
    const search = new SensitivitySearch(0.35, 800, "standard");
    let center = 0.35;
    let round = 0;
    const seen: number[] = [];
    while (!search.isDone() && round < 6) {
      let cands: number[];
      if (round === 0) {
        cands = search.initialCandidates();
      } else {
        const n = search.nextRound();
        if (!n) break;
        cands = n;
      }
      round++;
      // 低灵敏度（越往低分越高）
      completeRound(search, cands, (s) => 100 - Math.abs(s - 0.25) * 60);
      center = cands[0];
      seen.push(center);
    }
    const best = search.bestCandidate();
    expect(best).not.toBeNull();
    // 中心应逐渐向 0.25 收敛：越往后候选越低
    expect(seen[0]).toBeGreaterThan(seen[seen.length - 1]);
    // 收敛或到达最大轮数后结束
    expect(round).toBeLessThanOrEqual(4);
  });

  it("stops early when the center stops moving (converged)", () => {
    const search = new SensitivitySearch(0.35, 800, "standard");
    const r1 = search.initialCandidates();
    // 三人都基本一样好，中心就是 base 本身 → 第二轮中心 ≈ base → 收敛
    completeRound(search, r1, () => 85);
    let cands: number[] | null = search.nextRound();
    expect(cands).toEqual([0.308, 0.392]);
    if (!cands) return;
    completeRound(search, cands, () => 86);
    // 触发收敛判定
    cands = search.nextRound();
    expect(cands).toBeNull();
    expect(search.isDone()).toBe(true);
  });

  it("keeps the first completed score if a rounded sensitivity is submitted again", () => {
    const search = new SensitivitySearch(0.35, 800, "quick");
    completeRound(search, search.initialCandidates(), () => 85);
    const center = search.candidates.find((card) => card.sensitivity === 0.35)!;
    const next = search.nextRound();
    expect(next).toEqual([0.308, 0.392]);

    completeRound(search, [0.3501], () => 30);
    completeRound(search, next!, () => 86);
    expect(search.candidates.find((card) => card.sensitivity === 0.35)).toEqual(center);
    expect(search.candidates.map((card) => card.orderInRound)).toEqual([0, 1, 2, 0, 1]);
  });

  it.each([
    { mode: "quick", next: null, rounds: 2 },
    // Round 18：all-high 推荐已随 v1–v5 进度迁移而删除，统一用连续区域。
    // 第二轮候选仍为 [0.051, 0.057]；但第三轮 8% 步长的新值 0.055 被
    // 低分邻居 0.053 挡住（连续区域不跨过低分点），5% 步长的新值又全已
    // 测过或被钳制到已测的下限 0.05，于是标准模式也在第 2 轮后结束。
    { mode: "standard", next: null, rounds: 2 },
  ] as const)("uses the contiguous high-score region for saved $mode searches", ({ mode, next, rounds }) => {
    const search = new SensitivitySearch(0.053, 800, mode);
    completeRound(search, search.initialCandidates(), (s) => s === 0.05 ? 80 : 20);
    const second = search.nextRound();
    // Round 7：一致性权重 15%→5%，三项同分时综合分由 0.85×分+15 变为
    // 0.95×分+5（再扣 1.4 惩罚），高分 81.6→79.6、低分 30.6→22.6，
    // 分数平方加权中心更贴近高分候选 0.05，第二轮候选随之移动 0.001。
    expect(second).toEqual([0.051, 0.057]);
    completeRound(search, second!, () => 80);

    // The 8% step proposes 0.050 / 0.053 / 0.058, all measured. Only standard has a finer step left.
    expect(search.nextRound()).toEqual(next);
    expect(search.currentRound).toBe(rounds);
    expect(search.isDone()).toBe(next === null);
  });
});

describe("recommendation", () => {
  it("does not recommend the low-scoring point between two high-scoring candidates", () => {
    const search = new SensitivitySearch(0.35, 800, "quick");
    for (const sensitivity of search.initialCandidates()) {
      const score = sensitivity === 0.35 ? 30 : 95;
      search.completeCandidate(sensitivity, {
        flick: fakeFlick(score), tracking: fakeTracking(score), micro: fakeMicro(score),
      });
    }
    const rec = search.recommend();
    expect(rec.sensitivity).toBe(0.28);
    expect(rec.basis).toEqual([0.28]);
    expect(rec.rangeMax).toBeLessThan(0.35);
    expect(rec.hasSeparatedHighScores).toBe(true);
    expect(search.nextRound()).toEqual([0.246, 0.314]);
  });

  it("confines the next round before the low-scoring neighbor", () => {
    const search = new SensitivitySearch(0.35, 800, "quick");
    search.initialCandidates();
    for (const [sensitivity, score] of [[0.34, 95], [0.35, 30], [0.42, 94]]) {
      search.completeCandidate(sensitivity, {
        flick: fakeFlick(score), tracking: fakeTracking(score), micro: fakeMicro(score),
      });
    }
    expect(search.nextRound()).toEqual([0.299]);
    expect(search.recommend().rangeMax).toBe(0.349);
  });

  it("limits confidence even when the winning region itself contains several high scores", () => {
    const search = new SensitivitySearch(0.35, 800, "quick");
    search.initialCandidates();
    for (const [sensitivity, score] of [[0.28, 95], [0.29, 91], [0.35, 30], [0.42, 90]]) {
      search.completeCandidate(sensitivity, {
        flick: fakeFlick(score), tracking: fakeTracking(score), micro: fakeMicro(score),
      });
    }
    const rec = search.recommend();
    expect(rec.basis).toEqual([0.28, 0.29]);
    expect(rec.sensitivity).toBe(0.285);
    expect(rec.confidence).toBeLessThanOrEqual(55);
    expect(rec.hasSeparatedHighScores).toBe(true);
  });

  it("caps confidence when the best candidate's flick split-half difference is large (B9)", () => {
    // 两个相近候选（0.35 @90、0.36 @85，分差 ≥2 且区间不窄）：
    // 无 split-half 问题时置信度约 90；最佳候选前后半段分差 30（>20）
    // 时应被降级到 55 上限。
    const run = (splitHalf: number) => {
      const search = new SensitivitySearch(0.35, 800, "quick");
      search.completeCandidate(0.35, {
        flick: fakeFlick(90, splitHalf),
        tracking: fakeTracking(90), micro: fakeMicro(90),
      });
      search.completeCandidate(0.36, {
        flick: fakeFlick(85), tracking: fakeTracking(85), micro: fakeMicro(85),
      });
      return search.recommend();
    };
    const unstable = run(30);
    expect(unstable.confidence).toBeLessThanOrEqual(55);
    expect(unstable.reason).toContain("前后半段");
    const stable = run(5);
    expect(stable.confidence).toBeGreaterThan(55);
    expect(stable.reason).not.toContain("前后半段");
  });

  it("keeps a single legal point when nearby low scores leave no gap to explore", () => {
    const search = new SensitivitySearch(0.35, 800, "quick");
    search.initialCandidates();
    for (const [sensitivity, score] of [[0.349, 30], [0.35, 95], [0.351, 30], [0.42, 94]]) {
      search.completeCandidate(sensitivity, {
        flick: fakeFlick(score), tracking: fakeTracking(score), micro: fakeMicro(score),
      });
    }
    expect(search.nextRound()).toBeNull();
    // B7：邻居夹紧曾把区间挤成 [0.35, 0.35] 零宽；现以推荐值为中心
    // 重建最小宽度区间，推荐值本身仍为 0.35。
    expect(search.recommend()).toMatchObject({ sensitivity: 0.35, rangeMin: 0.349, rangeMax: 0.351 });
  });

  it("B7: neighbour clamping at low sensitivity cannot squeeze the range to zero width", () => {
    // 0.06 附近的低分邻居只剩 0.001 间距：夹紧前区间 [0.048, 0.072]，
    // 夹紧后曾退化为 [0.06, 0.06] 零宽，绕过了最小半宽保护。
    const search = new SensitivitySearch(0.06, 800, "quick");
    search.initialCandidates();
    for (const [sensitivity, score] of [[0.059, 30], [0.06, 95], [0.061, 30], [0.072, 94]]) {
      search.completeCandidate(sensitivity, {
        flick: fakeFlick(score), tracking: fakeTracking(score), micro: fakeMicro(score),
      });
    }
    expect(search.nextRound()).toBeNull();
    const rec = search.recommend();
    expect(rec.sensitivity).toBe(0.06);
    expect(rec.rangeMin).toBeLessThanOrEqual(rec.rangeMax);
    // 宽度按游戏精度（3 位小数）比较：0.052 - 0.05 的浮点结果略小于 0.002
    expect(roundSensitivity(rec.rangeMax - rec.rangeMin)).toBeGreaterThanOrEqual(0.002);
    expect(rec.rangeMin).toBe(0.059);
    expect(rec.rangeMax).toBe(0.061);
  });

  it("B7: minimum-width rebuild shifts instead of clipping at the lower bound", () => {
    // 推荐值就是下限 0.05：以推荐值为中心的最小区间 [0.049, 0.051]
    // 会被夹紧截断为 [0.05, 0.051]（宽 0.001），应平移为 [0.05, 0.052]。
    const search = new SensitivitySearch(0.05, 800, "quick");
    search.initialCandidates();
    for (const [sensitivity, score] of [[0.05, 95], [0.051, 30], [0.06, 94]]) {
      search.completeCandidate(sensitivity, {
        flick: fakeFlick(score), tracking: fakeTracking(score), micro: fakeMicro(score),
      });
    }
    const rec = search.recommend();
    expect(rec.sensitivity).toBe(0.05);
    expect(rec.rangeMin).toBe(0.05);
    expect(rec.rangeMax).toBe(0.052);
    expect(roundSensitivity(rec.rangeMax - rec.rangeMin)).toBeGreaterThanOrEqual(0.002);
  });

  it("B7: a normal-width interval is left unchanged", () => {
    // 两个相近高分候选，区间宽 0.01（≥ 0.002），不应被重建改动。
    const search = new SensitivitySearch(0.35, 800, "quick");
    search.completeCandidate(0.35, { flick: fakeFlick(90), tracking: fakeTracking(90), micro: fakeMicro(90) });
    search.completeCandidate(0.36, { flick: fakeFlick(85), tracking: fakeTracking(85), micro: fakeMicro(85) });
    const rec = search.recommend();
    expect(rec.sensitivity).toBe(0.355);
    expect(rec.rangeMin).toBe(0.35);
    expect(rec.rangeMax).toBe(0.36);
  });

  it("refuses a recommendation when every candidate has zero weight", () => {
    const search = new SensitivitySearch(0.35, 800, "quick");
    for (const sens of search.initialCandidates()) {
      search.completeCandidate(sens, { flick: fakeFlick(0), tracking: fakeTracking(0), micro: fakeMicro(0) });
    }
    expect(search.recommend.bind(search)).toThrow("有效测试成绩不足");
  });
  function runToEnd(sens: number, dpi: number, picker: (s: number) => number) {
    const search = new SensitivitySearch(sens, dpi, "quick");
    let guard = 0;
    while (!search.isDone() && guard < 6) {
      guard++;
      const cands = stepRound(search);
      if (!cands) break;
      for (const s of cands) {
        const f = picker(s);
        search.completeCandidate(s, {
          flick: fakeFlick(f),
          tracking: fakeTracking(f),
          micro: fakeMicro(f),
        });
      }
    }
    return search.recommend();
  }

  it("recommendation sits inside the tested range and the range is sane", () => {
    const rec = runToEnd(0.35, 800, (s) => 100 - Math.abs(s - 0.32) * 80);
    expect(rec.sensitivity).toBeGreaterThan(0.25);
    expect(rec.sensitivity).toBeLessThan(0.45);
    expect(rec.rangeMin).toBeLessThanOrEqual(rec.sensitivity);
    expect(rec.rangeMax).toBeGreaterThanOrEqual(rec.sensitivity);
    expect(rec.rangeMin).toBeGreaterThan(0.1);
    expect(rec.rangeMax).toBeLessThan(1);
    expect(rec.dpi).toBe(800);
    expect(rec.eDpi).toBeCloseTo(rec.sensitivity * 800, 0);
  });

  it("recommendation is pulled toward the higher-scoring region", () => {
    // 最优方向在低灵敏度 → 推荐值应低于 base
    const rec = runToEnd(0.35, 800, (s) => 100 - Math.abs(s - 0.26) * 50);
    expect(rec.sensitivity).toBeLessThan(0.35);
  });

  it("confidence label mapping", () => {
    expect(labelFor(90)).toBe("High");
    expect(labelFor(75)).toBe("Medium-High");
    expect(labelFor(60)).toBe("Medium");
    expect(labelFor(40)).toBe("Low");
  });

  it("throws when no candidate finished", () => {
    const search = new SensitivitySearch(0.35, 800, "standard");
    expect(() => search.recommend()).toThrow();
  });

  it("single-candidate pool: confidence is capped and the range is non-degenerate", () => {
    const search = new SensitivitySearch(0.35, 800, "quick");
    for (const s of search.initialCandidates()) {
      const f = Math.abs(s - 0.28) < 0.0005 ? 90 : Math.abs(s - 0.35) < 0.0005 ? 70 : 60;
      search.completeCandidate(s, { flick: fakeFlick(f), tracking: fakeTracking(f), micro: fakeMicro(f) });
    }
    const rec = search.recommend();
    expect(rec.basisCount).toBe(1);
    // 单一候选时区间保持推荐值 ± 半宽，而不是退化为零宽
    expect(rec.rangeMin).toBeLessThan(rec.sensitivity);
    expect(rec.rangeMax).toBeGreaterThan(rec.sensitivity);
    // 依据不足：置信度最多到 Medium
    expect(rec.confidence).toBeLessThanOrEqual(55);
    expect(["Medium", "Low"]).toContain(rec.confidenceLabel);
  });

  it("an overly narrow pool range is penalized in confidence", () => {
    const search = new SensitivitySearch(0.35, 800, "quick");
    search.completeCandidate(0.35, { flick: fakeFlick(90), tracking: fakeTracking(90), micro: fakeMicro(90) });
    search.completeCandidate(0.351, { flick: fakeFlick(89), tracking: fakeTracking(89), micro: fakeMicro(89) });
    const rec = search.recommend();
    expect(rec.basisCount).toBe(2);
    // 两个几乎相同的候选 → 区间曾极窄（宽 0.001）；B7 以推荐值为中心
    // 重建为最小宽度 0.002，置信度仍被窄区间惩罚压低（低于 90 上限）
    expect(rec.rangeMax - rec.rangeMin).toBeCloseTo(0.002, 3);
    expect(rec.confidence).toBeLessThan(90);
  });

  it("keeps the recommended range inside the valid sensitivity bounds", () => {
    // 边界回归：单候选池的对称区间曾可能越出 [0.05, 5]，导致快照校验失败、结果无法写入历史
    const low = new SensitivitySearch(0.05, 800, "quick");
    for (const s of low.initialCandidates()) {
      const f = Math.abs(s - 0.05) < 0.0005 ? 90 : 60;
      low.completeCandidate(s, { flick: fakeFlick(f), tracking: fakeTracking(f), micro: fakeMicro(f) });
    }
    const recLow = low.recommend();
    expect(recLow.rangeMin).toBeGreaterThanOrEqual(0.05);
    expect(recLow.rangeMax).toBeLessThanOrEqual(5);
    expect(recLow.rangeMin).toBeLessThanOrEqual(recLow.sensitivity);
    expect(recLow.rangeMax).toBeGreaterThanOrEqual(recLow.sensitivity);

    const top = new SensitivitySearch(5, 800, "quick");
    for (const s of top.initialCandidates()) {
      const f = Math.abs(s - 5) < 0.0005 ? 90 : 60;
      top.completeCandidate(s, { flick: fakeFlick(f), tracking: fakeTracking(f), micro: fakeMicro(f) });
    }
    const recTop = top.recommend();
    expect(recTop.rangeMin).toBeGreaterThanOrEqual(0.05);
    expect(recTop.rangeMax).toBeLessThanOrEqual(5);
    expect(recTop.rangeMin).toBeLessThanOrEqual(recTop.sensitivity);
    expect(recTop.rangeMax).toBeGreaterThanOrEqual(recTop.sensitivity);
  });
});
