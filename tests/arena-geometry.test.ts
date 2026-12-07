import { describe, expect, it } from "vitest";
import { arenaLayout, circleTouchesRect, isArenaPlayable, MIN_ARENA_HEIGHT, MIN_ARENA_WIDTH } from "../lib/arena-geometry";

describe("isArenaPlayable", () => {
  it("accepts the minimum size and anything larger", () => {
    expect(isArenaPlayable(MIN_ARENA_WIDTH, MIN_ARENA_HEIGHT)).toBe(true);
    expect(isArenaPlayable(1920, 1080)).toBe(true);
  });

  it("rejects either dimension below the minimum", () => {
    expect(isArenaPlayable(MIN_ARENA_WIDTH - 1, MIN_ARENA_HEIGHT)).toBe(false);
    expect(isArenaPlayable(MIN_ARENA_WIDTH, MIN_ARENA_HEIGHT - 1)).toBe(false);
    expect(isArenaPlayable(0, 0)).toBe(false);
  });

  it("rejects non-finite dimensions", () => {
    expect(isArenaPlayable(NaN, 180)).toBe(false);
    expect(isArenaPlayable(320, Infinity)).toBe(false);
    expect(isArenaPlayable(-320, 180)).toBe(false);
  });
});

describe("arenaLayout", () => {
  it("uses the viewport as-is without a reference size", () => {
    expect(arenaLayout(1024, 768)).toEqual({
      w: 1024, h: 768, scale: 1, displayWidth: 1024, displayHeight: 768, left: 0, top: 0,
    });
  });

  it("scales a smaller reference up to fill the viewport", () => {
    expect(arenaLayout(1920, 1080, { w: 1280, h: 720 })).toEqual({
      w: 1280, h: 720, scale: 1.5, displayWidth: 1920, displayHeight: 1080, left: 0, top: 0,
    });
  });

  it("scales a larger reference down and centres the leftover height", () => {
    expect(arenaLayout(800, 600, { w: 1600, h: 900 })).toEqual({
      w: 1600, h: 900, scale: 0.5, displayWidth: 800, displayHeight: 450, left: 0, top: 75,
    });
  });

  it("fits by the limiting dimension and centres the leftover width", () => {
    expect(arenaLayout(1000, 500, { w: 800, h: 800 })).toEqual({
      w: 800, h: 800, scale: 0.625, displayWidth: 500, displayHeight: 500, left: 250, top: 0,
    });
  });

  it("raises a too-small reference to the minimum playable size", () => {
    expect(arenaLayout(800, 600, { w: 100, h: 50 })).toEqual({
      w: MIN_ARENA_WIDTH, h: MIN_ARENA_HEIGHT, scale: 2.5,
      displayWidth: 800, displayHeight: 450, left: 0, top: 75,
    });
  });
});

describe("circleTouchesRect", () => {
  const rect = { left: 0, top: 0, right: 10, bottom: 10 };

  it("counts a circle whose centre is inside the rect", () => {
    expect(circleTouchesRect(5, 5, 1, rect)).toBe(true);
  });

  it("counts an exact edge touch and rejects a circle just beyond it", () => {
    expect(circleTouchesRect(15, 5, 5, rect)).toBe(true);
    expect(circleTouchesRect(16, 5, 5, rect)).toBe(false);
  });

  it("counts an exact corner touch and rejects a circle just beyond it", () => {
    // 到角 (10,10) 的距离平方为 18，半径 5 时 25 >= 18；半径 4 时 16 < 18。
    expect(circleTouchesRect(13, 13, 5, rect)).toBe(true);
    expect(circleTouchesRect(13, 13, 4, rect)).toBe(false);
    expect(circleTouchesRect(14, 14, 5, rect)).toBe(false);
  });

  it("handles a zero-radius circle as a point test", () => {
    expect(circleTouchesRect(5, 5, 0, rect)).toBe(true);
    expect(circleTouchesRect(15, 5, 0, rect)).toBe(false);
  });

  it("measures from the nearest edge, not the centre", () => {
    expect(circleTouchesRect(5, -3, 3, rect)).toBe(true);
    expect(circleTouchesRect(5, -3, 2, rect)).toBe(false);
  });
});
