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
  flick: { stroke: "#ece8e1", fill: "#ff4655" },
  cal: { stroke: "#ece8e1", fill: "#ff4655" },
  track: { stroke: "#ece8e1", fill: "#ff4655" },
  micro: { stroke: "#35d99a", fill: "#ff4655" },
};

/**
 * Volumetric ball with cream ring (Online Aim Trainer skin), painted once
 * into the sprite: floor shadow, radial-gradient sphere, specular
 * highlight, ring, diamond centre. Track keeps its rotating gap arc.
 */
function paintBall(ctx: CanvasRenderingContext2D, r: number, kind: TargetKind): void {
  const c = COLORS[kind];
  // floor shadow
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.92, r * 0.8, r * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  // sphere
  const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  grad.addColorStop(0, "#ff8a94");
  grad.addColorStop(0.45, c.fill);
  grad.addColorStop(1, "#a31e2b");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  // ring (track: gap arc, rotated at draw time)
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = Math.max(2, r * 0.09);
  ctx.beginPath();
  if (kind === "track") ctx.arc(0, 0, r, 0, Math.PI * 1.6);
  else ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  // specular highlight
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.36, -r * 0.42, r * 0.16, r * 0.1, -0.6, 0, Math.PI * 2);
  ctx.fill();
  // diamond centre
  const d = Math.max(2.5, r * 0.16);
  ctx.fillStyle = "#ece8e1";
  ctx.beginPath();
  ctx.moveTo(0, -d);
  ctx.lineTo(d, 0);
  ctx.lineTo(0, d);
  ctx.lineTo(-d, 0);
  ctx.closePath();
  ctx.fill();
}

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
      const size = (r + SPRITE_MARGIN) * 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(size * SPRITE_SCALE);
      canvas.height = Math.ceil(size * SPRITE_SCALE);
      const sctx = canvas.getContext("2d");
      if (sctx) {
        sctx.scale(SPRITE_SCALE, SPRITE_SCALE);
        sctx.translate(size / 2, size / 2);
        paintBall(sctx, r, kind);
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
  const age = (now - born) / 1000;
  const scale = age < 0.22 ? 0.5 + 0.5 * (age / 0.22) : 1;
  const rr = r * scale;

  ctx.save();
  ctx.translate(x, y);
  if (kind === "track") ctx.rotate((now / 1000) % (Math.PI * 2));
  paintBall(ctx, rr, kind);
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
