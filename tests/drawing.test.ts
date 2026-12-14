import { describe, expect, it, vi } from "vitest";
import { drawTarget, type SceneTarget } from "../components/aim/Target";
import { drawCrosshair, CROSSHAIR_DEFAULTS } from "../components/aim/VirtualCrosshair";

// Node 环境下没有 document，sprite 不可用，应回退到直接绘制且不抛错。
function mockCtx() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    closePath: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fill: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage: vi.fn(),
    set strokeStyle(_v: string) {},
    set fillStyle(_v: string | CanvasGradient) {},
    set lineWidth(_v: number) {},
    set shadowColor(_v: string) {},
    set shadowBlur(_v: number) {},
    set globalAlpha(_v: number) {},
    set lineCap(_v: string) {},
  } as unknown as CanvasRenderingContext2D;
}

function target(kind: SceneTarget["kind"]): SceneTarget {
  return { id: 1, x: 100, y: 100, r: 36, kind, born: 0 };
}

describe("canvas drawing fallback (no DOM, no sprite)", () => {
  it("drawTarget draws flick/cal/micro targets directly", () => {
    for (const kind of ["flick", "cal", "micro"] as const) {
      const ctx = mockCtx();
      expect(() => drawTarget(ctx, target(kind), 1000)).not.toThrow();
      expect(ctx.arc).toHaveBeenCalled();
      expect(ctx.stroke).toHaveBeenCalled();
      expect(ctx.fill).toHaveBeenCalled();
      // 没有 sprite 时不应调用 drawImage
      expect(ctx.drawImage).not.toHaveBeenCalled();
    }
  });

  it("drawTarget draws the tracking target with a rotating gap arc", () => {
    const ctx = mockCtx();
    drawTarget(ctx, target("track"), 1000);
    expect(ctx.arc).toHaveBeenCalled();
    expect(ctx.stroke).toHaveBeenCalled();
  });

  it("drawTarget applies the spawn scale for a newborn target", () => {
    const ctx = mockCtx();
    drawTarget(ctx, { ...target("flick"), born: 900 }, 1000);
    // 出生 100ms：scale = 0.5 + 0.5×(0.1/0.22) ≈ 0.727，半径 ≈ 26.2
    const radii = (ctx.arc as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(
      (call) => call[2],
    );
    expect(radii).toContainEqual(expect.closeTo(36 * (0.5 + 0.5 * (0.1 / 0.22)), 1));
  });

  it("drawCrosshair draws directly without a sprite", () => {
    const ctx = mockCtx();
    expect(() => drawCrosshair(ctx, 50, 50, CROSSHAIR_DEFAULTS)).not.toThrow();
    expect(ctx.stroke).toHaveBeenCalled();
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it("drawCrosshair with non-default geometry falls back to direct drawing", () => {
    const ctx = mockCtx();
    drawCrosshair(ctx, 50, 50, { ...CROSSHAIR_DEFAULTS, gap: 10 });
    expect(ctx.stroke).toHaveBeenCalled();
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });
});
