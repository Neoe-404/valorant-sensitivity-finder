import { describe, expect, it } from "vitest";
import { hasMousePointer, readPointerCapabilities, type MediaQueryMatcher } from "../lib/pointer-support";

describe("hasMousePointer", () => {
  it("allows a desktop mouse (fine pointer)", () => {
    expect(hasMousePointer({ fine: true, coarse: false, hover: true })).toBe(true);
  });

  it("allows a hovering pointer even without a fine primary pointer", () => {
    // e.g. a device whose primary pointer is touch-class but hover is reported.
    expect(hasMousePointer({ fine: false, coarse: true, hover: true })).toBe(true);
  });

  it("allows a fine pointer even when hover is not reported", () => {
    expect(hasMousePointer({ fine: true, coarse: false, hover: false })).toBe(true);
  });

  it("blocks a genuinely touch-only device (coarse, no hover)", () => {
    expect(hasMousePointer({ fine: false, coarse: true, hover: false })).toBe(false);
  });

  it("blocks when no pointer capability is reported at all", () => {
    expect(hasMousePointer({ fine: false, coarse: false, hover: false })).toBe(false);
  });

  it("does not let a coarse pointer alone pass", () => {
    // The old check blocked on exactly this; the new rule must not be
    // fooled into treating coarse as mouse-capable.
    expect(hasMousePointer({ fine: false, coarse: true, hover: false })).toBe(false);
  });
});

describe("readPointerCapabilities", () => {
  it("maps each media query to its capability", () => {
    const matches: Record<string, boolean> = {
      "(pointer: fine)": false,
      "(pointer: coarse)": true,
      "(hover: hover)": false,
    };
    const matchMedia: MediaQueryMatcher = (query) => ({ matches: matches[query] ?? false });
    expect(readPointerCapabilities(matchMedia)).toEqual({ fine: false, coarse: true, hover: false });
  });

  it("reports a touchscreen laptop with a mouse as mouse-capable", () => {
    const matches: Record<string, boolean> = {
      "(pointer: fine)": true,
      "(pointer: coarse)": true,
      "(hover: hover)": true,
    };
    const matchMedia: MediaQueryMatcher = (query) => ({ matches: matches[query] ?? false });
    expect(hasMousePointer(readPointerCapabilities(matchMedia))).toBe(true);
  });

  it("reports a touch-only phone as blocked", () => {
    const matches: Record<string, boolean> = {
      "(pointer: fine)": false,
      "(pointer: coarse)": true,
      "(hover: hover)": false,
    };
    const matchMedia: MediaQueryMatcher = (query) => ({ matches: matches[query] ?? false });
    expect(hasMousePointer(readPointerCapabilities(matchMedia))).toBe(false);
  });
});
