import { describe, it, expect } from "vitest";
import { analyzeResult, buildAimProfile, buildAnalysis } from "../lib/analysis-engine";
import type { CandidateScore, CandidateMetrics, SessionSnapshot } from "../types";

function makeCandidate(overrides: Partial<CandidateScore> = {}, metrics: Partial<CandidateMetrics> = {}): CandidateScore {
  return {
    sensitivity: 0.35,
    multiplier: 1,
    round: 1,
    orderInRound: 0,
    testsCompleted: 3,
    flickScore: 80,
    trackingScore: 70,
    microScore: 85,
    consistencyScore: 80,
    overallScore: 78,
    confidence: 0.7,
    finished: true,
    metrics: {
      overshootRate: 0.1,
      undershootRate: 0.1,
      missRate: 0,
      avgCorrections: 1,
      avgTimeToTarget: 420,
      flickAccuracy: 0.95,
      ...metrics,
    },
    ...overrides,
  };
}

function analysisFor(best: CandidateScore, recommendation = best.sensitivity) {
  return buildAnalysis({ baseSensitivity: 0.35, best, rounds: 2, calibration: null }, recommendation);
}

describe("analysis engine", () => {
  it("profile numbers are derived from real scores", () => {
    const best = makeCandidate();
    const profile = buildAimProfile({
      baseSensitivity: 0.35,
      best,
      rounds: 3,
      calibration: { avgMoveSpeed: 1800, avgClickDelay: 250, clicks: 6, hitRate: 1, moveSpeedBasis: "movement" },
    });
    expect(profile.flick).toBe(80);
    expect(profile.tracking).toBe(70);
    expect(profile.micro).toBe(85);
    // 速度画像：100 - (420-380)/6 = 93.33，纯移动速度 1800 px/s 在新基准下 +5。
    expect(profile.speed).toBe(98);
    expect(profile.speed).toBeGreaterThan(0);
    expect(profile.speed).toBeLessThanOrEqual(100);
    expect(profile.precision).toBeGreaterThan(0);
  });

  it("applies the calibration correction on the movement-time basis", () => {
    const input = { baseSensitivity: 0.35, best: makeCandidate(), rounds: 2, calibration: null };
    const withoutCalibration = buildAimProfile(input);
    expect(withoutCalibration.speed).toBe(93); // 100 - (420-380)/6
    // 纯移动速度 2400 px/s：+15 封顶；600 px/s：-15 封顶。
    const fast = { avgMoveSpeed: 2400, avgClickDelay: 500, clicks: 6, hitRate: 1, moveSpeedBasis: "movement" as const };
    expect(buildAimProfile({ ...input, calibration: fast }).speed).toBe(100);
    const slow = { avgMoveSpeed: 600, avgClickDelay: 500, clicks: 6, hitRate: 1, moveSpeedBasis: "movement" as const };
    expect(buildAimProfile({ ...input, calibration: slow }).speed).toBe(78);
    // 1500 px/s 为新基准中位：修正为 0，与无校准一致。
    const median = { avgMoveSpeed: 1500, avgClickDelay: 500, clicks: 6, hitRate: 1, moveSpeedBasis: "movement" as const };
    expect(buildAimProfile({ ...input, calibration: median })).toEqual(withoutCalibration);
  });

  it("keeps the old pivot for legacy calibration records without a speed basis", () => {
    const input = { baseSensitivity: 0.35, best: makeCandidate(), rounds: 2, calibration: null };
    const withoutCalibration = buildAimProfile(input);
    // 旧纪录的速度按点击延迟算，900 px/s 在旧基准下 +10；同一数值在新基准下会是 -10，
    // 回放时必须沿用旧基准，历史画像才不变。
    const legacy = buildAimProfile({ ...input, calibration: { avgMoveSpeed: 900, avgClickDelay: 250, clicks: 6, hitRate: 1 } });
    expect(legacy.speed).toBe(100); // 93.33 + 10 → 103.33 → 100
    const sameSpeedNewBasis = buildAimProfile({
      ...input,
      calibration: { avgMoveSpeed: 900, avgClickDelay: 250, clicks: 6, hitRate: 1, moveSpeedBasis: "movement" },
    });
    expect(sameSpeedNewBasis.speed).toBe(83); // 93.33 - 10 → 83.33 → 83
    expect(legacy).not.toEqual(sameSpeedNewBasis);
    // 旧基准中位 600 px/s：修正为 0。
    expect(buildAimProfile({ ...input, calibration: { avgMoveSpeed: 600, avgClickDelay: 250, clicks: 6, hitRate: 1 } }))
      .toEqual(withoutCalibration);
  });

  it("high overshoot triggers a warning", () => {
    const best = makeCandidate({}, { overshootRate: 0.6, undershootRate: 0.1 });
    const items = analysisFor(best);
    const warn = items.find((i) => i.title.includes("过冲"));
    expect(warn).toBeDefined();
    expect(warn?.severity).toBe("warn");
  });

  it("high undershoot triggers a warning", () => {
    const best = makeCandidate({}, { overshootRate: 0.1, undershootRate: 0.7 });
    const items = analysisFor(best);
    const warn = items.find((i) => i.title.includes("欠冲"));
    expect(warn).toBeDefined();
    expect(warn?.severity).toBe("warn");
  });

  it("uses the recommendation when it differs in direction from the highest-scoring candidate", () => {
    const low = makeCandidate({ sensitivity: 0.28 });
    const [increase] = analysisFor(low, 0.37);
    expect(increase.title).toContain("提高");
    expect(increase.text).toContain("0.370");

    const high = makeCandidate({ sensitivity: 0.42 });
    const [decrease] = analysisFor(high, 0.33);
    expect(decrease.title).toContain("降低");
    expect(decrease.text).toContain("0.330");
  });

  it("tracking weak + micro strong → tracking advice", () => {
    const best = makeCandidate({ trackingScore: 50, microScore: 88 });
    const items = analysisFor(best);
    expect(items.some((i) => i.title.includes("跟踪稳定性"))).toBe(true);
  });

  it("does not praise target acquisition when none of the flick attempts hit", () => {
    const best = makeCandidate({ flickScore: 0 }, { flickAccuracy: 0, missRate: 1, overshootRate: 0, undershootRate: 0 });
    expect(analysisFor(best).some((item) => item.title === "一次性到位能力不错")).toBe(false);
  });

  it("derives speed from the measured flick timing when calibration has no clicks", () => {
    const input = { baseSensitivity: 0.35, best: makeCandidate(), rounds: 2, calibration: null };
    const withoutCalibration = buildAimProfile(input);
    const emptyCalibration = { avgMoveSpeed: 1200, avgClickDelay: 0, clicks: 0, hitRate: 0 };
    expect(buildAimProfile({ ...input, calibration: emptyCalibration })).toEqual(withoutCalibration);
  });

  it("updates a historic interpretation using its saved recommendation and actual measured scores", () => {
    const unfinished = makeCandidate({ sensitivity: 0.36, overallScore: 99, finished: false });
    const best = makeCandidate({ sensitivity: 0.37, overallScore: 89 });
    const other = makeCandidate({ sensitivity: 0.31, overallScore: 86 });
    const snapshot: SessionSnapshot = {
      id: "history-1",
      createdAt: 0,
      settings: { dpi: 800, baseSensitivity: 0.35, mode: "quick" },
      rounds: 2,
      candidates: [unfinished, best, other],
      recommendation: {
        sensitivity: 0.341, rangeMin: 0.31, rangeMax: 0.37, dpi: 800, eDpi: 273,
        confidence: 45, confidenceLabel: "Low", basisCount: 2, basis: [0.37, 0.31], reason: "",
      },
      profile: buildAimProfile({ best, baseSensitivity: 0.35, rounds: 2, calibration: null }),
      calibration: null,
      analysis: [{ severity: "info", title: "建议略微提高灵敏度", text: "旧建议" }],
    };
    const display = analyzeResult(snapshot);
    expect(display.best).toBe(best);
    expect(display.analysis[0].title).toBe("推荐值接近当前灵敏度");
    expect(display.analysis[0].text).toContain("0.341");
    expect(snapshot.analysis[0].text).toBe("旧建议");

    const legacy = {
      ...snapshot,
      calibration: { avgMoveSpeed: 1200, avgClickDelay: 0, clicks: 0, hitRate: 0 },
      profile: { ...snapshot.profile, speed: 100 },
    };
    const corrected = analyzeResult(legacy);
    expect(corrected.calibration).toBeNull();
    expect(corrected.profile).toEqual(snapshot.profile);
  });
});

describe("analyzeResult empty calibration", () => {
  // 空校准指 calibration.clicks === 0（用户跳过校准后旧纪录的保存形态）：
  // finalize 现在保存前已把空校准归一为 null，所以该分支只对历史纪录生效。
  // 其行为是：校准按“无校准”处理（结果页显示“本次无校准数据”，不渲染
  // 校准卡片），且只重算画像里的 speed——用纯甩枪耗时推导，忽略校准里
  // 可能残留的无效 avgMoveSpeed；画像其余字段保持原样。
  function makeSnapshot(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
    const best = makeCandidate();
    return {
      id: "history-empty-cal",
      createdAt: 0,
      settings: { dpi: 800, baseSensitivity: 0.35, mode: "quick" },
      rounds: 2,
      candidates: [best],
      recommendation: {
        sensitivity: 0.341, rangeMin: 0.31, rangeMax: 0.37, dpi: 800, eDpi: 273,
        confidence: 45, confidenceLabel: "Low", basisCount: 2, basis: [0.37, 0.31], reason: "",
      },
      profile: { flick: 80, tracking: 70, micro: 85, stability: 80, speed: 93, precision: 90 },
      calibration: { avgMoveSpeed: 0, avgClickDelay: 0, clicks: 0, hitRate: 0 },
      analysis: [],
      ...overrides,
    };
  }

  it("nulls an empty calibration and repairs a stale stored speed from flick timing only", () => {
    // 旧纪录残留了无效的纯移动速度 2400 px/s（若被采纳会 +15 封顶到 100），
    // 且存下的 speed 是 100；重算只用甩枪耗时：100 - (420-380)/6 ≈ 93。
    const snapshot = makeSnapshot({
      calibration: { avgMoveSpeed: 2400, avgClickDelay: 500, clicks: 0, hitRate: 0, moveSpeedBasis: "movement" },
      profile: { flick: 80, tracking: 70, micro: 85, stability: 80, speed: 100, precision: 90 },
    });
    const result = analyzeResult(snapshot);
    expect(result.calibration).toBeNull();
    expect(result.profile).toEqual({ flick: 80, tracking: 70, micro: 85, stability: 80, speed: 93, precision: 90 });
    expect(result.best?.sensitivity).toBe(0.35);
  });

  it("leaves the profile untouched when the stored speed already matches the flick-only value", () => {
    const snapshot = makeSnapshot();
    const result = analyzeResult(snapshot);
    expect(result.calibration).toBeNull();
    expect(result.profile).toEqual(snapshot.profile);
  });

  it("does not recompute the profile when the best candidate has no metrics", () => {
    const snapshot = makeSnapshot({
      candidates: [makeCandidate({ metrics: null })],
      profile: { flick: 80, tracking: 70, micro: 85, stability: 80, speed: 100, precision: 90 },
    });
    const result = analyzeResult(snapshot);
    expect(result.calibration).toBeNull();
    expect(result.profile).toBe(snapshot.profile);
  });

  it("does not touch a stored profile when the calibration has clicks", () => {
    // 边界：修复只针对空校准；有真实校准样本的历史画像保持原样（旧基准
    // 回放时速度不得重算），即使存下的 speed 与当前规则算出的不一致。
    const calibration = { avgMoveSpeed: 2400, avgClickDelay: 500, clicks: 6, hitRate: 1, moveSpeedBasis: "movement" as const };
    const snapshot = makeSnapshot({
      calibration,
      profile: { flick: 80, tracking: 70, micro: 85, stability: 80, speed: 100, precision: 90 },
    });
    const result = analyzeResult(snapshot);
    expect(result.calibration).toBe(calibration);
    expect(result.profile).toBe(snapshot.profile);
  });

  it("falls back to the recommendation-only analysis when no candidate finished", () => {
    const snapshot = makeSnapshot({ candidates: [makeCandidate({ finished: false, overallScore: 99 })] });
    const result = analyzeResult(snapshot);
    expect(result.best).toBeNull();
    expect(result.calibration).toBeNull();
    expect(result.profile).toBe(snapshot.profile);
    expect(result.analysis).toHaveLength(1);
    expect(result.analysis[0].title).toBe("推荐值接近当前灵敏度");
  });
});
