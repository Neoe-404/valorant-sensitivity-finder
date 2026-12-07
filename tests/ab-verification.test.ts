import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AB_ARM_ORDER,
  AB_PROVISIONAL_MIN_ADVANTAGE,
  abArmMeans,
  abTradeoffs,
  abVerdictSummary,
  analyzeABRounds,
  buildABVerification,
} from "../lib/ab-verification";
import { isABVerification, isSessionSnapshot } from "../lib/validation";
import { addHistoryRecord, loadHistory, saveABVerification } from "../lib/storage";
import type {
  ABArmScores,
  ABRoundResult,
  ABVerification,
  HistoryRecord,
  SessionSnapshot,
} from "../types";

function scores(flick: number, tracking: number, micro: number, overall: number): ABArmScores {
  return { flick, tracking, micro, overall };
}

function round(round: 1 | 2, a: ABArmScores, b: ABArmScores): ABRoundResult {
  return { round, firstArm: round === 1 ? "A" : "B", a, b, overallDiff: b.overall - a.overall };
}

function makeVerification(overrides: Partial<ABVerification> = {}): ABVerification {
  return {
    completedAt: 1700000000000,
    originalSensitivity: 0.35,
    recommendedSensitivity: 0.32,
    armOrder: [...AB_ARM_ORDER],
    rounds: [
      round(1, scores(80, 80, 80, 80), scores(86, 86, 86, 86)),
      round(2, scores(80, 80, 80, 80), scores(86, 86, 86, 86)),
    ],
    verdict: "try",
    meanOverallDiff: 6,
    itemDiffs: { flick: 6, tracking: 6, micro: 6, overall: 6 },
    summary: "建议尝试候选值。",
    ...overrides,
  };
}

describe("AB_ARM_ORDER", () => {
  it("is ABBA: each arm tests once first and once second", () => {
    expect(AB_ARM_ORDER).toEqual(["A", "B", "B", "A"]);
    expect(AB_ARM_ORDER.filter((arm) => arm === "A")).toHaveLength(2);
    expect(AB_ARM_ORDER.filter((arm) => arm === "B")).toHaveLength(2);
  });

  it("provisional threshold is a single named constant above the search undecided gap", () => {
    // 搜索把 topGap < 2 当作胜负未分；阈值必须大于 2 才有意义。
    expect(AB_PROVISIONAL_MIN_ADVANTAGE).toBeGreaterThan(2);
  });
});

describe("analyzeABRounds", () => {
  it("clear advantage in both rounds -> try", () => {
    const analysis = analyzeABRounds([
      round(1, scores(80, 80, 80, 80), scores(88, 88, 88, 88)),
      round(2, scores(80, 80, 80, 80), scores(86, 86, 86, 86)),
    ]);
    expect(analysis.verdict).toBe("try");
    expect(analysis.meanOverallDiff).toBe(7);
    expect(analysis.consistent).toBe(true);
  });

  it("close scores -> keep", () => {
    const analysis = analyzeABRounds([
      round(1, scores(80, 80, 80, 80), scores(82, 82, 82, 82)),
      round(2, scores(80, 80, 80, 80), scores(81, 81, 81, 81)),
    ]);
    expect(analysis.verdict).toBe("keep");
    expect(analysis.meanOverallDiff).toBe(1.5);
  });

  it("candidate clearly worse in both rounds -> keep", () => {
    const analysis = analyzeABRounds([
      round(1, scores(88, 88, 88, 88), scores(80, 80, 80, 80)),
      round(2, scores(86, 86, 86, 86), scores(80, 80, 80, 80)),
    ]);
    expect(analysis.verdict).toBe("keep");
    expect(analysis.meanOverallDiff).toBe(-7);
  });

  it("rounds disagree beyond the threshold -> uncertain", () => {
    const analysis = analyzeABRounds([
      round(1, scores(80, 80, 80, 80), scores(89, 89, 89, 89)),
      round(2, scores(89, 89, 89, 89), scores(80, 80, 80, 80)),
    ]);
    expect(analysis.verdict).toBe("uncertain");
    expect(analysis.consistent).toBe(false);
  });

  it("rounds disagree only at noise level -> keep, not uncertain", () => {
    const analysis = analyzeABRounds([
      round(1, scores(80, 80, 80, 80), scores(83, 83, 83, 83)),
      round(2, scores(82, 82, 82, 82), scores(80, 80, 80, 80)),
    ]);
    expect(analysis.verdict).toBe("keep");
    expect(analysis.consistent).toBe(false);
  });

  it("exactly at the threshold counts as a clear advantage", () => {
    const analysis = analyzeABRounds([
      round(1, scores(80, 80, 80, 80), scores(85, 85, 85, 85)),
      round(2, scores(80, 80, 80, 80), scores(85, 85, 85, 85)),
    ]);
    expect(analysis.meanOverallDiff).toBe(AB_PROVISIONAL_MIN_ADVANTAGE);
    expect(analysis.verdict).toBe("try");
  });

  it("zero diffs in both rounds -> keep", () => {
    const analysis = analyzeABRounds([
      round(1, scores(80, 80, 80, 80), scores(80, 80, 80, 80)),
      round(2, scores(80, 80, 80, 80), scores(80, 80, 80, 80)),
    ]);
    expect(analysis.verdict).toBe("keep");
    expect(analysis.consistent).toBe(true);
    expect(analysis.meanOverallDiff).toBe(0);
  });

  it("computes per-item diffs as B minus A averaged over rounds", () => {
    const analysis = analyzeABRounds([
      round(1, scores(70, 80, 90, 80), scores(76, 82, 88, 82)),
      round(2, scores(70, 80, 90, 80), scores(74, 78, 92, 78)),
    ]);
    expect(analysis.itemDiffs).toEqual({ flick: 5, tracking: 0, micro: 0, overall: 0 });
  });
});

describe("abTradeoffs and abVerdictSummary", () => {
  it("names gains and losses per item and states benefit vs cost", () => {
    const analysis = analyzeABRounds([
      round(1, scores(84, 74, 80, 80), scores(80, 80, 80, 80)),
      round(2, scores(84, 74, 80, 80), scores(80, 80, 80, 80)),
    ]);
    const { gains, losses } = abTradeoffs(analysis.itemDiffs);
    expect(gains.map((g) => g.item)).toEqual(["tracking"]);
    expect(losses.map((l) => l.item)).toEqual(["flick"]);
    const summary = abVerdictSummary(analysis);
    expect(summary).toContain("建议先保留原值");
    expect(summary).toContain("跟枪更稳");
    expect(summary).toContain("甩枪更慢");
    expect(summary).toContain("没有显示出一致的综合优势");
  });

  it("try summary states the advantage and any cost", () => {
    const analysis = analyzeABRounds([
      round(1, scores(80, 80, 80, 80), scores(78, 90, 88, 88)),
      round(2, scores(80, 80, 80, 80), scores(78, 90, 88, 88)),
    ]);
    const summary = abVerdictSummary(analysis);
    expect(summary).toContain("建议尝试候选值");
    expect(summary).toContain("跟枪更稳");
    expect(summary).toContain("代价是甩枪更慢");
  });

  it("uncertain summary asks for a retest on another day", () => {
    const analysis = analyzeABRounds([
      round(1, scores(80, 80, 80, 80), scores(89, 89, 89, 89)),
      round(2, scores(89, 89, 89, 89), scores(80, 80, 80, 80)),
    ]);
    const summary = abVerdictSummary(analysis);
    expect(summary).toContain("暂不确定，建议复测");
    expect(summary).toContain("换一天再测一次");
  });

  it("abArmMeans averages each arm across rounds", () => {
    const rounds = [
      round(1, scores(70, 80, 90, 80), scores(76, 82, 88, 82)),
      round(2, scores(70, 80, 90, 80), scores(74, 78, 92, 78)),
    ];
    expect(abArmMeans(rounds)).toEqual({
      a: { flick: 70, tracking: 80, micro: 90, overall: 80 },
      b: { flick: 75, tracking: 80, micro: 90, overall: 80 },
    });
  });
});

describe("buildABVerification", () => {
  it("assembles verdict, diffs and summary from rounds", () => {
    const built = buildABVerification({
      completedAt: 1700000000000,
      originalSensitivity: 0.35,
      recommendedSensitivity: 0.32,
      rounds: [
        round(1, scores(80, 80, 80, 80), scores(86, 86, 86, 86)),
        round(2, scores(80, 80, 80, 80), scores(86, 86, 86, 86)),
      ],
    });
    expect(built.verdict).toBe("try");
    expect(built.meanOverallDiff).toBe(6);
    expect(built.armOrder).toEqual(AB_ARM_ORDER);
    expect(built.summary).toContain("建议尝试候选值");
    expect(isABVerification(built)).toBe(true);
  });
});

describe("isABVerification", () => {
  it("accepts a well-formed verification and rejects malformed ones", () => {
    expect(isABVerification(makeVerification())).toBe(true);
    expect(isABVerification(makeVerification({ verdict: "maybe" as never }))).toBe(false);
    expect(isABVerification(makeVerification({ armOrder: ["A", "B", "A"] as never }))).toBe(false);
    expect(isABVerification(makeVerification({ armOrder: ["A", "A", "A", "B"] as never }))).toBe(
      false,
    );
    expect(
      isABVerification(makeVerification({ rounds: [makeVerification().rounds[0]] as never })),
    ).toBe(false);
    expect(isABVerification(makeVerification({ originalSensitivity: 0 as never }))).toBe(false);
    expect(isABVerification(makeVerification({ summary: "" }))).toBe(false);
    expect(isABVerification(makeVerification({ meanOverallDiff: 101 }))).toBe(false);
    expect(isABVerification(null)).toBe(false);
  });
});

const validSnapshot: SessionSnapshot = {
  id: "snap-1",
  createdAt: 1700000000000,
  settings: { dpi: 800, baseSensitivity: 0.35, mode: "standard" },
  rounds: 2,
  candidates: [
    {
      sensitivity: 0.28,
      multiplier: 0.8,
      round: 1,
      orderInRound: 0,
      testsCompleted: 3,
      flickScore: 80,
      trackingScore: 82,
      microScore: 78,
      consistencyScore: 97,
      overallScore: 81,
      confidence: 0.5,
      finished: true,
      metrics: null,
    },
  ],
  recommendation: {
    sensitivity: 0.32,
    rangeMin: 0.28,
    rangeMax: 0.36,
    dpi: 800,
    eDpi: 256,
    confidence: 80,
    confidenceLabel: "Medium-High",
    basisCount: 1,
    basis: [0.28],
    reason: "test",
  },
  profile: { flick: 80, tracking: 82, micro: 78, stability: 90, speed: 70, precision: 75 },
  analysis: [{ severity: "info", title: "t", text: "x" }],
  calibration: null,
};

describe("isSessionSnapshot with abVerification", () => {
  it("old snapshots without the field still pass", () => {
    expect(isSessionSnapshot(validSnapshot)).toBe(true);
    expect(isSessionSnapshot({ ...validSnapshot, abVerification: undefined })).toBe(true);
  });

  it("accepts a snapshot carrying a valid verification", () => {
    expect(isSessionSnapshot({ ...validSnapshot, abVerification: makeVerification() })).toBe(true);
  });

  it("rejects a snapshot carrying a malformed verification", () => {
    expect(
      isSessionSnapshot({
        ...validSnapshot,
        abVerification: makeVerification({ verdict: "maybe" as never }),
      }),
    ).toBe(false);
  });
});

/** 在 node 环境安装 window.localStorage 桩 */
function installLocalStorage(store: Map<string, string>) {
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } satisfies Storage;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage },
  });
}

function uninstallWindow() {
  delete (globalThis as { window?: unknown }).window;
}

function fakeRecord(id: string): HistoryRecord {
  return {
    id,
    date: new Date(1700000000000).toISOString(),
    dpi: 800,
    baseSensitivity: 0.35,
    recommendedSensitivity: 0.32,
    rangeMin: 0.28,
    rangeMax: 0.36,
    eDpi: 256,
    flick: 80,
    tracking: 82,
    micro: 78,
    overall: 81,
    confidence: 80,
    confidenceLabel: "Medium-High",
    rounds: 2,
    snapshot: validSnapshot,
  };
}

describe("saveABVerification", () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    installLocalStorage(store);
  });
  afterEach(() => {
    uninstallWindow();
  });

  it("attaches the verification to the existing record without adding one", () => {
    expect(addHistoryRecord(fakeRecord("snap-1"))).not.toBeNull();
    const verification = makeVerification();
    expect(saveABVerification("snap-1", verification)).toBe(true);
    const history = loadHistory();
    expect(history).toHaveLength(1);
    expect(history[0].snapshot.abVerification).toEqual(verification);
    expect(history[0].recommendedSensitivity).toBe(0.32);
  });

  it("returns false for a missing record or an invalid verification", () => {
    expect(saveABVerification("missing", makeVerification())).toBe(false);
    expect(addHistoryRecord(fakeRecord("snap-1"))).not.toBeNull();
    expect(saveABVerification("snap-1", makeVerification({ summary: "" }))).toBe(false);
    expect(loadHistory()[0].snapshot.abVerification).toBeUndefined();
  });
});
