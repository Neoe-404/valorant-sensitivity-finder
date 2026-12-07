/**
 * 虚拟准星：完全由程序绘制的准星。
 * 位置由 AimArena 使用 (movementX/Y × SensitivityMultiplier) 逐帧更新，
 * 与浏览器系统光标位置无关。
 *
 * 性能（A1）：旧实现每帧对准星做 shadowBlur。改为预渲染 sprite：
 * 每种颜色只画一次到离屏 canvas（阴影已烘焙进去），每帧只 drawImage；
 * 透明度在绘制时用 globalAlpha 控制。无 DOM 环境时回退到直接绘制。
 */

export interface CrosshairOptions {
  color: string;
  /** 准星中心间隙 px */
  gap: number;
  /** 单条线长度 px */
  length: number;
  /** 线宽 px */
  thickness: number;
  /** 是否显示中心点 */
  dot: boolean;
  /** 中心点半径 px */
  dotRadius: number;
  /** 整体透明度 0~1（暂停态半透明显示用），默认 1 */
  alpha?: number;
}

export const CROSSHAIR_DEFAULTS: CrosshairOptions = {
  color: "#52f485",
  gap: 3,
  length: 6,
  thickness: 2,
  dot: true,
  dotRadius: 1.5,
};

/** Sprite 超采样倍率：画布经 DPR 变换后仍保持清晰 */
const SPRITE_SCALE = 2;

interface CrosshairSprite {
  canvas: HTMLCanvasElement;
  size: number;
}

const spriteCache = new Map<string, CrosshairSprite | null>();

function getCrosshairSprite(color: string): CrosshairSprite | null {
  if (spriteCache.has(color)) return spriteCache.get(color) ?? null;
  let sprite: CrosshairSprite | null = null;
  if (typeof document !== "undefined") {
    try {
      const { gap, length, thickness, dot, dotRadius } = CROSSHAIR_DEFAULTS;
      const outer = gap + length;
      // 半边长度 = 最外端 + 半线宽 + 阴影 + 余量
      const half = outer + thickness / 2 + 6 + 2;
      const size = half * 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(size * SPRITE_SCALE);
      canvas.height = Math.ceil(size * SPRITE_SCALE);
      const sctx = canvas.getContext("2d");
      if (sctx) {
        sctx.scale(SPRITE_SCALE, SPRITE_SCALE);
        sctx.translate(size / 2, size / 2);
        sctx.strokeStyle = color;
        sctx.fillStyle = color;
        sctx.lineWidth = thickness;
        sctx.lineCap = "square";
        sctx.shadowColor = color;
        sctx.shadowBlur = 6;
        const inner = gap;
        sctx.beginPath();
        sctx.moveTo(0, -inner);
        sctx.lineTo(0, -outer);
        sctx.moveTo(0, inner);
        sctx.lineTo(0, outer);
        sctx.moveTo(-inner, 0);
        sctx.lineTo(-outer, 0);
        sctx.moveTo(inner, 0);
        sctx.lineTo(outer, 0);
        sctx.stroke();
        if (dot) {
          sctx.beginPath();
          sctx.arc(0, 0, dotRadius, 0, Math.PI * 2);
          sctx.fill();
        }
        sprite = { canvas, size };
      }
    } catch {
      sprite = null;
    }
  }
  spriteCache.set(color, sprite);
  return sprite;
}

/** 无 sprite 时的直接绘制（与旧实现一致，保留阴影） */
function drawCrosshairDirect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: CrosshairOptions
): void {
  const { color, gap, length, thickness, dot, dotRadius, alpha } = opts;
  ctx.save();
  ctx.globalAlpha = alpha ?? 1;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = thickness;
  ctx.lineCap = "square";
  ctx.shadowColor = color;
  ctx.shadowBlur = 6;

  const inner = gap;
  const outer = gap + length;
  ctx.beginPath();
  ctx.moveTo(x, y - inner);
  ctx.lineTo(x, y - outer);
  ctx.moveTo(x, y + inner);
  ctx.lineTo(x, y + outer);
  ctx.moveTo(x - inner, y);
  ctx.lineTo(x - outer, y);
  ctx.moveTo(x + inner, y);
  ctx.lineTo(x + outer, y);
  ctx.stroke();

  if (dot) {
    ctx.beginPath();
    ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: CrosshairOptions = CROSSHAIR_DEFAULTS
): void {
  // sprite 只按默认几何形状预渲染；几何参数不同时回退到直接绘制。
  const geometric =
    opts.gap === CROSSHAIR_DEFAULTS.gap &&
    opts.length === CROSSHAIR_DEFAULTS.length &&
    opts.thickness === CROSSHAIR_DEFAULTS.thickness &&
    opts.dot === CROSSHAIR_DEFAULTS.dot &&
    opts.dotRadius === CROSSHAIR_DEFAULTS.dotRadius;
  if (!geometric) {
    drawCrosshairDirect(ctx, x, y, opts);
    return;
  }
  const sprite = getCrosshairSprite(opts.color);
  if (!sprite) {
    drawCrosshairDirect(ctx, x, y, opts);
    return;
  }
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.drawImage(sprite.canvas, x - sprite.size / 2, y - sprite.size / 2, sprite.size, sprite.size);
  ctx.restore();
}
