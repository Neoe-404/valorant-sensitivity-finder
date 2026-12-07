import { describe, expect, it } from "vitest";
import {
  eDpi,
  sensitivityMultiplier,
  virtualSensitivityScale,
  virtualSensitivityScaleY,
  verticalFovDegrees,
  horizontalFovDegrees,
  angleToPixelsX,
  angleToPixelsY,
  pixelsToAngleX,
  pixelsToAngleY,
  cmPer360,
  DEGREES_PER_COUNT_PER_SENS,
  VALORANT_H_FOV,
  VALORANT_V_FOV,
  LARGE_ANGLE_THRESHOLD_DEGREES,
} from "../lib/mouse-math";

describe("mouse-math: eDPI & multiplier", () => {
  it("eDpi = dpi * sensitivity", () => {
    expect(eDpi(800, 0.35)).toBe(280);
    expect(eDpi(1600, 0.175)).toBe(280); // 等效 eDPI
  });

  it("sensitivityMultiplier = candidate / base", () => {
    expect(sensitivityMultiplier(0.28, 0.35)).toBeCloseTo(0.8, 5);
    expect(sensitivityMultiplier(0.42, 0.35)).toBeCloseTo(1.2, 5);
    expect(sensitivityMultiplier(0.35, 0)).toBe(1); // 退化保护
  });

  it("相同物理距离在等效 eDPI 下产生相同位移", () => {
    const a = virtualSensitivityScale(0.35, 800, 1920);
    const b = virtualSensitivityScale(0.175, 1600, 1920);
    // 移动一英寸：1600 DPI 会产生两倍 count，故每 count 倍率应减半。
    expect(800 * a).toBeCloseTo(1600 * b, 8);
    expect(a).toBeCloseTo(0.456699, 5);
    expect(virtualSensitivityScale(0.35, 1600, 1920)).toBeCloseTo(a, 8);
  });

  it("scale 与游戏灵敏度、画布宽度线性相关", () => {
    const s1 = virtualSensitivityScale(0.35, 800, 1920);
    const s2 = virtualSensitivityScale(0.7, 800, 1920); // 2x sens
    expect(s2 / s1).toBeCloseTo(2, 5);
    const s3 = virtualSensitivityScale(0.35, 800, 2560); // 更宽屏
    expect(s3 / s1).toBeCloseTo(2560 / 1920, 5);
  });

  it("0.07°/count 常数：360° 距离符合常见职业值", () => {
    expect(DEGREES_PER_COUNT_PER_SENS).toBeCloseTo(0.07, 3);
    expect(VALORANT_H_FOV).toBe(103);
    // counts for 360° = 360 / (0.07 * sens)，@800DPI 0.35
    const counts = 360 / (DEGREES_PER_COUNT_PER_SENS * 0.35);
    const cm = (counts / 800) * 2.54;
    expect(cm).toBeGreaterThan(35);
    expect(cm).toBeLessThan(60);
    expect(cmPer360(800, 0.35)).toBeCloseTo(cm, 6);
  });

  it("vertical scale uses vertical FOV, not the horizontal 103°", () => {
    // 16:9 1080p：vFOV ≈ 70.53°，纵向约 15.3 px/度，横向约 18.6 px/度
    expect(verticalFovDegrees(1920, 1080)).toBeCloseTo(70.53, 2);
    const sx = virtualSensitivityScale(0.35, 800, 1920);
    const sy = virtualSensitivityScaleY(0.35, 800, 1920, 1080);
    expect(sx).toBeCloseTo(0.4567, 4);
    // 纵向每 count 像素 = 0.35×0.07×1080/70.53 ≈ 0.375，约为横向的 0.82 倍
    expect(sy).toBeCloseTo(0.375, 3);
    expect(sy / sx).toBeCloseTo(0.821, 2);
    // 方屏下纵横视场角相同，两系数应相等（横向需传高度才能按方屏算 hFOV；
    // 不传高度时默认按 16:9 计，见 Round 4）
    expect(virtualSensitivityScaleY(0.35, 800, 1080, 1080)).toBeCloseTo(
      virtualSensitivityScale(0.35, 800, 1080, 1080), 8);
    // 纵向同样与灵敏度线性相关、与 DPI 无关
    expect(virtualSensitivityScaleY(0.7, 800, 1920, 1080) / sy).toBeCloseTo(2, 5);
    expect(virtualSensitivityScaleY(0.35, 1600, 1920, 1080)).toBeCloseTo(sy, 8);
    expect(virtualSensitivityScaleY(0, 800, 1920, 1080)).toBe(1);
  });

  it("Round 4: horizontal FOV is derived from vertical FOV and aspect ratio", () => {
    // vFOV 是固定基准：由 16:9 下 hFOV 103° 反推，≈ 70.53°
    expect(VALORANT_V_FOV).toBeCloseTo(70.53, 2);
    expect(verticalFovDegrees(1920, 1080)).toBeCloseTo(70.53, 2);
    // vFOV 不随宽高比变化（旧实现在 21:9 下会错误地算出约 55.9°）
    expect(verticalFovDegrees(2560, 1080)).toBeCloseTo(70.53, 2);
    expect(verticalFovDegrees(3440, 1440)).toBeCloseTo(70.53, 2);
    // 16:9 下 hFOV 恰好回到 103°，与旧写死值一致
    expect(horizontalFovDegrees(1920, 1080)).toBeCloseTo(103, 8);
    expect(horizontalFovDegrees(1280, 720)).toBeCloseTo(103, 8);
    // 21:9 下 hFOV 约 118.4°，32:9 下约 136.6°
    expect(horizontalFovDegrees(2560, 1080)).toBeCloseTo(118.36, 2);
    expect(horizontalFovDegrees(3440, 1440)).toBeCloseTo(118.75, 2);
    expect(horizontalFovDegrees(5120, 1440)).toBeCloseTo(136.62, 2);
    // 方屏下纵横 FOV 相等
    expect(horizontalFovDegrees(1080, 1080)).toBeCloseTo(70.53, 2);
    // 无效宽高比退回 16:9 参考值
    expect(horizontalFovDegrees(0, 1080)).toBe(103);
    expect(horizontalFovDegrees(1920, 0)).toBe(103);
    expect(horizontalFovDegrees(NaN, 1080)).toBe(103);
  });

  it("Round 4: 16:9 scale unchanged, 21:9 scale uses the wider FOV", () => {
    // 旧写死 103° 的值：0.35 × 0.07 × 1920 / 103
    const old169 = (0.35 * DEGREES_PER_COUNT_PER_SENS * 1920) / 103;
    const s169 = virtualSensitivityScale(0.35, 800, 1920, 1080);
    expect(s169).toBeCloseTo(old169, 10);
    expect(s169).toBeCloseTo(0.456699, 5);
    // 未传高度时仍按 16:9 计，旧的三参数调用不受影响
    expect(virtualSensitivityScale(0.35, 800, 1920)).toBeCloseTo(old169, 10);
    // 21:9：FOV 更宽，每度像素更多，但增幅小于宽度的增幅
    // （2560/118.36）/（1920/103）≈ 1.1603，而不是 2560/1920 = 1.3333
    const s219 = virtualSensitivityScale(0.35, 800, 2560, 1080);
    expect(s219).toBeCloseTo(0.5299, 4);
    expect(s219).toBeGreaterThan(s169);
    expect(s219 / s169).toBeCloseTo(1.1603, 4);
    expect(virtualSensitivityScale(0.35, 800, 3440, 1440)).toBeCloseTo(0.7097, 4);
    // 纵向系数在同样高度的 21:9 与 16:9 下相同（vFOV 是固定基准）
    expect(virtualSensitivityScaleY(0.35, 800, 2560, 1080)).toBeCloseTo(
      virtualSensitivityScaleY(0.35, 800, 1920, 1080), 8);
  });

  it("Round 4: tan projection for large angles, linear kept for per-count deltas", () => {
    expect(LARGE_ANGLE_THRESHOLD_DEGREES).toBe(5);
    // 边缘处 tan 与线性重合：半个 hFOV 对应半个屏幕宽，半个 vFOV 对应半个屏幕高
    expect(angleToPixelsX(51.5, 1920, 1080)).toBeCloseTo(960, 0);
    expect(angleToPixelsY(VALORANT_V_FOV / 2, 1920, 1080)).toBeCloseTo(540, 0);
    // 大角度下线性近似明显高估：30° 时线性 559 px、tan 约 441 px
    expect(angleToPixelsX(30, 1920, 1080)).toBeCloseTo(440.88, 1);
    expect(angleToPixelsX(10, 1920, 1080)).toBeCloseTo(134.65, 1);
    // 同一角度的水平像素偏移只与屏幕高度有关：21:9 与 16:9 下 30° 都是约 441 px
    expect(angleToPixelsX(30, 2560, 1080)).toBeCloseTo(440.88, 1);
    // 逆运算往返
    expect(pixelsToAngleX(angleToPixelsX(30, 1920, 1080), 1920, 1080)).toBeCloseTo(30, 8);
    expect(pixelsToAngleX(960, 1920, 1080)).toBeCloseTo(51.5, 8);
    expect(pixelsToAngleY(angleToPixelsY(20, 1920, 1080), 1920, 1080)).toBeCloseTo(20, 8);
    // 小角度仍用线性：每 count 约 0.0245° 的 tan 值约 0.327 px，
    // 比线性值 0.457 px 低约 28%，所以 virtualSensitivityScale 不改用 tan
    expect(angleToPixelsX(0.0245, 1920, 1080)).toBeCloseTo(0.3265, 4);
    expect(virtualSensitivityScale(0.35, 800, 1920, 1080)).toBeCloseTo(0.4567, 4);
    // 无效输入退回 0
    expect(angleToPixelsX(30, 0, 1080)).toBe(0);
    expect(pixelsToAngleY(100, 1920, 0)).toBe(0);
  });

  it("cmPer360 随灵敏度/DPI 反比", () => {
    const a = cmPer360(800, 0.35);
    const b = cmPer360(1600, 0.35);
    expect(a / b).toBeCloseTo(2, 5);
    expect(cmPer360(0, 0.35)).toBe(0);
  });
});
