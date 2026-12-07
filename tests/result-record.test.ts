import { describe, expect, it } from "vitest";
import { bestMeasuredCandidate, formatMeasuredScore, historyRecordFromSnapshot } from "../lib/result-record";
import type { CandidateScore, SessionSnapshot } from "../types";

function makeCandidate(overrides: Partial<CandidateScore> = {}): CandidateScore {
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
    metrics: null,
    ...overrides,
  };
}

function makeSnapshot(best: CandidateScore): SessionSnapshot {
  return {
    id: "session-1",
    createdAt: 1780000000000,
    settings: { dpi: 800, baseSensitivity: 0.35, mode: "quick" },
    rounds: 2,
    candidates: [best],
    recommendation: {
      sensitivity: 0.341, rangeMin: 0.31, rangeMax: 0.37, dpi: 800, eDpi: 273,
      confidence: 45, confidenceLabel: "Low", basisCount: 1, basis: [0.35], reason: "",
    },
    profile: { flick: 80, tracking: 70, micro: 85, stability: 80, speed: 93, precision: 90 },
    calibration: null,
    analysis: [],
  };
}

describe("bestMeasuredCandidate", () => {
  it("returns null for an empty list", () => {
    expect(bestMeasuredCandidate([])).toBeNull();
  });

  it("picks the finished candidate with the highest overall score", () => {
    const low = makeCandidate({ sensitivity: 0.3, overallScore: 70 });
    const high = makeCandidate({ sensitivity: 0.35, overallScore: 85 });
    const mid = makeCandidate({ sensitivity: 0.4, overallScore: 80 });
    expect(bestMeasuredCandidate([low, high, mid])).toBe(high);
  });

  it("skips unfinished candidates even when their score is higher", () => {
    const unfinished = makeCandidate({ sensitivity: 0.3, overallScore: 99, finished: false });
    const finished = makeCandidate({ sensitivity: 0.35, overallScore: 78 });
    expect(bestMeasuredCandidate([unfinished, finished])).toBe(finished);
  });

  it("skips finished candidates whose overall score is null", () => {
    const unscored = makeCandidate({ sensitivity: 0.3, overallScore: null });
    expect(bestMeasuredCandidate([unscored])).toBeNull();
  });

  it("returns null when no candidate is both finished and scored", () => {
    const unfinished = makeCandidate({ overallScore: 99, finished: false });
    const unscored = makeCandidate({ overallScore: null });
    expect(bestMeasuredCandidate([unfinished, unscored])).toBeNull();
  });

  it("keeps the first candidate on a tie", () => {
    const first = makeCandidate({ sensitivity: 0.3, overallScore: 80 });
    const second = makeCandidate({ sensitivity: 0.35, overallScore: 80 });
    expect(bestMeasuredCandidate([first, second])).toBe(first);
  });
});

describe("formatMeasuredScore", () => {
  it("formats to one decimal place", () => {
    expect(formatMeasuredScore(78.46)).toBe("78.5");
    expect(formatMeasuredScore(78.44)).toBe("78.4");
    expect(formatMeasuredScore(100)).toBe("100.0");
    expect(formatMeasuredScore(0)).toBe("0.0");
    expect(formatMeasuredScore(0.05)).toBe("0.1");
  });
});

describe("historyRecordFromSnapshot", () => {
  it("copies identity, settings and recommendation, and rounds the best scores", () => {
    const best = makeCandidate({ flickScore: 82.6, trackingScore: 70.4, microScore: null, overallScore: 78.5 });
    const snapshot = makeSnapshot(best);
    const record = historyRecordFromSnapshot(snapshot, best);
    expect(record.id).toBe("session-1");
    expect(record.date).toBe(new Date(1780000000000).toISOString());
    expect(record.dpi).toBe(800);
    expect(record.baseSensitivity).toBe(0.35);
    expect(record.recommendedSensitivity).toBe(0.341);
    expect(record.rangeMin).toBe(0.31);
    expect(record.rangeMax).toBe(0.37);
    expect(record.eDpi).toBe(273);
    expect(record.flick).toBe(83);
    expect(record.tracking).toBe(70);
    // null 分数记为 0，与结果页的「—」显示不同：历史记录只存数字。
    expect(record.micro).toBe(0);
    expect(record.overall).toBe(79);
    expect(record.confidence).toBe(45);
    expect(record.confidenceLabel).toBe("Low");
    expect(record.rounds).toBe(2);
  });

  it("keeps the snapshot by reference", () => {
    const best = makeCandidate();
    const snapshot = makeSnapshot(best);
    expect(historyRecordFromSnapshot(snapshot, best).snapshot).toBe(snapshot);
  });
});
