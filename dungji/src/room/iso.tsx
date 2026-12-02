// 비스듬히 내려다본 방(아이소메트릭)의 좌표와 기본 도형.
// 바닥 칸 (gx, gy) 와 높이 z 를 화면 좌표로 옮긴다. gx 는 오른쪽 아래, gy 는 왼쪽 아래로 늘어난다.

import { proj, TH, TW, UH } from "../../shared/iso";

export { proj, TH, TW, UH };
export const WALL_H = 3.4; // 벽 높이
/**
 * 코드로 그린 물건의 테두리 굵기(방 단위): 캐릭터 그림의 선(그린 선을 2px 원판으로 넓힌 것)을 방에 놓은 굵기와 같다(그림 약 9.8px × SPRITE_PX).
 * 상자·원기둥의 모서리와 물건마다 그린 윤곽이 이 굵기를 쓴다. 무늬·반짝임·줄 같은 잔선은 각자 굵기를 둔다.
 */
export const EDGE = 0.57;

/** 화면 좌표 → 바닥 좌표(z = 0) */
export function unproj(sx: number, sy: number): [number, number] {
  const a = sx / (TW / 2);
  const b = sy / (TH / 2);
  return [(a + b) / 2, (b - a) / 2];
}

/** 바닥에 선 상자 하나(방 좌표의 바닥 넓이 x0~x1·y0~y1, 높이 0~h): 누른 곳을 셈할 때의 물건 모양 */
export interface Solid {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  h: number;
}

/**
 * 화면의 점 (sx, sy) 로 누른 것이 물건의 어디인가(바닥 좌표): 그 점을 지나는 시선이 물건의 모양(상자 몇 개)에 처음 닿는 곳.
 * 화면의 한 점에는 깊이가 다른 점들이 겹치니, 보는 사람 쪽에서 가장 먼저 닿는 면이 누른 면이다. 어느 상자에도 닿지 않으면
 * 높이 z 에서 바닥 넓이 안으로. 둘이 쓰는 소파·침대에서 누른 쪽 자리를 고를 때 쓴다(src/life/spots.ts 의 spotsNear).
 */
export function tapPoint(sx: number, sy: number, solids: Solid[], floor: { x0: number; y0: number; x1: number; y1: number; z: number }): { x: number; y: number } {
  // 시선 위의 점: s = x + y 를 따라 x = (a + s) / 2, y = (s − a) / 2, 높이 z = (s·TH/2 − sy) / UH. s 가 클수록 보는 사람 쪽.
  const a = sx / (TW / 2);
  const k = TH / 2;
  let s = -Infinity;
  for (const b of solids) {
    const lo = Math.max(2 * b.x0 - a, 2 * b.y0 + a, sy / k);
    const hi = Math.min(2 * b.x1 - a, 2 * b.y1 + a, (b.h * UH + sy) / k);
    if (lo <= hi) s = Math.max(s, hi);
  }
  if (s === -Infinity) s = (floor.z * UH + sy) / k;
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  return { x: clamp((a + s) / 2, floor.x0, floor.x1), y: clamp((s - a) / 2, floor.y0, floor.y1) };
}

export const pts = (list: [number, number, number][]) => list.map(([x, y, z]) => proj(x, y, z).join(",")).join(" ");

/** 바닥 평면에 그릴 때: 안에서는 (gx, gy) 단위로 그린다. */
export const FLOOR_FRAME = `matrix(${TW / 2},${TH / 2},${-TW / 2},${TH / 2},0,0)`;
/** 오른쪽 벽(y = 0)에 그릴 때: u 는 벽을 따라(gx), w 는 벽 꼭대기에서 아래로. */
export const RIGHT_WALL_FRAME = `matrix(${TW / 2},${TH / 2},0,${UH},0,${-WALL_H * UH})`;
/** size 칸 방의 왼쪽 벽(x = 0)에 그릴 때: u 는 벽의 왼쪽 끝(gy = size)에서 안쪽 모서리로, w 는 위에서 아래로. */
export const leftWallFrame = (size: number) => `matrix(${TW / 2},${-TH / 2},0,${UH},${-size * (TW / 2)},${size * (TH / 2) - WALL_H * UH})`;

/** size 칸 방 전체가 들어가는 그림 틀(viewBox) */
export function roomBox(size: number): [number, number, number, number] {
  const half = size * (TW / 2) + 14;
  return [-half, -110, half * 2, size * TH + 16 + 110];
}

/** 물건의 y = y0 인 앞면(왼쪽 아래를 보는 면) 위에 그릴 때: 안에서는 (gx, z) 이고 z 는 위로. */
export const faceY = (y0: number) => `matrix(${TW / 2},${TH / 2},0,${-UH},${-y0 * (TW / 2)},${y0 * (TH / 2)})`;
/** 물건의 x = x0 인 앞면(오른쪽 아래를 보는 면) 위에 그릴 때: 안에서는 (gy, z). */
export const faceX = (x0: number) => `matrix(${-TW / 2},${TH / 2},0,${-UH},${x0 * (TW / 2)},${x0 * (TH / 2)})`;

// ── 색 ──

function parseHex(hex: string): [number, number, number] {
  // shade()·mixHex() 가 돌려준 rgb(…) 도 다시 섞을 수 있게
  const rgb = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(hex);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** amt > 0 이면 흰색 쪽으로, < 0 이면 검은색 쪽으로 섞는다. */
export function shade(hex: string, amt: number) {
  const [r, g, b] = parseHex(hex);
  const t = amt > 0 ? 255 : 0;
  const k = Math.abs(amt);
  const mix = (c: number) => Math.round(c + (t - c) * k);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

export function mixHex(a: string, b: string, t: number) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  const m = (i: number) => Math.round(ca[i] + (cb[i] - ca[i]) * t);
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

/** 상자 하나: 윗면은 밝게, 왼쪽 아래 면은 그대로, 오른쪽 아래 면은 어둡게(빛은 늘 왼쪽 위에서). */
export function Box({
  x = 0,
  y = 0,
  z = 0,
  w,
  d,
  h,
  c,
  top,
  edge = true,
}: {
  x?: number;
  y?: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  c: string;
  top?: string;
  edge?: boolean;
}) {
  const left = shade(c, 0);
  const right = shade(c, -0.16);
  const stroke = edge ? shade(c, -0.32) : "none";
  return (
    <g strokeWidth={EDGE} stroke={stroke} strokeLinejoin="round">
      <polygon points={pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={left} />
      <polygon points={pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} fill={right} />
      <polygon points={pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={top ?? shade(c, 0.14)} />
    </g>
  );
}

/** 바닥에 선 원기둥. (cx, cy) 는 바닥 좌표의 가운데, r 은 칸 단위 반지름. */
export function Cyl({
  cx,
  cy,
  z = 0,
  r,
  h,
  c,
  top,
  taper = 0,
}: {
  cx: number;
  cy: number;
  z?: number;
  r: number;
  h: number;
  c: string;
  top?: string;
  /** 위쪽 반지름을 이만큼 줄이거나(+) 늘린다(-). 화분·갓처럼. */
  taper?: number;
}) {
  const [sx, sy0] = proj(cx, cy, z);
  const [, sy1] = proj(cx, cy, z + h);
  const k = Math.SQRT2 * (TW / 2);
  const rx0 = r * k;
  const ry0 = rx0 / 2;
  const rx1 = (r - taper) * k;
  const ry1 = rx1 / 2;
  const body = `M ${sx - rx1} ${sy1} L ${sx - rx0} ${sy0} A ${rx0} ${ry0} 0 0 0 ${sx + rx0} ${sy0} L ${sx + rx1} ${sy1} Z`;
  return (
    <g stroke={shade(c, -0.32)} strokeWidth={EDGE}>
      <path d={body} fill={shade(c, -0.06)} />
      <ellipse cx={sx} cy={sy1} rx={rx1} ry={ry1} fill={top ?? shade(c, 0.14)} />
    </g>
  );
}

/** 바닥 위 납작한 사각형(러그·그림자·칸 표시) */
export function Flat({ x, y, w, d, z = 0, fill, stroke, opacity }: { x: number; y: number; w: number; d: number; z?: number; fill: string; stroke?: string; opacity?: number }) {
  return (
    <polygon
      points={pts([[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]])}
      fill={fill}
      stroke={stroke}
      strokeWidth={stroke ? 1.4 : 0}
      opacity={opacity}
    />
  );
}

/** 물건 아래에 깔리는 옅은 그림자 */
export function Shadow({ w, d, inset = 0.06 }: { w: number; d: number; inset?: number }) {
  return <Flat x={inset} y={inset} w={w - inset} d={d - inset} fill="rgba(40,30,20,0.16)" />;
}
