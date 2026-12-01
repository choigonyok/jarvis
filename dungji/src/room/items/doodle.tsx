// 손그림풍 물건 그림: 굵은 잉크 외곽선, 둥근 모서리, 차분한 색, 그림자 없는 납작한 칠(사용자 그림 IMG_7928 의 화풍).
// 바탕은 지금 그림과 같은 Art(돌리지 않은 방향의 모형 좌표, 등 y = 0, 앞 +y)이고, 도형만 '둥근 판'(slab)으로 그린다:
// 바닥과 나란한 둥근 사각형(또는 원)을 위로 세운 입체를, 보이는 옆면·윗면을 칠한 뒤 화면의 윤곽 전체에 굵은 잉크 선을 두른다.
// 앉는 자리·누운 사람의 이불(spots.ts 의 cover)이 맞도록 높이와 자리는 지금 그림과 같게 둔다.

import type { ReactNode } from "react";
import { proj, shade, type Art, type Build, type WallDraw } from "../kit";
import type { Bounds } from "../model";

export const INK = "#2C2522";
/** 화면의 윤곽, 윗면 가장자리·모서리, 면 위의 작은 그림(면 좌표라 칸 단위) */
const W_OUT = 1.3;
const W_IN = 0.9;
const W_DET = 0.03;

const WOOD = "#A8765C";
const WOOD_D = "#86573F";
const WOOD_L = "#BE8F73";
const LINEN = "#F6F4EF";
const BLUE = "#6E86B8";
const BLUE_L = "#93A8D3";
const BUTTER = "#F0E3A0";
const BUTTER_L = "#F8F0C8";
const CREAM = "#FFF1D6";
const RED = "#D7473E";
const SCREEN = "#2F3439";
const STEEL = "#C9CCCF";
const MUSTARD = "#EFC25E";
const SPINES = ["#D7473E", "#4E6FB0", "#E8C04A", "#6E9E58", "#8E6BB8", "#4FA79C", "#F3EFE7", "#E58A4E"];

/** 누운 사람의 이불 둔덕 색(이불과 같은 색) */
export const LUMPS: Record<string, string> = { bed_wood: BLUE };

type Pt2 = [number, number];

/** 둥근 사각형(모형 바닥 좌표): 모서리마다 네 점 */
function rrect(x: number, y: number, w: number, d: number, r: number): Pt2[] {
  const k = Math.max(0, Math.min(r, w / 2, d / 2));
  if (k < 0.002)
    return [
      [x, y],
      [x + w, y],
      [x + w, y + d],
      [x, y + d],
    ];
  const out: Pt2[] = [];
  const arc = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 3; i++) {
      const a = a0 + (i / 3) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k]);
    }
  };
  arc(x + w - k, y + k, -Math.PI / 2);
  arc(x + w - k, y + d - k, 0);
  arc(x + k, y + d - k, Math.PI / 2);
  arc(x + k, y + k, Math.PI);
  return out;
}

/** 원(모형 바닥 좌표) */
const circle = (cx: number, cy: number, r: number, n = 14): Pt2[] =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r] as Pt2);

/** 화면 점들의 볼록 껍질 */
function hull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

const pts = (list: [number, number][]) => list.map((q) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`).join(" ");

/**
 * 둥근 판: 바닥과 나란한 볼록 다각형 poly(모형 좌표)를 z 에서 h 만큼 세운 입체. 보이는 옆면(+x 쪽일수록 어둡게)과
 * 윗면을 칠하고, 윗면 가장자리와 화면의 윤곽(볼록 껍질)에 잉크 선을 두른다. 꺾인 모서리(사각 상자)에는 세로 선.
 */
function slab(a: Art, poly: Pt2[], z: number, h: number, c: string, o: { top?: string } = {}) {
  const xs = poly.map((q) => q[0]);
  const ys = poly.map((q) => q[1]);
  const b: Bounds = [Math.min(...xs), Math.min(...ys), z, Math.max(...xs), Math.max(...ys), z + h];
  return a.add(b, (v) => {
    const P = poly.map(([x, y]) => v.at(x, y));
    let area = 0;
    P.forEach((q, i) => {
      const r = P[(i + 1) % P.length];
      area += q[0] * r[1] - r[0] * q[1];
    });
    const ccw = area > 0;
    const lo = P.map(([X, Y]) => proj(X, Y, z));
    const hi = P.map(([X, Y]) => proj(X, Y, z + h));
    const n = P.length;
    const sides: ReactNode[] = [];
    const normals: ([number, number] | null)[] = [];
    if (h > 0.001)
      for (let i = 0; i < n; i++) {
        const q = P[i];
        const r = P[(i + 1) % n];
        const dx = r[0] - q[0];
        const dy = r[1] - q[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = (ccw ? dy : -dy) / len;
        const ny = (ccw ? -dx : dx) / len;
        if (nx + ny <= 0.0001) {
          normals.push(null);
          continue;
        }
        normals.push([nx, ny]);
        const t = Math.max(0, nx) / (Math.max(0, nx) + Math.max(0, ny) + 1e-6);
        const col = shade(c, -0.15 * t);
        sides.push(<polygon key={i} points={pts([lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]])} fill={col} stroke={col} strokeWidth={0.35} />);
      }
    // 꺾인 모서리(두 보이는 옆면의 방향이 크게 다른 곳)에는 세로 잉크 선
    const corners: ReactNode[] = [];
    for (let i = 0; i < normals.length; i++) {
      const m = normals[i];
      const m2 = normals[(i + 1) % normals.length];
      if (!m || !m2) continue;
      if (m[0] * m2[0] + m[1] * m2[1] < 0.6) {
        const j = (i + 1) % n;
        corners.push(<line key={`c${i}`} x1={lo[j][0]} y1={lo[j][1]} x2={hi[j][0]} y2={hi[j][1]} stroke={INK} strokeWidth={W_IN} strokeLinecap="round" />);
      }
    }
    return (
      <g strokeLinejoin="round">
        {sides}
        <polygon points={pts(hi)} fill={o.top ?? shade(c, 0.1)} stroke={INK} strokeWidth={W_IN} />
        {corners}
        <polygon points={pts(hull([...lo, ...hi]))} fill="none" stroke={INK} strokeWidth={W_OUT} />
      </g>
    );
  });
}

/** 둥근 모서리 상자 */
function rbox(a: Art, o: { x?: number; y?: number; z?: number; w: number; d: number; h: number; r?: number; c: string; top?: string }) {
  const { x = 0, y = 0, z = 0, w, d, h, r = 0.04, c } = o;
  return slab(a, rrect(x, y, w, d, r), z, h, c, { top: o.top });
}

/** 둥근 기둥(원) */
const rcyl = (a: Art, o: { cx: number; cy: number; z?: number; r: number; h: number; c: string; top?: string }) =>
  slab(a, circle(o.cx, o.cy, o.r), o.z ?? 0, o.h, o.c, { top: o.top });

/** 면 위의 잉크 테두리 둥근 사각형(서랍, 액자): 면 좌표(u, z) */
const panel = (u: number, z: number, w: number, h: number, fill: string, r = 0.03) => (
  <rect x={u} y={z} width={w} height={h} rx={r} fill={fill} stroke={INK} strokeWidth={W_DET} />
);

// ── 침대 ────────────────────────────────────────────────────────

/** 이불 자락: 면 위에서 이불 끝이 물결로 늘어진다(면 좌표, 위가 z1) */
function hem(u0: number, u1: number, z0: number, z1: number, fill: string) {
  const w = u1 - u0;
  const waves = Math.max(2, Math.round(w / 0.45));
  let d = `M ${u0} ${z1} L ${u1} ${z1} L ${u1} ${z0 + 0.06}`;
  for (let i = waves; i > 0; i--) {
    const a = u0 + (w * i) / waves;
    const b = u0 + (w * (i - 1)) / waves;
    d += ` Q ${(a + b) / 2} ${z0 - 0.05} ${b} ${z0 + (i % 2 ? 0.02 : 0.07)}`;
  }
  return <path d={`${d} Z`} fill={fill} stroke={INK} strokeWidth={W_DET} strokeLinejoin="round" />;
}

const bedWood: Build = (a) => {
  for (const [x, y] of [
    [0.06, 0.06],
    [1.82, 0.06],
    [0.06, 2.82],
    [1.82, 2.82],
  ])
    rbox(a, { x, y, w: 0.12, d: 0.12, h: 0.14, r: 0.03, c: WOOD_D });
  rbox(a, { x: 0.02, y: 0.12, z: 0.12, w: 1.96, d: 2.86, h: 0.22, r: 0.05, c: WOOD });
  rbox(a, { x: 0, y: 0, w: 2, d: 0.14, h: 1.0, r: 0.04, c: WOOD });
  rbox(a, { x: -0.02, y: -0.01, z: 1.0, w: 2.04, d: 0.16, h: 0.06, r: 0.04, c: WOOD_L });
  rbox(a, { x: 0.08, y: 0.16, z: 0.34, w: 1.84, d: 2.76, h: 0.15, r: 0.09, c: LINEN });
  rbox(a, { x: 0.16, y: 0.24, z: 0.49, w: 0.74, d: 0.44, h: 0.12, r: 0.16, c: BLUE_L });
  rbox(a, { x: 1.1, y: 0.24, z: 0.49, w: 0.74, d: 0.44, h: 0.12, r: 0.16, c: BLUE_L });
  // 이불(누운 사람 위로 다시 그리는 덮개: y ≥ 1.1, z ≥ 0.38)
  rbox(a, { x: 0.04, y: 1.12, z: 0.4, w: 1.92, d: 1.86, h: 0.14, r: 0.24, c: BLUE });
  rbox(a, { x: 0.06, y: 1.12, z: 0.54, w: 1.88, d: 0.26, h: 0.03, r: 0.12, c: shade(BLUE, 0.3) });
  a.face("y", 2.98, { u: [0.04, 1.96], z: [0.16, 0.42] }, hem(0.04, 1.96, 0.18, 0.42, BLUE));
  a.face("x", 1.98, { u: [1.12, 2.98], z: [0.16, 0.42] }, hem(1.12, 2.98, 0.18, 0.42, shade(BLUE, -0.12)));
};

const bedBunk: Build = (a) => {
  for (const [x, y] of [
    [0.02, 0.02],
    [0.86, 0.02],
    [0.02, 1.86],
    [0.86, 1.86],
  ])
    rbox(a, { x, y, w: 0.12, d: 0.12, h: 2.2, r: 0.04, c: WOOD_D });
  for (const [z, quilt, pillow] of [
    [0.22, BUTTER, BUTTER_L],
    [1.28, BLUE, BLUE_L],
  ] as const) {
    rbox(a, { x: 0.06, y: 0.06, z, w: 0.88, d: 1.88, h: 0.14, r: 0.03, c: WOOD });
    rbox(a, { x: 0.1, y: 0.1, z: z + 0.14, w: 0.8, d: 1.8, h: 0.1, r: 0.07, c: LINEN });
    rbox(a, { x: 0.18, y: 0.14, z: z + 0.24, w: 0.64, d: 0.36, h: 0.1, r: 0.14, c: pillow });
    rbox(a, { x: 0.08, y: 0.62, z: z + 0.2, w: 0.84, d: 1.3, h: 0.12, r: 0.2, c: quilt });
  }
  // 위층 난간: 벽 쪽은 길게, 사다리 쪽은 사다리 앞까지
  rbox(a, { x: 0.02, y: 0.1, z: 1.66, w: 0.07, d: 1.8, h: 0.08, r: 0.03, c: WOOD });
  rbox(a, { x: 0.91, y: 0.1, z: 1.66, w: 0.07, d: 1.12, h: 0.08, r: 0.03, c: WOOD });
  // 사다리(+x 쪽 옆면에 기댄다)
  for (const y of [1.3, 1.72]) rbox(a, { x: 0.93, y, w: 0.06, d: 0.06, h: 1.78, r: 0.02, c: WOOD_D });
  for (const z of [0.42, 0.78, 1.14, 1.5]) rbox(a, { x: 0.94, y: 1.34, z, w: 0.05, d: 0.4, h: 0.04, r: 0.015, c: WOOD_L });
};

// ── 소파 ────────────────────────────────────────────────────────

/** 둘의 색 쿠션(연하늘은 BLUE_L 와 같은 계열) */
const PINK_L = "#FFD5DC";

/**
 * 둘이 앉는 소파: 짧은 다리, 앉는 판, 등받이와 팔걸이, 방석 둘, 양 끝에 둘의 색(연하늘·연분홍) 쿠션.
 * 방석 윗면(0.44)과 두 자리(0.6·1.4)는 spots.ts 의 sofa_two 와 같다.
 */
const sofaTwo: Build = (a) => {
  for (const [x, y] of [
    [0.1, 0.1],
    [1.78, 0.1],
    [0.1, 0.82],
    [1.78, 0.82],
  ])
    rbox(a, { x, y, w: 0.12, d: 0.08, h: 0.1, r: 0.03, c: WOOD_D });
  rbox(a, { x: 0.04, y: 0.06, z: 0.1, w: 1.92, d: 0.9, h: 0.2, r: 0.08, c: MUSTARD });
  rbox(a, { x: 0, y: 0, z: 0.1, w: 2, d: 0.3, h: 0.75, r: 0.12, c: MUSTARD });
  rbox(a, { x: 0, y: 0.24, z: 0.1, w: 0.22, d: 0.74, h: 0.48, r: 0.1, c: MUSTARD });
  rbox(a, { x: 1.78, y: 0.24, z: 0.1, w: 0.22, d: 0.74, h: 0.48, r: 0.1, c: MUSTARD });
  rbox(a, { x: 0.24, y: 0.3, z: 0.3, w: 0.74, d: 0.66, h: 0.14, r: 0.12, c: BUTTER_L });
  rbox(a, { x: 1.02, y: 0.3, z: 0.3, w: 0.74, d: 0.66, h: 0.14, r: 0.12, c: BUTTER_L });
  rbox(a, { x: 0.26, y: 0.3, z: 0.44, w: 0.26, d: 0.12, h: 0.28, r: 0.1, c: BLUE_L });
  rbox(a, { x: 1.48, y: 0.3, z: 0.44, w: 0.26, d: 0.12, h: 0.28, r: 0.1, c: PINK_L });
};

// ── 의자·책상·책장 ────────────────────────────────────────────────

const chairWood: Build = (a) => {
  for (const [x, y, h] of [
    [0.16, 0.12, 1.0],
    [0.76, 0.12, 1.0],
    [0.16, 0.78, 0.42],
    [0.76, 0.78, 0.42],
  ])
    rbox(a, { x, y, w: 0.08, d: 0.08, h, r: 0.025, c: WOOD_D });
  rbox(a, { x: 0.12, y: 0.12, z: 0.38, w: 0.76, d: 0.76, h: 0.06, r: 0.05, c: WOOD });
  rbox(a, { x: 0.17, y: 0.18, z: 0.44, w: 0.66, d: 0.64, h: 0.05, r: 0.14, c: MUSTARD });
  for (const x of [0.34, 0.58]) rbox(a, { x, y: 0.13, z: 0.44, w: 0.08, d: 0.05, h: 0.44, r: 0.02, c: WOOD });
  rbox(a, { x: 0.13, y: 0.11, z: 0.86, w: 0.74, d: 0.09, h: 0.15, r: 0.045, c: WOOD });
};

const deskComputer: Build = (a) => {
  rbox(a, { x: 0.04, y: 0.08, w: 0.12, d: 0.84, h: 0.72, r: 0.03, c: WOOD });
  rbox(a, { x: 1.34, y: 0.08, w: 0.62, d: 0.84, h: 0.72, r: 0.03, c: WOOD });
  a.face(
    "y",
    0.92,
    { u: [1.38, 1.92], z: [0.06, 0.68] },
    <g>
      {panel(1.4, 0.38, 0.5, 0.28, shade(WOOD, 0.06))}
      {panel(1.4, 0.06, 0.5, 0.28, shade(WOOD, 0.06))}
      <rect x={1.58} y={0.5} width={0.14} height={0.035} rx={0.017} fill={INK} />
      <rect x={1.58} y={0.18} width={0.14} height={0.035} rx={0.017} fill={INK} />
    </g>,
  );
  rbox(a, { x: 0, y: 0.04, z: 0.72, w: 2, d: 0.92, h: 0.08, r: 0.05, c: WOOD, top: WOOD_L });
  // 모니터
  rbox(a, { x: 0.74, y: 0.3, z: 0.8, w: 0.36, d: 0.24, h: 0.03, r: 0.06, c: STEEL });
  rbox(a, { x: 0.87, y: 0.36, z: 0.83, w: 0.1, d: 0.08, h: 0.2, r: 0.02, c: STEEL });
  rbox(a, { x: 0.46, y: 0.32, z: 1.0, w: 0.92, d: 0.07, h: 0.52, r: 0.03, c: SCREEN });
  a.face(
    "y",
    0.39,
    { u: [0.52, 1.32], z: [1.05, 1.46] },
    <g>
      <rect x={0.52} y={1.05} width={0.8} height={0.41} rx={0.02} fill="#3E5266" />
      <path d="M 0.6 1.36 L 0.74 1.42 M 0.6 1.28 L 0.86 1.4" stroke="#8FB3CC" strokeWidth={0.025} strokeLinecap="round" />
    </g>,
  );
  // 자판, 머그
  rbox(a, { x: 0.56, y: 0.6, z: 0.8, w: 0.72, d: 0.18, h: 0.03, r: 0.03, c: "#E7E4DE" });
  rcyl(a, { cx: 1.62, cy: 0.5, z: 0.8, r: 0.07, h: 0.13, c: RED });
};

/** 책 한 줄(면 좌표): u0 부터 폭 w 안에 키가 들쭉날쭉한 책들, 끝에 눕힌 책 더미 */
function books(u0: number, w: number, z0: number, seed: number, stack = false) {
  const out: ReactNode[] = [];
  let u = u0;
  let i = 0;
  const end = u0 + w - (stack ? 0.3 : 0);
  while (u < end - 0.06) {
    const bw = 0.07 + ((seed + i * 5) % 3) * 0.015;
    const bh = 0.34 + ((seed * 3 + i * 7) % 4) * 0.035;
    out.push(<rect key={i} x={u} y={z0} width={bw} height={bh} rx={0.012} fill={SPINES[(seed + i * 3) % SPINES.length]} stroke={INK} strokeWidth={W_DET * 0.8} />);
    u += bw + 0.008;
    i++;
  }
  if (stack)
    [0, 1, 2].forEach((k) =>
      out.push(<rect key={`s${k}`} x={end + 0.02 + (k % 2) * 0.02} y={z0 + k * 0.075} width={0.25} height={0.07} rx={0.012} fill={k === 2 ? RED : k === 1 ? LINEN : "#4E6FB0"} stroke={INK} strokeWidth={W_DET * 0.8} />),
    );
  return out;
}

const shelfBook: Build = (a) => {
  rbox(a, { x: 0.02, y: 0.02, w: 0.96, d: 0.58, h: 2.2, r: 0.07, c: WOOD });
  a.face(
    "y",
    0.6,
    { u: [0.06, 0.94], z: [0.06, 2.14] },
    <g>
      {[0.1, 0.8, 1.5].map((z0, row) => (
        <g key={z0}>
          <rect x={0.1} y={z0} width={0.8} height={0.6} rx={0.04} fill={shade(WOOD, -0.38)} stroke={INK} strokeWidth={W_DET} />
          {books(0.13, 0.74, z0 + 0.02, row * 2 + 1, row === 1)}
        </g>
      ))}
    </g>,
  );
};

// ── 러그 ────────────────────────────────────────────────────────

const rugStripe: Build = (a) => {
  rbox(a, { x: 0.06, y: 0.06, w: 1.88, d: 2.88, h: 0.015, r: 0.14, c: CREAM, top: CREAM });
  // 양 끝의 옅은 줄 두 개(러그 윗면 위)
  a.add([0.06, 0.06, 0.016, 1.94, 2.94, 0.016], (v) => (
    <g stroke={shade(CREAM, -0.2)} strokeWidth={0.9} strokeLinecap="round">
      {[0.4, 2.6].map((y) => {
        const [x1, y1] = v.p(0.3, y, 0.016);
        const [x2, y2] = v.p(1.7, y, 0.016);
        return <line key={y} x1={x1} y1={y1} x2={x2} y2={y2} />;
      })}
    </g>
  ));
};

// ── 벽 장식 ─────────────────────────────────────────────────────

/** 무지개 그림과 달 그림 두 장(벽 좌표: u 는 벽을 따라, 세로는 위에서 아래로) */
const wallFrames: WallDraw = (u) => {
  const frame = (x: number, y: number, w: number, h: number, art: ReactNode) => (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={0.03} fill={WOOD_L} stroke={INK} strokeWidth={W_DET} />
      <rect x={x + 0.06} y={y + 0.06} width={w - 0.12} height={h - 0.12} rx={0.02} fill={LINEN} stroke={INK} strokeWidth={W_DET * 0.8} />
      {art}
    </g>
  );
  const rx = u + 0.24;
  const mx = u + 1.08;
  return (
    <g>
      {frame(
        rx,
        0.72,
        0.62,
        0.74,
        <g fill="none" strokeWidth={0.05} strokeLinecap="round">
          {["#E0625A", "#F2C04E", "#6FB36A", "#5B8FD0"].map((col, i) => (
            <path key={col} d={`M ${rx + 0.13 + i * 0.045} 1.3 A ${0.18 - i * 0.045} ${0.18 - i * 0.045} 0 0 1 ${rx + 0.49 - i * 0.045} 1.3`} stroke={col} />
          ))}
        </g>,
      )}
      {frame(
        mx,
        0.9,
        0.62,
        0.74,
        <g>
          <rect x={mx + 0.06} y={0.96} width={0.5} height={0.62} rx={0.02} fill="#3E5A8C" />
          <circle cx={mx + 0.36} cy={1.18} r={0.1} fill="#F7E9A8" stroke={INK} strokeWidth={0.02} />
          <circle cx={mx + 0.41} cy={1.15} r={0.08} fill="#3E5A8C" />
          {[
            [0.16, 1.06],
            [0.2, 1.42],
            [0.46, 1.48],
          ].map(([dx, y]) => (
            <circle key={y} cx={mx + dx} cy={y} r={0.015} fill="#FFFFFF" />
          ))}
        </g>,
      )}
    </g>
  );
};

export const BUILDS: Record<string, Build> = {
  bed_wood: bedWood,
  bed_bunk: bedBunk,
  chair_wood: chairWood,
  sofa_two: sofaTwo,
  desk_computer: deskComputer,
  shelf_book: shelfBook,
  rug_stripe: rugStripe,
};

export const WALLS: Record<string, WallDraw> = {
  wall_frames: wallFrames,
};
