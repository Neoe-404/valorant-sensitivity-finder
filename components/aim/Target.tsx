/**
 * 目标绘制（Canvas）。
 * SceneTarget 是测试在场景里注册的圆形目标。
 *
 * 性能（A1）：阴影模糊（shadowBlur）是 Canvas 里最耗的操作之一，
 * 每帧对每个目标都做一次很容易掉帧。改为预渲染 sprite：每种目标
 * （kind + 半径）只画一次到离屏 canvas（阴影已烘焙进去），每帧只
 * drawImage。跟枪目标的旋转缺口光圈画在 sprite 里，绘制时整体旋转
 * 即可。无 DOM 环境（单元测试）时回退到直接绘制。
 */

export type TargetKind = "flick" | "track" | "micro" | "cal";

export interface SceneTarget {
  id: number;
  x: number;
  y: number;
  r: number;
  kind: TargetKind;
  born: number;
}

const COLORS: Record<TargetKind, { stroke: string; fill: string }> = {
  flick: { stroke: "#ff4655", fill: "rgba(255,70,85,0.16)" },
  cal: { stroke: "#ff4655", fill: "rgba(255,70,85,0.14)" },
  track: { stroke: "#ece8e1", fill: "rgba(236,232,225,0.10)" },
  micro: { stroke: "#52f485", fill: "rgba(82,244,133,0.16)" },
};

/** Sprite 超采样倍率：画布经 DPR 变换后仍保持清晰 */
const SPRITE_SCALE = 2;
/** 阴影 + 线宽在 sprite 外留出的边距（CSS px） */
const SPRITE_MARGIN = 14;

interface TargetSprite {
  canvas: HTMLCanvasElement;
  /** sprite 的 CSS 边长（未缩放时） */
  size: number;
}

const spriteCache = new Map<string, TargetSprite | null>();

function getTargetSprite(kind: TargetKind, r: number): TargetSprite | null {
  const key = `${kind}:${r}`;
  if (spriteCache.has(key)) return spriteCache.get(key) ?? null;
  let sprite: TargetSprite | null = null;
  if (typeof document !== "undefined") {
    try {
      const c = COLORS[kind];
      const size = (r + SPRITE_MARGIN) * 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(size * SPRITE_SCALE);
      canvas.height = Math.ceil(size * SPRITE_SCALE);
      const sctx = canvas.getContext("2d");
      if (sctx) {
        sctx.scale(SPRITE_SCALE, SPRITE_SCALE);
        sctx.translate(size / 2, size / 2);
        if (kind === "track") {
          sctx.strokeStyle = c.stroke;
          sctx.lineWidth = 2.5;
          sctx.shadowColor = c.stroke;
          sctx.shadowBlur = 8;
          sctx.beginPath();
          sctx.arc(0, 0, r, 0, Math.PI * 1.6);
          sctx.stroke();
          sctx.shadowBlur = 0;
          sctx.fillStyle = c.fill;
          sctx.beginPath();
          sctx.arc(0, 0, r, 0, Math.PI * 2);
          sctx.fill();
        } else {
          sctx.fillStyle = c.fill;
          sctx.beginPath();
          sctx.arc(0, 0, r, 0, Math.PI * 2);
          sctx.fill();
          sctx.strokeStyle = c.stroke;
          sctx.lineWidth = 2;
          sctx.shadowColor = c.stroke;
          sctx.shadowBlur = 6;
          sctx.beginPath();
          sctx.arc(0, 0, r, 0, Math.PI * 2);
          sctx.stroke();
          sctx.shadowBlur = 0;
          sctx.fillStyle = c.stroke;
          sctx.beginPath();
          sctx.arc(0, 0, 2, 0, Math.PI * 2);
          sctx.fill();
        }
        sprite = { canvas, size };
      }
    } catch {
      sprite = null;
    }
  }
  spriteCache.set(key, sprite);
  return sprite;
}

/** 无 sprite 时的直接绘制（与旧实现一致，保留阴影） */
function drawTargetDirect(ctx: CanvasRenderingContext2D, t: SceneTarget, now: number): void {
  const { x, y, r, kind, born } = t;
  const c = COLORS[kind];
  const age = (now - born) / 1000;
  const scale = age < 0.22 ? 0.5 + 0.5 * (age / 0.22) : 1;
  const rr = r * scale;

  ctx.save();
  if (kind === "track") {
    ctx.strokeStyle = c.stroke;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = c.stroke;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    const a0 = (now / 1000) % (Math.PI * 2);
    ctx.arc(x, y, rr, a0, a0 + Math.PI * 1.6);
    ctx.stroke();
    ctx.fillStyle = c.fill;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = c.fill;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c.stroke;
    ctx.lineWidth = 2;
    ctx.shadowColor = c.stroke;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = c.stroke;
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawTarget(ctx: CanvasRenderingContext2D, t: SceneTarget, now: number): void {
  const { x, y, r, kind, born } = t;
  const sprite = getTargetSprite(kind, r);
  if (!sprite) {
    drawTargetDirect(ctx, t, now);
    return;
  }
  // 出生放大动画（250ms）：整体缩放 sprite，与旧效果一致
  const age = (now - born) / 1000;
  const scale = age < 0.22 ? 0.5 + 0.5 * (age / 0.22) : 1;
  const size = sprite.size * scale;
  ctx.save();
  ctx.translate(x, y);
  // 跟枪目标的缺口在 sprite 里固定朝 0°，绘制时旋转到当前角度
  if (kind === "track") ctx.rotate((now / 1000) % (Math.PI * 2));
  ctx.drawImage(sprite.canvas, -size / 2, -size / 2, size, size);
  ctx.restore();
}
