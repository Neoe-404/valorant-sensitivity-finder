import { describe, expect, it } from "vitest";
import { clamp, consistencyAcross, cv, mean, median, percentile, roundTo, standardDeviation } from "../lib/statistics";

describe("mean", () => {
  it("averages values", () => {
    expect(mean([10, 20, 30])).toBe(20);
    expect(mean([-5, 5])).toBe(0);
    expect(mean([7])).toBe(7);
  });

  it("returns 0 for an empty list", () => {
    expect(mean([])).toBe(0);
  });
});

describe("median", () => {
  it("returns the middle value for an odd count", () => {
    expect(median([3, 1, 2])).toBe(2);
  });

  it("averages the two middle values for an even count", () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it("does not mutate the input order", () => {
    const values = [3, 1, 2];
    expect(median(values)).toBe(2);
    expect(values).toEqual([3, 1, 2]);
  });

  it("returns 0 for an empty list", () => {
    expect(median([])).toBe(0);
  });
});

describe("standardDeviation", () => {
  it("computes the population standard deviation", () => {
    // 经典示例：均值 5，平方偏差和 32，方差 4，标准差 2。
    expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
  });

  it("returns 0 for identical values and for a single value", () => {
    expect(standardDeviation([5, 5, 5])).toBe(0);
    expect(standardDeviation([42])).toBe(0);
  });

  it("returns 0 for an empty list", () => {
    expect(standardDeviation([])).toBe(0);
  });
});

describe("cv", () => {
  it("divides the standard deviation by the mean", () => {
    expect(cv([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(0.4, 10);
  });

  it("returns 0 for identical values", () => {
    expect(cv([10, 10, 10])).toBe(0);
  });

  it("returns 0 when the mean is 0 instead of dividing by zero", () => {
    expect(cv([0, 0, 0])).toBe(0);
    expect(cv([-10, 10])).toBe(0);
  });
});

describe("clamp", () => {
  it("passes through values inside the range", () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it("clamps to the bounds", () => {
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });

  it("keeps values exactly on a bound", () => {
    expect(clamp(0, 0, 10)).toBe(0);
    expect(clamp(10, 0, 10)).toBe(10);
  });
});

describe("percentile", () => {
  it("interpolates linearly between neighbours", () => {
    expect(percentile([0, 10, 20, 30], 50)).toBe(15);
    expect(percentile([0, 10, 20, 30], 25)).toBe(7.5);
  });

  it("returns the min at 0 and the max at 100", () => {
    expect(percentile([3, 1, 2], 0)).toBe(1);
    expect(percentile([3, 1, 2], 100)).toBe(3);
  });

  it("sorts the input and returns the single value for a one-item list", () => {
    expect(percentile([3, 1, 2], 50)).toBe(2);
    expect(percentile([5], 50)).toBe(5);
  });

  it("clamps out-of-range percentiles to the ends", () => {
    expect(percentile([0, 10], -20)).toBe(0);
    expect(percentile([0, 10], 120)).toBe(10);
  });

  it("returns 0 for an empty list", () => {
    expect(percentile([], 50)).toBe(0);
  });
});

describe("roundTo", () => {
  it("rounds to 3 decimals by default", () => {
    expect(roundTo(1.23456)).toBe(1.235);
    expect(roundTo(1.23444)).toBe(1.234);
  });

  it("rounds to the requested decimals", () => {
    expect(roundTo(1.23456, 2)).toBe(1.23);
    expect(roundTo(1.23456, 0)).toBe(1);
    expect(roundTo(2.5, 0)).toBe(3);
  });
});

describe("consistencyAcross", () => {
  it("scores identical test scores as fully consistent", () => {
    expect(consistencyAcross(80, 80, 80)).toBe(100);
  });

  it("penalises spread between the three scores", () => {
    // 均值 50，标准差约 40.82，100 × (1 - 40.82/45) ≈ 9.28。
    expect(consistencyAcross(0, 50, 100)).toBeCloseTo(9.278, 2);
    // 均值 80，标准差约 8.16，100 × (1 - 8.16/45) ≈ 81.86。
    expect(consistencyAcross(70, 80, 90)).toBeCloseTo(81.856, 2);
  });

  it("floors at 0 for a very large spread", () => {
    expect(consistencyAcross(0, 100, 0)).toBe(0);
    expect(consistencyAcross(100, 0, 100)).toBe(0);
  });
});
