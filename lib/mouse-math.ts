/**
 * 鼠标数学工具：
 * - eDPI 计算
 * - Virtual Sensitivity Multiplier
 * - 距离 / 路径长度
 */

export const MIN_SENS = 0.05;
export const MAX_SENS = 5;

/**
 * VALORANT 灵敏度换算常数（社区共识）：
 * - 每 1 个鼠标 count 旋转 ~0.07 × sens 度（sens 1.0 @ 1000DPI 时 360° ≈ 5143 counts）
 * - VALORANT 以垂直视场角为基准：vFOV 固定，水平 FOV 随宽高比变化。
 *   16:9 下 hFOV 为 103°，由此反推 vFOV = 2·atan(tan(103°/2)·9/16) ≈ 70.53°；
 *   21:9（2560×1080）下 hFOV ≈ 118.4°，32:9 约 136.6°。写死 103° 只对 16:9 成立。
 */
export const DEGREES_PER_COUNT_PER_SENS = 0.07;
/** 16:9 下的水平视场角（度）：推导垂直视场角的参考锚点，不是所有屏幕的 hFOV。 */
export const VALORANT_H_FOV = 103;
/**
 * 垂直视场角（度），VALORANT 的视场基准，由 16:9 下 hFOV 103° 反推：
 * vFOV = 2·atan(tan(103°/2)·9/16) ≈ 70.53°。这里直接算出该值，
 * 避免把 70.53 写成魔法数字，也避免以后有人改了锚点却忘了同步。
 */
export const VALORANT_V_FOV =
  (2 * Math.atan(Math.tan(((VALORANT_H_FOV * Math.PI) / 180) / 2) * (9 / 16)) * 180) / Math.PI;
/** tan 投影的适用下限（度）：绝对角偏移 ≥ 该值时用 tan 投影，见 angleToPixelsX/Y。 */
export const LARGE_ANGLE_THRESHOLD_DEGREES = 5;

/**
 * 水平视场角（度），由垂直视场角和宽高比推导：
 * hFOV = 2·atan(tan(vFOV/2) · w/h)。
 * 16:9 下恰好回到 103°（浮点误差内），所以 16:9 行为不变；
 * 21:9 下约 118.4°，32:9 下约 136.6°。宽高比无效时按 16:9 计。
 */
export function horizontalFovDegrees(screenWidth: number, screenHeight: number): number {
  if (![screenWidth, screenHeight].every(Number.isFinite) || screenWidth <= 0 || screenHeight <= 0) {
    return VALORANT_H_FOV;
  }
  const vFovRad = (VALORANT_V_FOV * Math.PI) / 180;
  return (2 * Math.atan(Math.tan(vFovRad / 2) * (screenWidth / screenHeight)) * 180) / Math.PI;
}

/**
 * 垂直视场角（度）：VALORANT 以 vFOV 为基准，它不随宽高比变化，
 * 恒为 VALORANT_V_FOV ≈ 70.53°。参数仅保留兼容旧调用签名。
 * 旧实现按固定 hFOV 103° 反推 vFOV，在 21:9 下会错误地算出约 55.9°，
 * 导致纵向移动被高估约 26%（见 virtualSensitivityScaleY）。
 */
export function verticalFovDegrees(screenWidth: number, screenHeight: number): number {
  void screenWidth;
  void screenHeight;
  return VALORANT_V_FOV;
}

/** 360° 旋转所需鼠标物理移动（cm），供设置页/结果页展示真实感标尺 */
export function cmPer360(dpi: number, sensitivity: number): number {
  if (dpi <= 0 || sensitivity <= 0) return 0;
  const counts = 360 / (DEGREES_PER_COUNT_PER_SENS * sensitivity);
  return (counts / dpi) * 2.54;
}

/**
 * 把候选灵敏度换算为“虚拟准星每 count 移动多少屏幕像素”。
 * DPI 决定相同物理移动产生多少 count，不能再次乘进每 count 的倍率。
 * 水平视场角由垂直视场角和宽高比推导（见 horizontalFovDegrees），
 * 不再写死 103°；16:9 下 hFOV 恰好回到 103°，结果与旧实现一致
 * （浮点误差内）。未传 screenHeight 时按 16:9 计，旧调用不受影响。
 *
 * 注意：这里仍用线性角度近似（像素 = 角度 × 宽 / hFOV），只用于
 * 每 count 约 0.02° 的增量移动。tan 投影在屏幕中心附近的 px/度
 * 比线性近似低约 28%（(hFOV/2 的弧度)/tan(hFOV/2) ≈ 0.715），
 * 换掉它会把 16:9 下全部已校准的手感改慢；大角度的绝对角偏移
 * 请用下面的 angleToPixelsX/Y（tan 投影）。
 */
export function virtualSensitivityScale(
  candidateSensitivity: number,
  dpi: number,
  screenWidth: number,
  screenHeight?: number
): number {
  if (![candidateSensitivity, dpi, screenWidth].every(Number.isFinite) ||
      candidateSensitivity <= 0 || dpi <= 0 || screenWidth <= 0) return 1;
  // 每 count 旋转角度（度）→ 投影到屏幕的像素：
  // 角度(左) × (水平像素 / 水平视场角) = 像素
  const hFov = screenHeight === undefined
    ? VALORANT_H_FOV
    : horizontalFovDegrees(screenWidth, screenHeight);
  return (candidateSensitivity * DEGREES_PER_COUNT_PER_SENS * screenWidth) / hFov;
}

/**
 * 纵向的 virtualSensitivityScale：每 count 在垂直方向移动多少屏幕像素。
 * 垂直方向每度对应的像素数是 screenHeight / vFOV（16:9 1080p 下约
 * 15.3 px/度，水平约 18.6 px/度）。此前纵向复用横向系数，垂直移动被
 * 高估约 22%，上下甩枪比游戏里更快。横向行为保持不变。
 * vFOV 是固定基准（VALORANT_V_FOV ≈ 70.53°），不随宽高比变化，
 * 所以同样高度的 21:9 屏纵向系数与 16:9 相同。
 */
export function virtualSensitivityScaleY(
  candidateSensitivity: number,
  dpi: number,
  screenWidth: number,
  screenHeight: number
): number {
  if (![candidateSensitivity, dpi, screenWidth, screenHeight].every(Number.isFinite) ||
      candidateSensitivity <= 0 || dpi <= 0 || screenWidth <= 0 || screenHeight <= 0) return 1;
  const vFov = verticalFovDegrees(screenWidth, screenHeight);
  return (candidateSensitivity * DEGREES_PER_COUNT_PER_SENS * screenHeight) / vFov;
}

/**
 * 大角度 tan 投影：把“偏离屏幕中心多少度”换算成屏幕像素偏移。
 * 真实 3D 渲染里角度到屏幕的映射是 tan 关系：
 *   px = (宽/2) · tan(θ) / tan(hFOV/2)，θ 为偏离中心的视角。
 * 线性近似 px = θ · 宽/hFOV 只在屏幕边缘处与 tan 投影重合，
 * 中心附近会高估偏移：30° 时线性 559 px、tan 441 px，10° 时
 * 线性 186 px、tan 135 px，5° 时线性 93 px、tan 67 px（相差
 * 约 26 px，已超过半个目标半径）。所以绝对角偏移
 * ≥ LARGE_ANGLE_THRESHOLD_DEGREES（5°）时用这里的 tan 投影；
 * 小于 5° 的增量移动继续用 virtualSensitivityScale 的线性模型——
 * 两者在小角度相差一个近似恒定的比例因子（约 0.715），不存在
 * 收敛阈值，按用途切分而非按角度连续过渡。
 * 注意：同一角度的水平像素偏移只与屏幕高度有关（hFOV 随宽度
 * 同比增长），所以 21:9 与 16:9 下 30° 都是约 441 px，区别只在
 * 边缘角更大（21:9 约 59.2°，16:9 为 51.5°）。
 */
/** 视角（偏离中心，度）→ 水平像素偏移（tan 投影，适用于 ≥5° 的大角度）。 */
export function angleToPixelsX(angleDegrees: number, screenWidth: number, screenHeight: number): number {
  if (![angleDegrees, screenWidth, screenHeight].every(Number.isFinite) || screenWidth <= 0 || screenHeight <= 0) return 0;
  const hFovRad = (horizontalFovDegrees(screenWidth, screenHeight) * Math.PI) / 180;
  return (screenWidth / 2) * Math.tan((angleDegrees * Math.PI) / 180) / Math.tan(hFovRad / 2);
}

/** 视角（偏离中心，度）→ 垂直像素偏移（tan 投影，适用于 ≥5° 的大角度）。 */
export function angleToPixelsY(angleDegrees: number, screenWidth: number, screenHeight: number): number {
  if (![angleDegrees, screenWidth, screenHeight].every(Number.isFinite) || screenWidth <= 0 || screenHeight <= 0) return 0;
  const vFovRad = (VALORANT_V_FOV * Math.PI) / 180;
  return (screenHeight / 2) * Math.tan((angleDegrees * Math.PI) / 180) / Math.tan(vFovRad / 2);
}

/** 水平像素偏移（偏离中心）→ 视角（度），angleToPixelsX 的逆运算。 */
export function pixelsToAngleX(pixels: number, screenWidth: number, screenHeight: number): number {
  if (![pixels, screenWidth, screenHeight].every(Number.isFinite) || screenWidth <= 0 || screenHeight <= 0) return 0;
  const hFovRad = (horizontalFovDegrees(screenWidth, screenHeight) * Math.PI) / 180;
  return (Math.atan((pixels * Math.tan(hFovRad / 2)) / (screenWidth / 2)) * 180) / Math.PI;
}

/** 垂直像素偏移（偏离中心）→ 视角（度），angleToPixelsY 的逆运算。 */
export function pixelsToAngleY(pixels: number, screenWidth: number, screenHeight: number): number {
  if (![pixels, screenWidth, screenHeight].every(Number.isFinite) || screenWidth <= 0 || screenHeight <= 0) return 0;
  const vFovRad = (VALORANT_V_FOV * Math.PI) / 180;
  return (Math.atan((pixels * Math.tan(vFovRad / 2)) / (screenHeight / 2)) * 180) / Math.PI;
}

/** eDPI = DPI × Sensitivity */
export function eDpi(dpi: number, sensitivity: number): number {
  return dpi * sensitivity;
}

/** 候选灵敏度相对用户当前实际灵敏度的倍率 */
export function sensitivityMultiplier(candidateSensitivity: number, baseSensitivity: number): number {
  if (baseSensitivity <= 0) return 1;
  return candidateSensitivity / baseSensitivity;
}

export function dist2d(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

/** 路径总长度，points 为按时间排序的采样点 */
export function pathLength(points: { x: number; y: number }[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist2d(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
  }
  return total;
}

export function clampSensitivity(s: number): number {
  return Math.min(MAX_SENS, Math.max(MIN_SENS, s));
}

/** 四舍五入到 3 位小数（VALORANT 灵敏度精度） */
export function roundSensitivity(s: number): number {
  return Math.round(s * 1000) / 1000;
}
